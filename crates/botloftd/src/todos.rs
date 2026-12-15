//! The list of steps an agent keeps while it works (spec 45): Claude Code's
//! task list, read from the calls that change it. Only the copy at the end
//! of a turn that changed it is saved, in the turn's item, with the session
//! it belongs to: Claude Code keeps the list with its session, so a daemon
//! that starts again takes the last copy back for a conversation that still
//! resumes that session (spec 45.3). Each conversation of an agent has its
//! own.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{BotTodosChanged, TodoItem};
use botloft_core::todos::{apply, changes_todos};
use serde_json::Value;
use tracing::{debug, warn};

use crate::seat::Seat;
use crate::state::{Daemon, Event};

#[derive(Default)]
struct List {
    todos: Vec<TodoItem>,
    /// Calls to the list waiting for their result, by tool use id: what
    /// they were and their input.
    calls: HashMap<String, (String, Value)>,
    /// The list changed in the turn under way.
    changed: bool,
}

#[derive(Default)]
pub struct Todos {
    conversations: Mutex<HashMap<ConversationId, List>>,
}

impl Todos {
    fn lock(&self) -> MutexGuard<'_, HashMap<ConversationId, List>> {
        self.conversations
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The list of the main conversation of `bot`; empty when it has none.
    pub fn get(&self, bot: &BotId) -> Vec<TodoItem> {
        self.get_in(&ConversationId::main_of(bot))
    }

    /// The list of one conversation (spec 40.5).
    pub fn get_in(&self, conversation: &ConversationId) -> Vec<TodoItem> {
        self.lock()
            .get(conversation)
            .map(|list| list.todos.clone())
            .unwrap_or_default()
    }
}

/// A tool call began. One that changes the list waits for its result:
/// only a call that worked counts, and a new step's id comes with it.
pub(crate) fn started(daemon: &Daemon, seat: &Seat, id: &str, name: &str, input: &Value) {
    if !changes_todos(name) || id.is_empty() {
        return;
    }
    daemon
        .todos
        .lock()
        .entry(seat.conversation.clone())
        .or_default()
        .calls
        .insert(id.to_owned(), (name.to_owned(), input.clone()));
}

/// The tool call `id` ended with `output`, and Claude Code's own record of
/// it (`tool_use_result`, `null` when unknown).
pub(crate) fn finished(
    daemon: &Daemon,
    seat: &Seat,
    id: &str,
    failed: bool,
    output: &str,
    result: &Value,
) {
    let todos = {
        let mut conversations = daemon.todos.lock();
        let Some(list) = conversations.get_mut(&seat.conversation) else {
            return;
        };
        let Some((name, input)) = list.calls.remove(id) else {
            return;
        };
        if failed || !apply(&mut list.todos, &name, &input, output, result) {
            return;
        }
        list.changed = true;
        list.todos.clone()
    };
    debug!(bot = %seat, steps = todos.len(), "todo list");
    tell(daemon, seat, todos);
}

/// The list as the turn leaves it, when the turn changed it (spec 45.2).
pub(crate) fn turn_ended(daemon: &Daemon, seat: &Seat) -> Option<Vec<TodoItem>> {
    let mut conversations = daemon.todos.lock();
    let list = conversations.get_mut(&seat.conversation)?;
    list.calls.clear();
    // A list the turn emptied is kept empty, so an older copy is not
    // taken back after a restart.
    std::mem::take(&mut list.changed).then(|| list.todos.clone())
}

/// Takes back, as the daemon starts and before any agent does, the list
/// each conversation had at the end of its last turn that changed it, when
/// the conversation still resumes that session (spec 45.3).
pub fn restore(daemon: &Daemon) {
    let saved = daemon.store().saved_todos();
    let saved = match saved {
        Ok(saved) => saved,
        Err(err) => {
            warn!("could not read the saved lists of steps: {err}");
            return;
        }
    };
    let mut conversations = daemon.todos.lock();
    for (conversation, todos) in saved {
        conversations.insert(
            conversation,
            List {
                todos,
                ..List::default()
            },
        );
    }
}

/// The conversation went on in a new session (a fresh start, or one
/// Claude Code no longer had): its list stayed with the old one.
pub(crate) fn forget(daemon: &Daemon, seat: &Seat) {
    let had = daemon
        .todos
        .lock()
        .remove(&seat.conversation)
        .is_some_and(|list| !list.todos.is_empty());
    if had {
        tell(daemon, seat, Vec::new());
    }
}

/// `bot.todos` is the main conversation's (spec 40.5); every conversation
/// gets `conversation.changed`.
fn tell(daemon: &Daemon, seat: &Seat, todos: Vec<TodoItem>) {
    if seat.is_main() {
        daemon.emit(Event::BotTodos(BotTodosChanged {
            bot_id: seat.bot.clone(),
            todos,
        }));
    }
    daemon.emit(Event::ConversationTouched(seat.clone()));
}
