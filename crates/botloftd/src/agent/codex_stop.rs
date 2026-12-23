//! Stopping what a Codex agent does (spec 9.2, 30.3.2). `turn/interrupt` ends
//! the turn but not the command it waits on, which Codex keeps as a terminal
//! of the thread, nor the helpers, each with a thread and a turn of its own:
//! those are ended one by one.

use serde_json::{Value, json};

use super::{Pending, Shared, State};

/// Which commands of a thread to end, once Codex lists them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Ending {
    /// Those a turn started; what an earlier one left running stays.
    Turn(String),
    /// The one of this item.
    Item(String),
}

impl Shared {
    /// What the daemon asks of the process besides messages.
    pub(super) fn control(&self, state: &mut State, request: &Value) {
        match request["subtype"].as_str() {
            Some("interrupt") => self.stop(state),
            Some("stop_task") => {
                self.stop_task(state, request["task_id"].as_str().unwrap_or_default());
            }
            _ => {}
        }
    }

    /// Stops the running turn, its command and the helpers.
    pub(super) fn stop(&self, state: &mut State) {
        // Nobody is told why something was refused in a turn that is over.
        state.refused.clear();
        for thread in state.helpers.keys().cloned().collect::<Vec<_>>() {
            self.stop_helper(state, &thread);
        }
        let Some(turn) = state.turn.clone() else {
            state.stop_next = state.turn_active || !state.queue.is_empty();
            return;
        };
        let thread = state.phase.thread().to_owned();
        self.interrupt(state, &thread, &turn);
        self.list_terminals(state, &thread, Ending::Turn(turn));
    }

    /// Ends one thing the agent left running: a helper or a command.
    fn stop_task(&self, state: &mut State, task: &str) {
        if state.helpers.contains_key(task) {
            self.stop_helper(state, task);
        } else if let Some((thread, _)) = state.commands.get(task).cloned() {
            self.list_terminals(state, &thread, Ending::Item(task.to_owned()));
        }
    }

    fn stop_helper(&self, state: &mut State, thread: &str) {
        let Some(turn) = state.helpers.get(thread).cloned() else {
            return;
        };
        self.interrupt(state, thread, &turn);
        let params = json!({ "threadId": thread });
        self.tell(state, "thread/backgroundTerminals/clean", params);
    }

    fn interrupt(&self, state: &mut State, thread: &str, turn: &str) {
        let params = json!({ "threadId": thread, "turnId": turn });
        self.tell(state, "turn/interrupt", params);
    }

    fn list_terminals(&self, state: &mut State, thread: &str, which: Ending) {
        let params = json!({ "threadId": thread });
        let kind = Pending::Terminals(which);
        self.request(state, "thread/backgroundTerminals/list", params, kind);
    }

    /// Ends the listed commands that `which` names. A Codex without the
    /// method lists none, and its command runs to the end.
    pub(super) fn end_terminals(&self, state: &mut State, which: &Ending, listed: &Value) {
        for terminal in listed.as_array().into_iter().flatten() {
            let item = terminal["itemId"].as_str().unwrap_or_default();
            let Some((thread, turn)) = state.commands.get(item) else {
                continue;
            };
            let named = match which {
                Ending::Turn(stopped) => turn == stopped,
                Ending::Item(stopped) => item == stopped,
            };
            if named {
                let params = json!({ "threadId": thread, "processId": terminal["processId"] });
                self.tell(state, "thread/backgroundTerminals/terminate", params);
            }
        }
    }

    /// A helper began a turn of its own.
    pub(in crate::agent) fn helper_started(&self, thread: &str, turn: &str) {
        let mut state = self.lock();
        state.helpers.insert(thread.to_owned(), turn.to_owned());
    }

    pub(in crate::agent) fn helper_done(&self, thread: &str) {
        self.lock().helpers.remove(thread);
    }

    pub(in crate::agent) fn command_started(&self, item: &str, thread: &str, turn: &str) {
        let place = (thread.to_owned(), turn.to_owned());
        self.lock().commands.insert(item.to_owned(), place);
    }

    pub(in crate::agent) fn command_done(&self, item: &str) {
        self.lock().commands.remove(item);
    }
}
