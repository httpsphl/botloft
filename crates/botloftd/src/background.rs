//! What a bot left running in the background (spec 33.4): the live list
//! Claude Code sends whenever it changes, and stopping one of its tasks.
//! Nothing is stored: the tasks end with the process, and so does the list.
//! Each conversation of a bot has its own (spec 40.4).

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{
    BackgroundKind, BackgroundTask, BotBackgroundChanged, BotsStopTaskParams,
};
use serde_json::Value;
use tracing::debug;

use crate::chat::control;
use crate::seat::Seat;
use crate::service::bots::active;
use crate::service::conversations::seat_of;
use crate::service::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

/// The most tasks kept for one conversation.
const MAX_TASKS: usize = 50;
/// The longest description kept, in characters.
const MAX_DESCRIPTION: usize = 300;

mod waits;

#[derive(Default)]
pub struct Backgrounds {
    conversations: Mutex<HashMap<ConversationId, Vec<BackgroundTask>>>,
    waits: waits::Waits,
}

impl Backgrounds {
    fn lock(&self) -> MutexGuard<'_, HashMap<ConversationId, Vec<BackgroundTask>>> {
        self.conversations
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// What the main conversation of `bot` has running now; empty when
    /// nothing is.
    pub fn get(&self, bot: &BotId) -> Vec<BackgroundTask> {
        self.get_in(&ConversationId::main_of(bot))
    }

    /// What one conversation has running now (spec 40.5).
    pub fn get_in(&self, conversation: &ConversationId) -> Vec<BackgroundTask> {
        self.lock().get(conversation).cloned().unwrap_or_default()
    }
}

/// `system/background_tasks_changed`: the whole live list, which replaces
/// the one before. Tasks Claude Code runs for itself (`ambient`) stay out.
pub(crate) fn changed(daemon: &Daemon, bot: &Seat, event: &Value) {
    let now = daemon.clock.now_ms();
    let listed = event["tasks"].as_array().map_or(&[][..], Vec::as_slice);
    let waits = &daemon.background.waits;
    replace(daemon, bot, |before| {
        listed
            .iter()
            .filter(|task| task["ambient"].as_bool() != Some(true))
            .filter_map(|task| {
                let id = task["task_id"].as_str().filter(|id| !id.is_empty())?;
                let known = before.iter().find(|known| known.task_id == id);
                let seen_at = known.map_or(now, |known| known.seen_at);
                let started = waits.take_due(&bot.conversation, id);
                let until = known.and_then(|known| known.until).or(started);
                Some(BackgroundTask {
                    task_id: id.to_owned(),
                    kind: kind_of(task["task_type"].as_str()),
                    description: task["description"]
                        .as_str()
                        .unwrap_or_default()
                        .chars()
                        .take(MAX_DESCRIPTION)
                        .collect(),
                    seen_at,
                    until,
                })
            })
            .take(MAX_TASKS)
            .collect()
    });
}

fn kind_of(task_type: Option<&str>) -> BackgroundKind {
    match task_type {
        Some("local_bash") => BackgroundKind::Command,
        Some("local_agent") => BackgroundKind::Agent,
        Some("remote_agent") => BackgroundKind::Remote,
        _ => BackgroundKind::Other,
    }
}

/// A shell tool call of the bot's own (not a subagent's): if it only waits,
/// how long is kept for the task it may start in the background.
pub(crate) fn tool_called(daemon: &Daemon, bot: &Seat, call: &str, tool: &str, input: &Value) {
    if call.is_empty() {
        return;
    }
    if let Some(ms) = botloft_core::command::wait_ms(tool, input) {
        daemon.background.waits.called(&bot.conversation, call, ms);
    }
}

/// `system/task_started`: the event that says, in fields of its own, which
/// tool call a task runs. A command that only waits is due when its wait is over, counted
/// from now. The list may have the task already or bring it next.
pub(crate) fn task_started(daemon: &Daemon, bot: &Seat, event: &Value) {
    let text = |key: &str| event[key].as_str().filter(|text| !text.is_empty());
    let (Some(task), Some(call)) = (text("task_id"), text("tool_use_id")) else {
        return;
    };
    let waits = &daemon.background.waits;
    let Some(ms) = waits.take_call(&bot.conversation, call) else {
        return;
    };
    // A command the bot waits on in its turn ends before the turn does.
    if event["is_backgrounded"].as_bool() == Some(false) {
        return;
    }
    let until = daemon
        .clock
        .now_ms()
        .saturating_add(i64::try_from(ms).unwrap_or(i64::MAX));
    debug!(bot = %bot, task, ms, "a background task that only waits");
    replace(daemon, bot, |before| {
        if !before.iter().any(|known| known.task_id == task) {
            waits.keep_due(&bot.conversation, task, until);
        }
        before
            .iter()
            .cloned()
            .map(|mut known| {
                if known.task_id == task {
                    known.until = Some(until);
                }
                known
            })
            .collect()
    });
}

/// The process is gone, and what it ran in the background with it.
pub(crate) fn process_ended(daemon: &Daemon, bot: &Seat) {
    daemon.background.waits.forget(&bot.conversation);
    replace(daemon, bot, |_| Vec::new());
}

/// Puts the new list in place and tells the app when it differs:
/// `bot.background` is the main conversation's (spec 40.5).
fn replace(
    daemon: &Daemon,
    seat: &Seat,
    make: impl FnOnce(&[BackgroundTask]) -> Vec<BackgroundTask>,
) {
    let tasks = {
        let mut conversations = daemon.background.lock();
        let before = conversations
            .get(&seat.conversation)
            .map_or(&[][..], Vec::as_slice);
        let after = make(before);
        if after == before {
            return;
        }
        if after.is_empty() {
            conversations.remove(&seat.conversation);
        } else {
            conversations.insert(seat.conversation.clone(), after.clone());
        }
        after
    };
    debug!(bot = %seat, tasks = tasks.len(), "background tasks");
    if seat.is_main() {
        daemon.emit(Event::BotBackground(BotBackgroundChanged {
            bot_id: seat.bot.clone(),
            tasks,
        }));
    }
    daemon.emit(Event::ConversationTouched(seat.clone()));
}

/// `bots.stopTask`: asks the conversation's process to end one of its
/// tasks. It answers with a new list without it (spec 33.4).
pub fn stop(daemon: &Daemon, params: BotsStopTaskParams) -> ApiResult<()> {
    let store = daemon.store();
    let (_, record) = active(&store, &params.bot_id)?;
    let seat = seat_of(&store, &record, params.conversation_id, true)?;
    let known = daemon
        .background
        .get_in(&seat.conversation)
        .iter()
        .any(|task| task.task_id == params.task_id);
    if !known {
        return Err(ApiError::NotFound(format!(
            "bot {} has no task {} running",
            record.id, params.task_id
        )));
    }
    daemon
        .supervisor
        .write_control_to(
            &seat.conversation,
            control::stop_task_request(&params.task_id),
        )
        .map_err(|_| ApiError::Conflict(format!("bot {} is not running", record.id)))
}
