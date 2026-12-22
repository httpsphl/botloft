//! A bot asking the owner for a hand in its browser (spec 21.10), and for
//! which site when it is to sign in there (spec 35.7).

use botloft_core::ids::{ApprovalId, BotId};
use botloft_core::protocol::BrowserControl;

use super::{Browsers, lock, sites};

/// The request a bot has open in the chat.
pub(super) struct Ask {
    approval: ApprovalId,
    /// The site it is signed out of.
    sign_in: Option<String>,
}

impl Browsers {
    /// The bot asks the owner for help: the app shows `task` until the
    /// guard drops. `sign_in` is the site it needs to be signed in to.
    pub fn asking(&self, bot: &BotId, task: &str, sign_in: Option<&str>) -> Asking<'_> {
        self.set_state(bot, |state| state.ask = Some(task.to_owned()));
        Asking {
            browsers: self,
            bot: bot.clone(),
            sign_in: sign_in.map(str::to_owned),
        }
    }

    /// The bot's open request for help, taken to answer it: the owner gave
    /// the browser back.
    pub fn take_ask(&self, bot: &BotId) -> Option<ApprovalId> {
        lock(&self.slots)
            .get_mut(bot)
            .and_then(|slot| slot.asking.take())
            .map(|ask| ask.approval)
    }

    /// The bot's open request to sign in where the login of `site` serves,
    /// taken to answer it: the bot has that login now.
    pub fn take_sign_in(&self, bot: &BotId, site: &str) -> Option<ApprovalId> {
        let serves = |ask: &mut Ask| {
            ask.sign_in
                .as_deref()
                .is_some_and(|asked| sites::covers(site, asked))
        };
        lock(&self.slots)
            .get_mut(bot)
            .and_then(|slot| slot.asking.take_if(serves))
            .map(|ask| ask.approval)
    }
}

/// A bot waiting for the owner's help in its browser.
pub struct Asking<'a> {
    browsers: &'a Browsers,
    bot: BotId,
    sign_in: Option<String>,
}

impl Asking<'_> {
    /// The request is in the chat as `approval`.
    pub fn opened(&self, approval: &ApprovalId) {
        if let Some(slot) = lock(&self.browsers.slots).get_mut(&self.bot) {
            slot.asking = Some(Ask {
                approval: approval.clone(),
                sign_in: self.sign_in.clone(),
            });
        }
    }
}

impl Drop for Asking<'_> {
    /// Answered or not, the browser goes back to the bot.
    /// A window of its own stays the owner's until they close it.
    fn drop(&mut self) {
        let window = lock(&self.browsers.slots)
            .get_mut(&self.bot)
            .is_some_and(|slot| {
                slot.asking = None;
                if slot.window.is_none() {
                    slot.held.send_replace(None);
                }
                slot.window.is_some()
            });
        self.browsers.set_state(&self.bot, |state| {
            state.ask = None;
            if !window {
                state.control = BrowserControl::Bot;
            }
        });
    }
}
