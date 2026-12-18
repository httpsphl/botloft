//! Claude Code's stream-json, decoded into the chat (spec 8.1, 30): what each
//! event means for the chat and the bot's state
//! (spec 8.1). Fields are read defensively: the format is not documented
//! and grows between Claude Code versions.

use botloft_core::protocol::TokenUsage;
use serde_json::Value;
use tracing::debug;

use super::{account, control, sink};
use crate::seat::Seat;
use crate::state::Daemon;
use crate::{context, service};

pub(crate) fn apply(daemon: &Daemon, bot: &Seat, generation: u64, event: &Value) {
    // Lines from a process that was replaced say nothing about the new one.
    if !daemon.supervisor.is_current(bot, generation) {
        return;
    }
    let kind = event["type"].as_str().unwrap_or_default();
    let subtype = event["subtype"].as_str();
    // Subagents work inside a tool call; their traffic stays out of the chat.
    let from_subagent = !event["parent_tool_use_id"].is_null();
    match kind {
        "system" if subtype == Some("init") => {
            init(daemon, bot, event);
            daemon.supervisor.turn_began(bot, generation);
        }
        "system" if subtype == Some("background_tasks_changed") => {
            let (agents, tasks) = task_counts(event);
            daemon
                .supervisor
                .agents_running(bot, generation, agents, tasks);
            crate::background::changed(daemon, bot, event);
        }
        "system" if subtype == Some("task_started") => {
            crate::background::task_started(daemon, bot, event);
        }
        "system" if subtype == Some("status") => context::status(daemon, bot, event),
        "system" if subtype == Some("compact_boundary") => context::compacted(daemon, bot, event),
        "control_response" => control::answered(daemon, bot, event),
        "stream_event" if !from_subagent => crate::screens::stream(daemon, bot, event),
        "assistant" if !from_subagent => assistant(daemon, bot, generation, event),
        "user" if event["isReplay"].as_bool() == Some(true) => {
            let uuid = event["uuid"].as_str();
            daemon.supervisor.message_began(bot, generation, uuid);
            replay(daemon, bot, event);
        }
        "user" if !from_subagent => {
            crate::changes::operation(daemon, bot, &event["tool_use_result"]);
            tool_results(daemon, bot, event);
        }
        "rate_limit_event" => account::rate_limit(daemon, bot, generation, event),
        "result" => result(daemon, bot, generation, event),
        _ => debug!(bot = %bot, kind, subtype, "stream event not used"),
    }
}

/// How many of the background tasks Claude Code lists are subagents, and
/// how many there are in all. Shell commands and monitors can run for as
/// long as the bot lives, so they do not count as work; they only keep it
/// from sleeping, since they end with the process (spec 7.7).
fn task_counts(event: &Value) -> (u32, u32) {
    let tasks = event["tasks"].as_array().map_or(&[][..], Vec::as_slice);
    let agents = tasks
        .iter()
        .filter(|task| task["task_type"] == "local_agent")
        .count();
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    (count(agents), count(tasks.len()))
}

/// Every turn starts with the mode and the model in use (spec 7.4), and,
/// in an agent given claude.ai connectors, how each stands (spec 34.3).
fn init(daemon: &Daemon, bot: &Seat, event: &Value) {
    if let Some(mode) = event["permissionMode"].as_str() {
        service::modes::reported(daemon, bot, mode);
    }
    if let Some(model) = event["model"].as_str() {
        service::models::reported(daemon, bot, model);
    }
    crate::connectors::seen(daemon, &event["mcp_servers"]);
    crate::plugins::not_loaded(bot, event);
    crate::skills::seen(daemon, &bot.bot, event);
}

/// The piece of reply text a `stream_event` carries, if that is what it is
/// (spec 8.3). A subagent's text stays out of the chat.
pub(crate) fn live_text(event: &Value) -> Option<&str> {
    if event["type"] != "stream_event" || !event["parent_tool_use_id"].is_null() {
        return None;
    }
    let inner = &event["event"];
    if inner["type"] != "content_block_delta" || inner["delta"]["type"] != "text_delta" {
        return None;
    }
    inner["delta"]["text"]
        .as_str()
        .filter(|text| !text.is_empty())
}

pub(super) fn blocks(event: &Value) -> &[Value] {
    event["message"]["content"]
        .as_array()
        .map_or(&[], Vec::as_slice)
}

fn assistant(daemon: &Daemon, bot: &Seat, generation: u64, event: &Value) {
    if let Some(error) = event["error"].as_str() {
        account::failed_turn(daemon, bot, generation, error, event);
        return;
    }
    // What `/compact` printed is the daemon's to tell, not a reply.
    if context::command_output(daemon, bot, event) {
        return;
    }
    context::used(daemon, bot, &event["message"]);
    for block in blocks(event) {
        match block["type"].as_str() {
            Some("text") => sink::reply(daemon, bot, block["text"].as_str().unwrap_or_default()),
            Some("tool_use") => {
                let id = block["id"].as_str().unwrap_or_default();
                let name = block["name"].as_str().unwrap_or("tool");
                sink::claude_tool_started(daemon, bot, id, name, &block["input"]);
                crate::todos::started(daemon, bot, id, name, &block["input"]);
                crate::background::tool_called(daemon, bot, id, name, &block["input"]);
            }
            _ => {}
        }
    }
}

/// The bot began the turn for a message the courier wrote (spec 9.1).
fn replay(daemon: &Daemon, bot: &Seat, event: &Value) {
    super::session::began(daemon, bot, event);
    let Some(uuid) = event["uuid"].as_str() else {
        return;
    };
    sink::message_read(daemon, bot, uuid);
}

fn tool_results(daemon: &Daemon, bot: &Seat, event: &Value) {
    let results: Vec<&Value> = blocks(event)
        .iter()
        .filter(|block| block["type"] == "tool_result")
        .collect();
    // Claude Code's own record of a result is the event's: it says which
    // only when the event has one.
    let record = match results.len() {
        1 => &event["tool_use_result"],
        _ => &Value::Null,
    };
    for block in results {
        let Some(id) = block["tool_use_id"].as_str() else {
            continue;
        };
        crate::screens::tool_done(daemon, bot, id);
        let failed = block["is_error"].as_bool() == Some(true);
        let output = result_text(&block["content"]);
        sink::tool_finished(daemon, bot, id, failed, &output);
        crate::todos::finished(daemon, bot, id, failed, &output, record);
    }
}

/// The text of a tool result: a string, or text blocks among others.
fn result_text(content: &Value) -> String {
    match content {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

fn result(daemon: &Daemon, bot: &Seat, generation: u64, event: &Value) {
    // No turn began, so none ended: nothing of this is for the chat.
    if super::session::missing(event) {
        debug!(bot = %bot, "Claude Code does not have the conversation to resume");
        daemon.supervisor.session_missing(bot, generation);
        // A list brought back with that session went with it (spec 45.3).
        crate::todos::forget(daemon, bot);
        return;
    }
    // A turn ran, so the conversation is on disk even when the replay that
    // says so was too long to read (spec 7.3).
    super::session::began(daemon, bot, event);
    let cost = crate::service::costs::turn_ended(daemon, bot, generation, event);
    let reloaded = context::reloaded(daemon, bot);
    let failed = event["is_error"].as_bool() == Some(true);
    // The owner stopped it (`bots.interrupt`, spec 9.2): Claude Code says the
    // turn was cut, `aborted_streaming` or `aborted_tools`. Not an error.
    let stopped = failed
        && event["terminal_reason"]
            .as_str()
            .is_some_and(|reason| reason.starts_with("aborted"));
    let error = (failed && !stopped).then(|| {
        event["terminal_reason"]
            .as_str()
            .or_else(|| event["subtype"].as_str())
            .unwrap_or("error")
            .to_owned()
    });
    // A request cut while it streamed is not counted: Claude Code reports
    // nothing for it (spec 19), and "0 tokens" would not be true.
    let used = tokens(&event["usage"], reloaded).filter(|used| {
        !stopped || used.input + used.cache_write + used.cache_read + used.output > 0
    });
    // Botloft asks the same way when a turn went quiet (spec 7.9). Any end
    // of the turn answers that request.
    let by_botloft = daemon.supervisor.took_quiet_stop(bot, generation);
    let stopped = match (stopped, by_botloft) {
        (false, _) => sink::Stopped::No,
        (true, true) => sink::Stopped::ByBotloft,
        (true, false) => sink::Stopped::ByOwner,
    };
    // A compaction ends like a turn; its notice already says what happened.
    if !context::turn_ended(daemon, bot, event) {
        sink::turn_finished(
            daemon,
            bot,
            event["duration_ms"].as_u64().unwrap_or_default(),
            used,
            cost,
            error,
            stopped,
        );
    }
    sink::finish_turn(daemon, bot, generation, failed);
}

/// The turn's tokens from the `usage` of a `result`: the sum of the turn's
/// requests, not of the whole session like `modelUsage` (spec 8.7, 19).
/// `reloaded` is the daemon's own count, part of the cache write.
fn tokens(usage: &Value, reloaded: u64) -> Option<TokenUsage> {
    if !usage.is_object() {
        return None;
    }
    let count = |key: &str| usage[key].as_u64().unwrap_or_default();
    Some(TokenUsage {
        input: count("input_tokens"),
        cache_write: count("cache_creation_input_tokens"),
        reloaded: reloaded.min(count("cache_creation_input_tokens")),
        cache_read: count("cache_read_input_tokens"),
        output: count("output_tokens"),
    })
}
