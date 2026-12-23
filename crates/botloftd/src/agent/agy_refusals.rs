//! What happens in a turn of `agy acp` after a no (spec 30.3).

use serde_json::{Value, json};

use super::super::agy_turn::{plus, tokens};
use super::{Pending, Shared, State};

/// How many refusals a turn goes on after: a bot that insists on a fenced
/// folder does not do so forever.
const TOLD_MAX: u8 = 5;

impl Shared {
    /// The bot wrote something: it knows of the last no and goes on.
    pub(in crate::agent) fn spoke(&self) {
        if let Some(running) = &mut self.lock().running {
            running.refused = None;
        }
    }

    /// Answers a permission request with a no, `answer`, and keeps `why` for
    /// the bot: `agy` does not tell it.
    pub(in crate::agent) fn deny(&self, id: &Value, answer: Value, tool: &str, why: &str) {
        if let Some(running) = &mut self.lock().running {
            running.refused = Some(format!(
                "Your use of {tool} was not allowed. {why} Do not try it another way. Go on with \
                 the rest of the work without it, or say what you could not do."
            ));
        }
        self.respond(id, answer);
    }

    /// `agy` ends the turn at a no, without a word from the bot. The same
    /// turn goes on with why, as it does on the other engines. Whether it did.
    pub(super) fn tell_refused(&self, state: &mut State, result: &Value) -> bool {
        let session = json!(state.session);
        let Some(running) = &mut state.running else {
            return false;
        };
        let Some(why) = running.refused.take() else {
            return false;
        };
        if running.stopped || running.told == TOLD_MAX || result["stopReason"] != "end_turn" {
            return false;
        }
        running.told += 1;
        running.before = plus(running.before.take(), tokens(&result["usage"]));
        let prompt = json!([{ "type": "text", "text": why }]);
        let params = json!({ "sessionId": session, "prompt": prompt });
        self.request(state, "session/prompt", params, Pending::Prompt);
        true
    }
}
