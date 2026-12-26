//! What `agy acp` prints, as the chat, the bot's state and the owner's
//! questions (spec 30.3). It asks before what its mode does not allow: a
//! folder Botloft fences is refused at once, a bot that asks for nothing goes
//! on, one that accepts edits also makes them in the crew's work folder, and
//! otherwise the owner is asked in the chat as for Claude Code.

use std::path::PathBuf;
use std::sync::Arc;

use botloft_core::protocol::{AgentKind, PermissionMode};
use serde_json::{Value, json};

use super::agy_pictures::{self, Pictures};
use super::agy_wire::{Answer, Kind, Over, Shared};
use super::agy_words::{chunk, shown, without_dots};
use super::asking::{self, touches};
use super::work_edits::in_work_folder;
use super::{OutputDecoder, agy_tools, agy_turn};
use crate::chat::live;
use crate::chat::sink::{self, Stopped};
use crate::plan_usage::plans;
use crate::seat::Seat;
use crate::state::Daemon;
use crate::{context, titles, todos};

/// Why a fenced folder is refused (spec 7.5).
const FENCED: &str = "That folder belongs to another crew or to Botloft, and is not yours to use.";

/// A tool that runs, until its result or the end of the turn.
struct Open {
    id: String,
    /// The document of a plan, which is shown instead of the call.
    plan: Option<String>,
}

/// Reads what the process prints and tells the daemon.
pub(super) struct AgyDecoder {
    shared: Arc<Shared>,
    fenced: Vec<PathBuf>,
    /// The crew's, which `agy` does not take for one of its own.
    work_folder: Option<PathBuf>,
    /// The reply text written since the last tool.
    said: String,
    /// Where in `said` the last piece starts, when it is a complaint.
    complaint: Option<usize>,
    open: Vec<Open>,
    pictures: Arc<Pictures>,
}

impl AgyDecoder {
    pub(super) fn new(
        shared: Arc<Shared>,
        fenced: Vec<PathBuf>,
        work_folder: Option<PathBuf>,
        pictures: Arc<Pictures>,
    ) -> Self {
        Self {
            shared,
            fenced,
            work_folder,
            pictures,
            said: String::new(),
            complaint: None,
            open: Vec::new(),
        }
    }
}

impl OutputDecoder for AgyDecoder {
    fn live_text<'a>(&mut self, event: &'a Value) -> Option<&'a str> {
        // The first piece of a turn goes through `handle`, which also says
        // that the message was read; what `/compact` prints is no reply.
        let text = chunk(event).filter(|text| self.shared.talking() && shown(text))?;
        self.hear(text);
        Some(text)
    }

    fn handle(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, event: &Value) {
        if !daemon.supervisor.is_current(bot, generation) {
            return;
        }
        let params = &event["params"];
        match (event["method"].as_str(), event.get("id")) {
            (None, Some(_)) => self.answered(daemon, bot, generation, event),
            (Some("session/request_permission"), Some(id)) => {
                self.permission(daemon, bot, generation, id, params);
            }
            (Some("elicitation/create"), Some(id)) => {
                self.shared.respond(id, json!({ "action": "decline" }));
            }
            (Some(_), Some(id)) => self.shared.refuse(id),
            (Some("session/update"), None) => {
                self.update(daemon, bot, generation, event, &params["update"]);
            }
            _ => {}
        }
    }
}

impl AgyDecoder {
    fn answered(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, event: &Value) {
        match self.shared.answered(event) {
            Answer::Ready => {
                if let Some(session) = self.shared.session() {
                    self.pictures.of_session(&session);
                }
                if let Some(model) = self.shared.model() {
                    crate::service::models::reported(daemon, bot, &model);
                }
                plans::ask_aside(daemon, AgentKind::Agy);
            }
            Answer::Turn(over) => self.turn_over(daemon, bot, generation, over),
            Answer::SignedOut => agy_turn::signed_out(daemon, bot, generation),
            Answer::Failed(reason) => {
                daemon
                    .supervisor
                    .start_refused(daemon, bot, generation, &reason);
            }
            Answer::None => {}
        }
    }

    fn update(
        &mut self,
        daemon: &Arc<Daemon>,
        bot: &Seat,
        generation: u64,
        event: &Value,
        update: &Value,
    ) {
        match update["sessionUpdate"].as_str() {
            Some("agent_message_chunk") => {
                self.began(daemon, bot, generation);
                if let Some(text) = chunk(event) {
                    self.hear(text);
                    if self.shared.talking() && shown(text) {
                        live(daemon, bot, text.to_owned());
                    }
                }
            }
            Some("agent_thought_chunk") => self.began(daemon, bot, generation),
            Some("tool_call" | "tool_call_update") => {
                self.began(daemon, bot, generation);
                self.tool(daemon, bot, generation, update);
            }
            // It names every conversation by itself (spec 40.6).
            Some("session_info_update") => {
                titles::told(daemon, bot, update["title"].as_str().unwrap_or_default());
            }
            Some("usage_update") => {
                let count = |key: &str| update[key].as_u64().unwrap_or_default();
                let (used, size) = (count("used"), count("size"));
                // What the compaction itself held is no size to show.
                let compacting = daemon.contexts.get(bot).is_some_and(|now| now.compacting);
                if used > 0 && size > 0 && !compacting {
                    context::report(daemon, bot, used, size);
                }
            }
            _ => {}
        }
    }

    /// Keeps a piece of the reply.
    fn hear(&mut self, text: &str) {
        self.shared.spoke();
        self.complaint = agy_turn::complaint(text).map(|_| self.said.len());
        self.said.push_str(text);
    }

    /// The running turn gave its first sign: its message was taken up, and
    /// the conversation is one to resume.
    fn began(&self, daemon: &Daemon, bot: &Seat, generation: u64) {
        match self.shared.first_sign() {
            Some(Kind::Message) => {
                if let Some(session) = self.shared.session() {
                    sink::session_started(daemon, bot, &session);
                }
                if let Some(uuid) = daemon.supervisor.oldest_message_began(bot, generation) {
                    sink::message_read(daemon, bot, &uuid);
                }
            }
            Some(Kind::Compact) => daemon.supervisor.turn_began(bot, generation),
            None => {}
        }
    }

    fn tool(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, call: &Value) {
        let id = call["toolCallId"].as_str().unwrap_or_default();
        if id.is_empty() {
            return;
        }
        let known = self.open.iter().position(|open| open.id == id);
        if known.is_none() && call["sessionUpdate"] == "tool_call" {
            // What came before the tool is a reply of its own.
            self.reply(daemon, bot);
            if let Some(asked) = agy_pictures::asked(call) {
                self.pictures.begin(daemon, bot, generation, asked);
                return;
            }
            // One a helper made without being called again.
            self.pictures.look(daemon, bot, false);
            let plan = agy_tools::plan(call).map(str::to_owned);
            if plan.is_none() {
                let (name, input) = agy_tools::named(call);
                sink::tool_started(daemon, bot, id, &name, &input);
                todos::started(daemon, bot, id, &name, &input);
            }
            self.open.push(Open {
                id: id.to_owned(),
                plan,
            });
        }
        let failed = match call["status"].as_str() {
            Some("completed") => false,
            Some("failed") => true,
            _ => return,
        };
        let output = agy_tools::output(call);
        let Some(at) = self.open.iter().position(|open| open.id == id) else {
            // A picture is not there yet when its call ends well.
            if failed {
                self.pictures.refused(daemon, bot, id, &output);
            }
            return;
        };
        let open = self.open.remove(at);
        close(daemon, bot, &open, failed, &output);
    }

    /// The reply written so far becomes a chat item.
    fn reply(&mut self, daemon: &Daemon, bot: &Seat) {
        let said = std::mem::take(&mut self.said);
        self.complaint = None;
        sink::reply(daemon, bot, without_dots(&said));
    }

    /// Botloft's own tools go through; for the rest, the owner decides.
    fn permission(
        &self,
        daemon: &Arc<Daemon>,
        bot: &Seat,
        generation: u64,
        id: &Value,
        params: &Value,
    ) {
        let option = |kind: &str, usual: &str| {
            let options = params["options"].as_array();
            let id = options.into_iter().flatten().find_map(|option| {
                (option["kind"] == kind).then(|| option["optionId"].as_str())?
            });
            json!({ "outcome": { "outcome": "selected", "optionId": id.unwrap_or(usual) } })
        };
        let (allow, deny) = (option("allow_once", "allow"), option("reject_once", "deny"));
        let call = &params["toolCall"];
        let (tool, input) = agy_tools::named(call);
        // Another crew's folder, or Botloft's own: not for the owner to be
        // asked about (spec 7.5).
        let about = ["file_path", "command"].map(|key| input[key].as_str().unwrap_or_default());
        if about.iter().any(|text| touches(&self.fenced, text)) {
            self.shared.deny(id, deny, &tool, FENCED);
            return;
        }
        let mode = asking::mode(daemon, bot);
        let accepted = mode == PermissionMode::AcceptEdits
            && matches!(tool.as_str(), "Write" | "Edit" | "MultiEdit")
            && self
                .work_folder
                .as_ref()
                .is_some_and(|folder| in_work_folder(folder, about[0]));
        if tool.starts_with("mcp__botloft__")
            || mode == PermissionMode::BypassPermissions
            || accepted
        {
            self.shared.respond(id, allow);
            return;
        }
        let item = call["toolCallId"].as_str().unwrap_or_default().to_owned();
        let (daemon, shared) = (Arc::clone(daemon), Arc::clone(&self.shared));
        let (bot, id) = (bot.clone(), id.clone());
        // The owner may take a while: the output goes on in the meantime.
        tokio::spawn(async move {
            match asking::decide(&daemon, &bot, generation, &tool, &input, &item).await {
                Ok(()) => shared.respond(&id, allow),
                Err(why) => shared.deny(&id, deny, &tool, &why),
            }
        });
    }

    fn turn_over(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, over: Over) {
        self.began(daemon, bot, generation);
        let by_botloft = daemon.supervisor.took_quiet_stop(bot, generation);
        if over.kind == Kind::Compact {
            let said = std::mem::take(&mut self.said);
            self.complaint = None;
            agy_turn::compacted(daemon, bot, said.trim(), &over.outcome);
            self.shared.turn_done();
            sink::finish_turn(daemon, bot, generation, over.outcome.is_err());
            return;
        }
        let refused = self.complaint.and_then(|at| {
            let complaint = agy_turn::complaint(&self.said[at..])?;
            let error = agy_turn::refused(complaint, over.outcome.as_ref().ok()?)?;
            self.said.truncate(at);
            Some(error)
        });
        self.pictures.over(daemon, bot);
        self.reply(daemon, bot);
        let result = match refused.map_or(over.outcome, Err) {
            Ok(result) => result,
            Err(error) => {
                self.close_all(daemon, bot, true);
                agy_turn::failed(&self.shared, daemon, bot, generation, &error, over.ran);
                return;
            }
        };
        let reason = result["stopReason"].as_str().unwrap_or("end_turn");
        let stopped = match (reason, by_botloft) {
            ("cancelled", true) => Stopped::ByBotloft,
            ("cancelled", false) => Stopped::ByOwner,
            _ => Stopped::No,
        };
        // A question of its own leaves its tool open: the reply asks it.
        self.close_all(daemon, bot, stopped != Stopped::No);
        let error = (!matches!(reason, "end_turn" | "cancelled")).then(|| reason.to_owned());
        let failed = error.is_some();
        let tokens = agy_turn::plus(over.before, agy_turn::tokens(&result["usage"]));
        let ms = agy_turn::millis(over.ran);
        sink::turn_finished(daemon, bot, ms, tokens, None, error, stopped);
        self.shared.turn_done();
        sink::finish_turn(daemon, bot, generation, failed);
        plans::ask_aside(daemon, AgentKind::Agy);
    }

    fn close_all(&mut self, daemon: &Daemon, bot: &Seat, failed: bool) {
        for open in self.open.drain(..) {
            close(daemon, bot, &open, failed, "");
        }
    }
}

/// The tool ended, or the turn did before it.
fn close(daemon: &Daemon, bot: &Seat, open: &Open, failed: bool, output: &str) {
    match &open.plan {
        Some(plan) if !failed => sink::reply(daemon, bot, plan),
        Some(_) => {}
        None => {
            sink::tool_finished(daemon, bot, &open.id, failed, output);
            todos::finished(daemon, bot, &open.id, failed, output, &Value::Null);
        }
    }
}
