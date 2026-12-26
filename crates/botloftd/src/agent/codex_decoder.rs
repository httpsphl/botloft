//! What `codex app-server` prints, as the chat and the bot's state (spec
//! 30.3.2). Its requests are answered in `codex_requests.rs`, a turn ends in
//! `codex_turn.rs`, and the threads of its helpers are told from the bot's
//! own here: only the bot's says anything in the chat.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{Value, json};

use super::OutputDecoder;
use super::codex_helpers::Helpers;
use super::codex_tokens::Tally;
use super::codex_tools::{self, Tool};
use super::codex_turn::compact_failed;
use super::codex_wire::{Answer, NOTE_ID, Shared};
use super::{codex_questions, codex_usage, pictures};
use crate::chat::sink;
use crate::seat::Seat;
use crate::state::Daemon;
use crate::{background, context, todos};

/// An item that has not ended yet.
pub(super) struct Open {
    pub(super) tools: Vec<Tool>,
    /// It is a helper's: it has no line of its own in the chat.
    helper: bool,
}

/// Reads what the server prints and tells the daemon.
pub(super) struct CodexDecoder {
    pub(super) shared: Arc<Shared>,
    pub(super) fenced: Vec<PathBuf>,
    thread: Option<String>,
    /// What each running item does: to end its lines in the chat and to
    /// answer a request about it.
    pub(super) open: HashMap<String, Open>,
    /// The commands that are still running after the turn that started them.
    left: Vec<String>,
    helpers: Helpers,
    pub(super) tally: Tally,
    /// When the usage limit resets, in Unix ms.
    pub(super) limit_resets_at: Option<i64>,
    /// The running turn is a compaction: no line of its own for it.
    pub(super) compacting: bool,
    /// How many times the list of steps changed: the id of the next change.
    plans: u64,
}

impl CodexDecoder {
    pub(super) fn new(shared: Arc<Shared>, fenced: Vec<PathBuf>) -> Self {
        Self {
            shared,
            fenced,
            thread: None,
            open: HashMap::new(),
            left: Vec::new(),
            helpers: Helpers::default(),
            tally: Tally::default(),
            limit_resets_at: None,
            compacting: false,
            plans: 0,
        }
    }

    /// The thread of a helper, when what came is not about the bot's own.
    fn helper<'a>(&self, params: &'a Value) -> Option<&'a str> {
        params["threadId"]
            .as_str()
            .filter(|thread| self.thread.as_deref().is_some_and(|own| own != *thread))
    }
}

impl OutputDecoder for CodexDecoder {
    fn live_text<'a>(&mut self, event: &'a Value) -> Option<&'a str> {
        if event["method"] != "item/agentMessage/delta" || self.helper(&event["params"]).is_some() {
            return None;
        }
        event["params"]["delta"]
            .as_str()
            .filter(|text| !text.is_empty())
    }

    fn handle(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, event: &Value) {
        if !daemon.supervisor.is_current(bot, generation) {
            return;
        }
        let (method, params) = (event["method"].as_str(), &event["params"]);
        match (method, event.get("id")) {
            (None, Some(_)) => self.response(daemon, bot, generation, event),
            (Some(method), Some(id)) => {
                self.server_request(daemon, bot, generation, method, id, params);
            }
            (Some(method), None) => match self.helper(params) {
                Some(thread) => self.of_helper(daemon, bot, generation, thread, method, params),
                None => self.notification(daemon, bot, generation, method, params),
            },
            (None, None) => {}
        }
    }
}

impl CodexDecoder {
    fn response(&mut self, daemon: &Daemon, bot: &Seat, generation: u64, event: &Value) {
        match self.shared.answered(event) {
            Answer::Thread { thread, model } => {
                self.thread = Some(thread);
                if let Some(model) = model {
                    crate::service::models::reported(daemon, bot, &model);
                }
            }
            Answer::TurnRefused(why) => self.turn_refused(daemon, bot, generation, why),
            Answer::CompactRefused(why) => {
                let why = why.unwrap_or_else(|| "the compaction was refused".to_owned());
                compact_failed(daemon, bot, Some(why));
                sink::finish_turn(daemon, bot, generation, true);
            }
            Answer::Failed(message) => {
                tracing::warn!(bot = %bot, "codex could not start a thread: {message:?}");
            }
            Answer::SignedOut => self.signed_out(daemon, bot, generation),
            Answer::Usage(limits) => {
                if let Some(usage) = codex_usage::parse(&limits, daemon.clock.now_ms()) {
                    self.limit_resets_at = usage.usage.resets_at.or(self.limit_resets_at);
                    daemon.set_agent_usage(usage);
                }
            }
            Answer::Lost | Answer::None => {}
        }
    }

    /// Something about the bot's own thread, or about the account.
    fn notification(
        &mut self,
        daemon: &Daemon,
        bot: &Seat,
        generation: u64,
        method: &str,
        params: &Value,
    ) {
        match method {
            "turn/started" => {
                self.tally.turn_began();
                if let Some(turn) = params["turn"]["id"].as_str() {
                    self.shared.turn_started(turn);
                }
                daemon.supervisor.turn_began(bot, generation);
            }
            "item/started" => self.item_started(daemon, bot, generation, params),
            "item/completed" => {
                self.item_completed(daemon, bot, generation, &params["item"]);
            }
            "turn/plan/updated" => self.steps(daemon, bot, &params["plan"]),
            "thread/tokenUsage/updated" => {
                let usage = &params["tokenUsage"];
                self.tally.updated("", usage);
                // The last request held the conversation up to that point.
                let count = |value: &Value, key: &str| value[key].as_u64().unwrap_or_default();
                let last = &usage["last"];
                let held = count(last, "inputTokens") + count(last, "outputTokens");
                let window = count(usage, "modelContextWindow");
                if held > 0 && window > 0 {
                    context::report(daemon, bot, held, window);
                }
            }
            // The update is sparse: the whole snapshot is read again.
            "account/rateLimits/updated" => self.shared.read_rate_limits(),
            "turn/completed" => self.turn_completed(daemon, bot, generation, &params["turn"]),
            _ => {}
        }
    }

    /// Something about the thread of a helper: its line in the chat, what it
    /// uses, and what is needed to answer it and to stop it.
    fn of_helper(
        &mut self,
        daemon: &Daemon,
        bot: &Seat,
        generation: u64,
        thread: &str,
        method: &str,
        params: &Value,
    ) {
        let item = &params["item"];
        let id = item["id"].as_str().unwrap_or_default();
        match method {
            "turn/started" => {
                let turn = params["turn"]["id"].as_str().unwrap_or_default();
                self.shared.helper_started(thread, turn);
                self.helpers.started(daemon, bot, thread, turn);
                self.report_left(daemon, bot, generation);
            }
            "item/started" => {
                self.helpers.named(item);
                self.keep(id, codex_tools::of(item), true);
            }
            "item/completed" => {
                self.helpers.named(item);
                self.open.remove(id);
                self.shared.tell_refused(id, thread);
                match item["type"].as_str() {
                    Some("agentMessage") => {
                        let said = item["text"].as_str().unwrap_or_default();
                        self.helpers.said(thread, said);
                    }
                    // The owner sees a picture whoever made it.
                    Some("imageGeneration") => self.drew(daemon, bot, id, item),
                    _ => {}
                }
            }
            "thread/tokenUsage/updated" => self.tally.updated(thread, &params["tokenUsage"]),
            "turn/completed" => {
                let failed = params["turn"]["status"] != "completed";
                self.shared.helper_done(thread);
                self.helpers.ended(daemon, bot, thread, failed);
                self.report_left(daemon, bot, generation);
            }
            _ => {}
        }
    }

    fn item_started(&mut self, daemon: &Daemon, bot: &Seat, generation: u64, params: &Value) {
        let item = &params["item"];
        let id = item["id"].as_str().unwrap_or_default();
        self.helpers.named(item);
        match item["type"].as_str() {
            // Botloft's own words about a refusal, not a message of the bot's.
            Some("userMessage") if item["clientId"] == NOTE_ID => {}
            // The message was taken up: the oldest one written.
            Some("userMessage") => {
                if let Some(thread) = params["threadId"].as_str().or(self.thread.as_deref()) {
                    sink::session_started(daemon, bot, thread);
                }
                if let Some(uuid) = daemon.supervisor.oldest_message_began(bot, generation) {
                    sink::message_read(daemon, bot, &uuid);
                }
            }
            Some("contextCompaction") => {
                self.compacting = true;
                context::status(daemon, bot, &json!({ "status": "compacting" }));
            }
            Some("sleep") => {
                sink::pause_started(daemon, bot, id, item["durationMs"].as_u64());
                self.keep(id, codex_tools::of(item), false);
            }
            Some("imageGeneration") => {
                pictures::begin(daemon, bot, id, prompt(item), None);
                self.keep(id, codex_tools::of(item), false);
            }
            Some(kind) => {
                if kind == "commandExecution" {
                    let place = |key: &str| params[key].as_str().unwrap_or_default();
                    self.shared
                        .command_started(id, place("threadId"), place("turnId"));
                }
                self.show(daemon, bot, item);
            }
            None => {}
        }
    }

    /// Starts the lines of an item in the chat, if it is a tool.
    fn show(&mut self, daemon: &Daemon, bot: &Seat, item: &Value) {
        let tools = codex_tools::of(item);
        for tool in &tools {
            sink::tool_started(daemon, bot, &tool.id, &tool.name, &tool.input);
        }
        self.keep(item["id"].as_str().unwrap_or_default(), tools, false);
    }

    fn keep(&mut self, item: &str, tools: Vec<Tool>, helper: bool) {
        if !tools.is_empty() {
            self.open.insert(item.to_owned(), Open { tools, helper });
        }
    }

    fn item_completed(&mut self, daemon: &Daemon, bot: &Seat, generation: u64, item: &Value) {
        let id = item["id"].as_str().unwrap_or_default();
        self.helpers.named(item);
        match item["type"].as_str() {
            Some("contextCompaction") => {
                // The owner asked, or it was full and Codex did it by itself.
                let asked = daemon.contexts.get(bot).is_some_and(|c| c.compacting);
                let trigger = if asked { "manual" } else { "auto" };
                let done = json!({ "compact_metadata": { "trigger": trigger } });
                context::compacted(daemon, bot, &done);
            }
            Some("imageGeneration") => self.drew(daemon, bot, id, item),
            Some("agentMessage") if codex_questions::asked(daemon, bot, item) => {}
            Some("agentMessage") => {
                sink::reply(daemon, bot, item["text"].as_str().unwrap_or_default());
            }
            _ => {
                // What a search looks for may only be known as it ends.
                if !self.open.contains_key(id) {
                    self.show(daemon, bot, item);
                }
                let (failed, output) = codex_tools::outcome(item);
                self.close(daemon, bot, id, failed, &output);
                self.shared.command_done(id);
                self.shared
                    .tell_refused(id, self.thread.as_deref().unwrap_or_default());
                if self.left.iter().any(|left| left == id) {
                    self.left.retain(|left| left != id);
                    self.report_left(daemon, bot, generation);
                }
            }
        }
    }

    /// A picture is ready, or will not be.
    fn drew(&mut self, daemon: &Daemon, bot: &Seat, id: &str, item: &Value) {
        if self.open.remove(id).is_none() {
            pictures::begin(daemon, bot, id, prompt(item), None);
        }
        match codex_tools::picture(item) {
            Ok(bytes) => {
                pictures::landed(daemon, bot, id, &pictures::name_of(prompt(item)), &bytes);
            }
            Err(why) => pictures::failed(daemon, bot, id, why),
        }
    }

    /// Ends the lines of an item in the chat.
    fn close(&mut self, daemon: &Daemon, bot: &Seat, id: &str, failed: bool, output: &str) {
        let open = self.open.remove(id);
        for tool in open.iter().flat_map(|open| &open.tools) {
            sink::tool_finished(daemon, bot, &tool.id, failed, output);
        }
    }

    /// The turn is over. A command goes on until it ends by itself, as one
    /// the bot left in the background; anything else that did not end was cut
    /// with the turn.
    pub(super) fn close_left(&mut self, daemon: &Daemon, bot: &Seat, generation: u64) {
        let own = self.open.iter().filter(|(_, open)| !open.helper);
        let (left, cut): (Vec<_>, Vec<_>) = own
            .map(|(id, open)| {
                (
                    id.clone(),
                    open.tools.iter().all(|tool| tool.name == "Bash"),
                )
            })
            .partition(|(_, command)| *command);
        for (id, _) in cut {
            self.close(daemon, bot, &id, true, "");
        }
        self.left = left.into_iter().map(|(id, _)| id).collect();
        self.left.sort_unstable();
        self.report_left(daemon, bot, generation);
    }

    /// The helpers at work and the commands an earlier turn left running, as
    /// the list Claude Code sends of its own (spec 33.4).
    fn report_left(&self, daemon: &Daemon, bot: &Seat, generation: u64) {
        let task = |id: &str, kind: &str, what: &str| json!({ "task_id": id, "task_type": kind, "description": what });
        let working = self.helpers.working();
        let helpers = working
            .iter()
            .map(|(thread, what)| task(thread, "local_agent", what));
        let commands = self.left.iter().map(|id| {
            let tool = self.open.get(id).and_then(|open| open.tools.first());
            let what = tool.and_then(|tool| tool.input["command"].as_str());
            task(id, "local_bash", what.unwrap_or_default())
        });
        let tasks: Vec<Value> = helpers.chain(commands).collect();
        let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        let (agents, all) = (count(working.len()), count(tasks.len()));
        daemon
            .supervisor
            .agents_running(bot, generation, agents, all);
        background::changed(daemon, bot, &json!({ "tasks": tasks }));
    }

    /// The bot changed its list of steps (spec 45): a tool of its own, like
    /// Claude Code's.
    fn steps(&mut self, daemon: &Daemon, bot: &Seat, plan: &Value) {
        self.plans += 1;
        let turn = self.shared.turn().unwrap_or_default();
        let id = format!("plan-{turn}-{}", self.plans);
        let input = codex_tools::steps(plan);
        sink::tool_started(daemon, bot, &id, "TodoWrite", &input);
        todos::started(daemon, bot, &id, "TodoWrite", &input);
        sink::tool_finished(daemon, bot, &id, false, "");
        todos::finished(daemon, bot, &id, false, "", &Value::Null);
    }
}

/// What a picture is to show, as Codex words it.
fn prompt(item: &Value) -> &str {
    item["revisedPrompt"].as_str().unwrap_or_default()
}
