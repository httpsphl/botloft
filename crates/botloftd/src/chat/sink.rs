//! What any agent's output turns into in the chat (spec 8, 30): a reply, a
//! tool that starts and finishes, the end of a turn. An agent decodes its own
//! stream and calls these; saving the items and telling the app is the same
//! for all of them.

use botloft_core::chat::{
    PAUSE_TOOL, TOOL_OUTPUT_MAX, clip, tool_file, tool_input_max, tool_summary,
};
use botloft_core::command::{tool_explanation, wait_ms};
use botloft_core::edits::edit_lines;
use botloft_core::ids::BotId;
use botloft_core::protocol::{ChatBody, ReplyItem, TokenUsage, ToolItem, ToolStatus, TurnItem};
use serde_json::Value;

use tracing::{debug, warn};

use super::items;
use crate::seat::Seat;
use crate::state::{Daemon, Event};
use crate::{routines, screens};

/// The bot's reply text; nothing for an empty one, nor for one written after
/// `nothing_new` in a turn that had only routine runs to answer: those runs
/// end without a report, so the owner gets no unread mark (spec 20.5).
pub(crate) fn reply(daemon: &Daemon, bot: &Seat, text: &str) {
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    if daemon.routines.quiet_turn(bot) {
        debug!(bot = %bot.bot, "a reply after nothing_new was left out");
        return;
    }
    items::add_to(
        daemon,
        bot,
        ChatBody::Reply(ReplyItem {
            text: text.to_owned(),
            cloud: None,
        }),
    );
}

/// A tool the bot began to use, shown as running.
pub(crate) fn tool_started(daemon: &Daemon, bot: &Seat, id: &str, name: &str, input: &Value) {
    started(daemon, bot, id, name, input, None);
}

/// A tool of Claude Code, the one engine whose tool name says which shell
/// runs a command: one that only waits says for how long (spec 7.11).
pub(crate) fn claude_tool_started(
    daemon: &Daemon,
    bot: &Seat,
    id: &str,
    name: &str,
    input: &Value,
) {
    started(daemon, bot, id, name, input, turn_wait(name, input));
}

/// A pause of the bot's own, with no command behind it: `ms` is all it does
/// (spec 7.11).
pub(crate) fn pause_started(daemon: &Daemon, bot: &Seat, id: &str, ms: Option<u64>) {
    let input = serde_json::json!({ "duration_ms": ms });
    started(daemon, bot, id, PAUSE_TOOL, &input, ms.filter(|ms| *ms > 0));
}

fn started(daemon: &Daemon, bot: &Seat, id: &str, name: &str, input: &Value, wait_ms: Option<u64>) {
    items::add_to(
        daemon,
        bot,
        ChatBody::Tool(ToolItem {
            tool_use_id: id.to_owned(),
            name: name.to_owned(),
            summary: tool_summary(name, input),
            explanation: tool_explanation(name, input),
            input: clip(&input.to_string(), tool_input_max(name)),
            status: ToolStatus::Running,
            output: None,
            file: tool_file(name, input),
            // Counted before the input is cut (spec 8.2).
            lines: edit_lines(name, input),
            wait_ms,
        }),
    );
}

/// How long Claude Code lets a command hold the turn when the call names
/// no `timeout`, and the most a call may ask for (spec 19).
const CALL_TIMEOUT_MS: u64 = 120_000;
const MAX_CALL_TIMEOUT_MS: u64 = 600_000;

/// How long a command that only waits holds the turn (spec 7.11). One sent
/// to the background returns at once: its wait is the task's
/// (`background.rs`), not the call's.
fn turn_wait(name: &str, input: &Value) -> Option<u64> {
    if input["run_in_background"].as_bool() == Some(true) {
        return None;
    }
    // Claude Code cuts a call short at its `timeout`: a wait that does not
    // fit in it is not waited to the end.
    let limit = input["timeout"]
        .as_u64()
        .unwrap_or(CALL_TIMEOUT_MS)
        .min(MAX_CALL_TIMEOUT_MS);
    wait_ms(name, input).filter(|ms| *ms < limit)
}

/// The tool `id` finished, with what it printed. Does nothing for a tool the
/// chat does not know.
pub(crate) fn tool_finished(daemon: &Daemon, bot: &BotId, id: &str, failed: bool, output: &str) {
    let Ok(Some(item)) = daemon.store().tool_item(bot, id) else {
        return;
    };
    let ChatBody::Tool(tool) = item.body else {
        return;
    };
    // The Chrome's answers say where the agent's tabs are (spec 37.3).
    crate::chrome::seen::learned(daemon, bot, &tool.name, output);
    let body = ChatBody::Tool(ToolItem {
        status: if failed {
            ToolStatus::Failed
        } else {
            ToolStatus::Done
        },
        output: (!output.is_empty()).then(|| clip(output, TOOL_OUTPUT_MAX)),
        ..tool
    });
    items::update(daemon, bot, &item.id, body);
}

/// Who cut a turn short, if anyone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Stopped {
    No,
    /// `bots.interrupt` (spec 9.2).
    ByOwner,
    /// The turn went quiet (spec 7.9).
    ByBotloft,
}

/// The line that closes a turn: how long it took, its tokens and API price
/// (in US dollars) when the agent says, and the error it ended with, if any,
/// or who stopped it.
pub(crate) fn turn_finished(
    daemon: &Daemon,
    bot: &Seat,
    duration_ms: u64,
    tokens: Option<TokenUsage>,
    cost: Option<f64>,
    error: Option<String>,
    stopped: Stopped,
) {
    // A failed turn goes to the crew's chief (spec 10.6).
    crate::failures::turn_ended(daemon, bot, error.as_deref(), stopped == Stopped::ByBotloft);
    // A copy of the list names the session it belongs to, which
    // `session_started` saved before this (spec 45.3).
    let todos = crate::todos::turn_ended(daemon, bot);
    let session = todos.as_ref().and_then(|_| {
        daemon
            .store()
            .conversation_session(&bot.conversation)
            .ok()
            .flatten()
    });
    items::add_to(
        daemon,
        bot,
        ChatBody::Turn(TurnItem {
            duration_ms,
            tokens,
            cost_micros: cost.map(micros),
            error,
            stopped: stopped != Stopped::No,
            quiet: stopped == Stopped::ByBotloft,
            todos,
            session,
        }),
    );
}

/// Dollars as millionths of a dollar, as the chat item keeps them.
fn micros(cost: f64) -> u64 {
    (cost * 1_000_000.0).round().max(0.0) as u64
}

/// The message written with `uuid` was taken up by the bot: its delivery is
/// read, and a routine's run starts (spec 9.1).
pub(crate) fn message_read(daemon: &Daemon, bot: &Seat, uuid: &str) {
    let now = daemon.clock.now_ms();
    let read = daemon.store().mark_read(uuid, now);
    match read {
        Ok(Some(delivery)) => {
            routines::turn_began(daemon, bot, &delivery.message_id);
            // Its memory as the turn begins (spec 8.10).
            crate::versions::turn_began(daemon, bot);
            daemon.emit(Event::DeliveryChanged(delivery));
        }
        Ok(None) => {}
        Err(err) => warn!("could not mark a delivery read: {err}"),
    }
}

/// The agent has a conversation the next start resumes (spec 7.3).
pub(crate) fn session_started(daemon: &Daemon, bot: &Seat, session: &str) {
    let store = daemon.store();
    let known = store.conversation_session(&bot.conversation).ok().flatten();
    let new = known.as_deref() != Some(session);
    if new
        && let Err(err) = store.set_conversation_session(&bot.bot, &bot.conversation, Some(session))
    {
        warn!(bot = %bot, "could not save the session id: {err}");
    }
    drop(store);
    // Claude Code keeps its list of steps with the session (spec 45.3).
    if new {
        crate::todos::forget(daemon, bot);
    }
    daemon
        .supervisor
        .remember_session(&bot.conversation, session);
}

/// Everything that follows the end of a turn, whatever the agent: the
/// message whose replay could not be read, the routine's run, the screens,
/// the access to other crews, the bot's state.
pub(crate) fn finish_turn(daemon: &Daemon, bot: &Seat, generation: u64, failed: bool) {
    if let Some(uuid) = daemon.supervisor.begun_unseen(bot, generation) {
        message_read(daemon, bot, &uuid);
    }
    routines::turn_ended(daemon, bot, failed);
    // What the bot did to its memory in this turn (spec 8.10).
    crate::versions::turn_ended(daemon, bot);
    screens::turn_ended(daemon, bot);
    daemon.crew_access.end_turn(bot);
    daemon.supervisor.turn_ended(bot, generation);
}

#[cfg(test)]
mod tests {
    use super::turn_wait;
    use serde_json::json;

    #[test]
    fn a_wait_the_call_would_cut_short_gets_no_countdown() {
        let wait = |input| turn_wait("Bash", &input);
        assert_eq!(wait(json!({ "command": "sleep 60" })), Some(60_000));
        // A call that names no timeout gets two minutes.
        assert_eq!(wait(json!({ "command": "sleep 120" })), None);
        assert_eq!(wait(json!({ "command": "sleep 300" })), None);
        let longer = json!({ "command": "sleep 300", "timeout": 310_000 });
        assert_eq!(wait(longer), Some(300_000));
        let shorter = json!({ "command": "sleep 10", "timeout": 5_000 });
        assert_eq!(wait(shorter), None);
        // And none runs for more than ten, whatever it asks for.
        let most = json!({ "command": "sleep 900", "timeout": 900_000 });
        assert_eq!(wait(most), None);
        let behind = json!({ "command": "sleep 5", "run_in_background": true });
        assert_eq!(wait(behind), None);
    }
}
