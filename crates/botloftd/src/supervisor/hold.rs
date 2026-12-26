//! A bot held still while its folder moves (spec 46.8): its processes stop
//! as when it is paused, and it starts again in new conversations, since
//! Claude Code keeps a conversation by its folder.

use botloft_core::ids::BotId;
use botloft_core::protocol::BotState;

use super::{Inner, Supervisor};

impl Supervisor {
    /// Stops every process of the bot, and starts none, until `unhold`.
    pub fn hold(&self, bot: &BotId) {
        self.lock().held.insert(bot.clone());
        self.wake();
    }

    /// Whether a process of the bot runs or is being made.
    pub fn runs(&self, bot: &BotId) -> bool {
        self.lock()
            .slots
            .values()
            .any(|slot| slot.bot == *bot && (slot.running.is_some() || slot.launching))
    }

    /// Whether a conversation of the bot is in a turn or waits for the
    /// owner: stopping it now would cut that work.
    pub fn working(&self, bot: &BotId) -> bool {
        self.lock().slots.values().any(|slot| {
            slot.bot == *bot && matches!(slot.state, BotState::Busy | BotState::NeedsApproval)
        })
    }

    /// The stopped bot starts on another engine (spec 30.5): what kept it
    /// from running on the old one (a sign-in, starts that failed) says
    /// nothing of the new one.
    pub fn forget_trouble(&self, bot: &BotId) {
        let mut inner = self.lock();
        for slot in inner.slots.values_mut().filter(|slot| slot.bot == *bot) {
            slot.backoff.reset();
            slot.trouble.clear();
            slot.restart_at = None;
            slot.limited_until = None;
            if slot.state == BotState::AuthError {
                self.set_state(bot, slot, BotState::Offline);
            }
        }
    }

    /// Lets the bot run again; with `fresh`, each of its conversations
    /// starts anew instead of resuming.
    pub fn unhold(&self, bot: &BotId, fresh: bool) {
        let mut inner = self.lock();
        inner.held.remove(bot);
        if fresh {
            let Inner {
                slots, sessions, ..
            } = &mut *inner;
            for (conversation, slot) in slots.iter_mut().filter(|(_, slot)| slot.bot == *bot) {
                slot.fresh_next = true;
                sessions.remove(conversation);
            }
        }
        drop(inner);
        self.wake();
    }
}
