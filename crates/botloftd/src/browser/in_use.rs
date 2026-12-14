//! Holding a profile for clearing its temporary files (the "Disk space"
//! page): a profile a browser may be running on is left alone, and one
//! being cleared keeps every browser of it from starting meanwhile.

use std::path::Path;
use std::sync::Arc;

use botloft_core::ids::BotId;
use tokio::sync::{MutexGuard, OwnedMutexGuard};

use super::{Browsers, Slot, Slots, lock, pdf};

/// A profile kept free of browsers until it is dropped.
pub struct ProfileHold<'a> {
    _kind: Kind<'a>,
}

enum Kind<'a> {
    /// No browser of Botloft's opens this profile by itself.
    Nobody,
    /// The printing waits.
    Printing {
        _one: MutexGuard<'a, ()>,
    },
    Agent {
        _hold: AgentHold,
    },
}

/// An agent's tool calls wait on its calls lock, and its window is refused
/// while `clearing` is set.
struct AgentHold {
    slots: Slots,
    bot: BotId,
    /// The hold made the slot: the profile had no browser in this run, and
    /// may be one an agent that no longer exists left behind.
    made: bool,
    _calls: OwnedMutexGuard<()>,
}

impl Drop for AgentHold {
    fn drop(&mut self) {
        let mut slots = lock(&self.slots);
        let Some(slot) = slots.get_mut(&self.bot) else {
            return;
        };
        slot.clearing = false;
        // A slot the hold made goes again when nothing came to use it
        // meanwhile, so cleaning leaves no slot behind for every profile.
        if self.made && untouched(slot) {
            slots.remove(&self.bot);
        }
    }
}

/// Nothing uses the slot or waits on it but the hold being dropped, which
/// still has its calls lock: no tool call waiting, no browser, no window,
/// nobody watching, holding or asking. The slot's other fields change only
/// inside a tool call, a watch or a hold, which are all counted here: a
/// new field written outside them needs its own line below.
fn untouched(slot: &Slot) -> bool {
    Arc::strong_count(&slot.calls) == 2
        && slot.session.is_none()
        && slot.window.is_none()
        && slot.held.borrow().is_none()
        && slot.held.receiver_count() == 0
        && slot.frames.receiver_count() == 0
        && slot.watchers == 0
        && slot.asking.is_none()
        && slot.closing == 0
}

impl Browsers {
    /// The folder that holds every profile.
    pub fn profiles_root(&self) -> &Path {
        &self.profiles
    }

    /// Holds the profile folder named `profile` while its temporary files
    /// are cleared, or `None` when a browser may be running on it: an
    /// agent's in a tool call (starting, working, or closing after a copy
    /// of cookies), one still in its slot, one being ended, one in a window
    /// of its own or in the owner's hands, or the one printing a document.
    /// It never waits. The logins profile is the [`crate::logins::Logins`]'.
    pub fn hold_profile(&self, profile: &str) -> Option<ProfileHold<'_>> {
        if profile == pdf::PROFILE {
            let one = self.printing.try_lock().ok()?;
            return Some(ProfileHold {
                _kind: Kind::Printing { _one: one },
            });
        }
        let Ok(bot) = profile.parse::<BotId>() else {
            return Some(ProfileHold {
                _kind: Kind::Nobody,
            });
        };
        let (calls, made) = {
            let mut slots = lock(&self.slots);
            let made = !slots.contains_key(&bot);
            let slot = self.slot(&mut slots, &bot);
            let busy = slot.session.is_some()
                || slot.window.is_some()
                || slot.held.borrow().is_some()
                || slot.closing > 0
                || slot.clearing;
            if busy {
                return None;
            }
            let calls = Arc::clone(&slot.calls).try_lock_owned().ok()?;
            slot.clearing = true;
            (calls, made)
        };
        Some(ProfileHold {
            _kind: Kind::Agent {
                _hold: AgentHold {
                    slots: Arc::clone(&self.slots),
                    bot,
                    made,
                    _calls: calls,
                },
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::sync::broadcast;

    use super::*;
    use crate::browser::{BrowserSettings, WindowError};
    use crate::clock::SystemClock;

    /// The program is this test binary: nothing here may start a browser.
    fn browsers(home: &Path) -> Browsers {
        let program = std::env::current_exe().expect("test binary");
        let settings = BrowserSettings {
            path: program.display().to_string(),
            ..BrowserSettings::default()
        };
        let (events, _) = broadcast::channel(16);
        Browsers::new(settings, home, events, Arc::new(SystemClock))
    }

    fn with_slot(browsers: &Browsers, bot: &BotId, change: impl FnOnce(&mut super::super::Slot)) {
        let mut slots = lock(&browsers.slots);
        change(browsers.slot(&mut slots, bot));
    }

    #[tokio::test]
    async fn a_profile_being_cleared_keeps_its_browser_from_starting() {
        let home = tempfile::tempdir().expect("tempdir");
        let browsers = browsers(home.path());
        let bot = BotId::generate();

        let hold = browsers.hold_profile(bot.as_str()).expect("free");
        assert!(browsers.hold_profile(bot.as_str()).is_none(), "held once");
        let waited = tokio::time::timeout(Duration::from_millis(100), browsers.begin(&bot)).await;
        assert!(waited.is_err(), "a tool call waits for the clearing");
        assert!(matches!(
            browsers.open_window(&bot),
            Err(WindowError::Clearing)
        ));

        drop(hold);
        let call = browsers.begin(&bot).await;
        // A tool call holds the profile: its browser may be starting.
        assert!(browsers.hold_profile(bot.as_str()).is_none());
        drop(call);
        assert!(browsers.hold_profile(bot.as_str()).is_some());
    }

    #[tokio::test]
    async fn a_browser_held_closing_or_printing_is_in_use() {
        let home = tempfile::tempdir().expect("tempdir");
        let browsers = browsers(home.path());
        let bot = BotId::generate();

        with_slot(&browsers, &bot, |slot| slot.closing = 1);
        assert!(browsers.hold_profile(bot.as_str()).is_none(), "closing");
        with_slot(&browsers, &bot, |slot| {
            slot.closing = 0;
            slot.held.send_replace(Some(7));
        });
        assert!(browsers.hold_profile(bot.as_str()).is_none(), "held");
        with_slot(&browsers, &bot, |slot| {
            slot.held.send_replace(None);
        });
        assert!(browsers.hold_profile(bot.as_str()).is_some(), "free");

        let printing = browsers.printing.lock().await;
        assert!(browsers.hold_profile(pdf::PROFILE).is_none());
        drop(printing);
        assert!(browsers.hold_profile(pdf::PROFILE).is_some());
        // A folder no browser of Botloft's opens is free.
        assert!(browsers.hold_profile("not-an-agent").is_some());
    }

    #[tokio::test]
    async fn clearing_a_profile_without_a_browser_leaves_no_slot() {
        let home = tempfile::tempdir().expect("tempdir");
        let browsers = browsers(home.path());
        // The profile of an agent that no longer exists.
        let gone = BotId::generate();
        drop(browsers.hold_profile(gone.as_str()).expect("free"));
        assert!(lock(&browsers.slots).is_empty(), "no slot left behind");

        // An agent whose browser was used in this run keeps its slot.
        let used = BotId::generate();
        with_slot(&browsers, &used, |slot| slot.last_url = Some("x".into()));
        drop(browsers.hold_profile(used.as_str()).expect("free"));
        assert!(lock(&browsers.slots).contains_key(&used));

        // A tool call that came while the profile was cleared keeps it too.
        let waiting = BotId::generate();
        let hold = browsers.hold_profile(waiting.as_str()).expect("free");
        let call = browsers.begin(&waiting);
        tokio::pin!(call);
        assert!(
            tokio::time::timeout(Duration::from_millis(50), &mut call)
                .await
                .is_err(),
            "waits for the clearing"
        );
        drop(hold);
        assert!(lock(&browsers.slots).contains_key(&waiting));
        drop(call.await);
    }
}
