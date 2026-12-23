//! Why something was refused (spec 30.3.2). Codex tells its model only that
//! the owner said no; the reason goes as a message in the same turn, after
//! the refused item ends: sent with the answer, it would arrive before it.

use botloft_core::chat::{clip, tool_summary};
use serde_json::{Value, json};

use super::{Shared, State};
use crate::approvals;

/// The `clientUserMessageId` of those messages, which comes back in their
/// item: they are not one of the bot's messages.
pub(in crate::agent) const NOTE_ID: &str = "botloft-note";

/// The most of a refused command or path said back, in bytes.
const ABOUT_MAX: usize = 200;

/// A no whose reason the agent has not read yet.
pub(super) struct Refused {
    /// What was refused, and the reason, in words for the agent.
    why: String,
}

impl Shared {
    /// Answers a request with a no, `answer`, about `item`, and keeps `why`
    /// when it says more than that the owner refused.
    pub(in crate::agent) fn deny(
        &self,
        id: &Value,
        answer: Value,
        item: &str,
        (tool, input): (&str, &Value),
        why: &str,
    ) {
        if why != approvals::DENIED {
            let about = clip(&tool_summary(tool, input), ABOUT_MAX);
            let mut text = format!("`{about}` was not allowed. {why}");
            // An owner who says why may well say what to do instead.
            if !why.starts_with(approvals::DENIED_BECAUSE) {
                text.push_str(" Do not try it another way.");
            }
            let refused = Refused { why: text };
            self.lock().refused.insert(item.to_owned(), refused);
        }
        self.respond(id, answer);
    }

    /// `item` ended in `thread`: if it was refused, the turn that runs there
    /// goes on with why.
    pub(in crate::agent) fn tell_refused(&self, item: &str, thread: &str) {
        let mut guard = self.lock();
        let state: &mut State = &mut guard;
        let Some(refused) = state.refused.remove(item) else {
            return;
        };
        let turn = if thread == state.phase.thread() {
            state.turn.clone()
        } else {
            state.helpers.get(thread).cloned()
        };
        let Some(turn) = turn else {
            return;
        };
        let params = json!({
            "threadId": thread,
            "expectedTurnId": turn,
            "clientUserMessageId": NOTE_ID,
            "input": [{ "type": "text", "text": refused.why }],
        });
        self.tell(state, "turn/steer", params);
    }
}
