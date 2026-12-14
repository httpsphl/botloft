//! What any agent's output turns into in the chat (spec 8, 30): a reply, a
//! tool that starts and finishes, the end of a turn. An agent decodes its own
//! stream and calls these; saving the items and telling the app is the same
//! for all of them.

use botloft_core::chat::{TOOL_OUTPUT_MAX, clip, tool_file, tool_input_max, tool_summary};
use botloft_core::command::tool_explanation;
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
        }),
    );
}

/// A tool the bot began to use, shown as running.
pub(crate) fn tool_started(daemon: &Daemon, bot: &Seat, id: &str, name: &str, input: &Value) {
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
        }),
    );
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
