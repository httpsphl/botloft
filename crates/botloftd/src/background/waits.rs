//! When a background command that only waits is due to end, so the app can
//! count down while the bot sleeps on it. Claude Code's task list says
//! neither the command nor its tool call; `task_started` names the task and
//! the call, so the wait is remembered from the call until then.

use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, MutexGuard};

use botloft_core::ids::ConversationId;

/// The most waits remembered per conversation, in each of the two lists.
const MAX_KEPT: usize = 32;

#[derive(Default)]
pub(super) struct Waits {
    conversations: Mutex<HashMap<ConversationId, Memory>>,
}

#[derive(Default)]
struct Memory {
    /// Tool calls that only wait, by tool call id, with how long, oldest first.
    calls: VecDeque<(String, u64)>,
    /// When each started task not listed yet is due, by task id.
    due: VecDeque<(String, i64)>,
}

fn remember<T>(list: &mut VecDeque<(String, T)>, id: &str, value: T) {
    list.retain(|(known, _)| known != id);
    if list.len() >= MAX_KEPT {
        list.pop_front();
    }
    list.push_back((id.to_owned(), value));
}

impl Waits {
    fn lock(&self) -> MutexGuard<'_, HashMap<ConversationId, Memory>> {
        self.conversations
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// A tool call that waits `ms` and nothing else.
    pub(super) fn called(&self, conversation: &ConversationId, call: &str, ms: u64) {
        let mut conversations = self.lock();
        let memory = conversations.entry(conversation.clone()).or_default();
        remember(&mut memory.calls, call, ms);
    }

    /// How long tool call `call` waits, if it only waits. Asked once: the
    /// call has its task from here on.
    pub(super) fn take_call(&self, conversation: &ConversationId, call: &str) -> Option<u64> {
        let mut conversations = self.lock();
        let memory = conversations.get_mut(conversation)?;
        let at = memory.calls.iter().position(|(known, _)| known == call)?;
        memory.calls.remove(at).map(|(_, ms)| ms)
    }

    /// A task that waits began before the list has it: kept for that list.
    pub(super) fn keep_due(&self, conversation: &ConversationId, task: &str, until: i64) {
        let mut conversations = self.lock();
        let memory = conversations.entry(conversation.clone()).or_default();
        remember(&mut memory.due, task, until);
    }

    /// When a task the list now has is due, if it began before the list had
    /// it. From here the list keeps it.
    pub(super) fn take_due(&self, conversation: &ConversationId, task: &str) -> Option<i64> {
        let mut conversations = self.lock();
        let memory = conversations.get_mut(conversation)?;
        let at = memory.due.iter().position(|(known, _)| known == task)?;
        memory.due.remove(at).map(|(_, until)| until)
    }

    /// The process is gone, and the tasks it would have started.
    pub(super) fn forget(&self, conversation: &ConversationId) {
        self.lock().remove(conversation);
    }
}
