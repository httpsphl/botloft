//! The handshake (spec 28.3): each connected phone says what its page can
//! use and whether its PIN is on, and hears this computer's version and what
//! it can do. What a phone said lives in memory only, and goes when the
//! phone does: a phone that comes back says it again.

use botloft_core::protocol::{PhoneItem, ToPhone};

use super::{Mobile, State, items};
use crate::state::Daemon;

/// The files of a conversation: `file.get`, and the items that carry them
/// (28.14).
pub(crate) const FILES: &str = "files";

/// What this computer can do for a phone beyond the first version (28.3).
/// Each slice that sends the phone something new adds its name here.
pub(crate) const CAPS: &[&str] = &[FILES];

/// What one phone said in its `hello`.
#[derive(Debug, Clone, Default)]
pub(super) struct Hello {
    /// Of what the phone named, what this computer knows.
    caps: Vec<&'static str>,
    pin: bool,
}

impl Mobile {
    /// A phone said hello: keep what it said and answer with what this
    /// computer is.
    pub(super) fn hello(&self, daemon: &Daemon, phone: &str, caps: &[String], pin: bool) {
        let known: Vec<&'static str> = CAPS
            .iter()
            .copied()
            .filter(|cap| caps.iter().any(|said| said == cap))
            .collect();
        let pin_changed = {
            let mut state = self.lock();
            let before = state.hellos.get(phone).map(|hello| hello.pin);
            state
                .hellos
                .insert(phone.to_owned(), Hello { caps: known, pin });
            before != Some(pin)
        };
        self.send_to(
            daemon,
            phone,
            &ToPhone::Hello {
                version: env!("CARGO_PKG_VERSION").to_owned(),
                caps: CAPS.iter().map(|cap| (*cap).to_owned()).collect(),
            },
        );
        if pin_changed {
            self.changed(daemon);
        }
    }

    /// A phone was taken off: it is no longer on, and what it said goes.
    pub(super) fn phone_gone(&self, phone: &str) {
        let mut state = self.lock();
        state.online.remove(phone);
        state.hellos.remove(phone);
    }

    /// Whether `phone` said its page understands `cap`. A phone that said
    /// nothing (an old page) understands none, and is never sent anything
    /// of a kind it did not ask for.
    pub(crate) fn can(&self, phone: &str, cap: &str) -> bool {
        self.lock()
            .hellos
            .get(phone)
            .is_some_and(|hello| hello.caps.contains(&cap))
    }

    /// `item` as `phone` can show it.
    pub(super) fn understood(&self, phone: &str, item: PhoneItem) -> PhoneItem {
        if self.can(phone, FILES) {
            item
        } else {
            items::without_files(item)
        }
    }
}

/// Whether `phone` said its PIN is on.
pub(super) fn pin_on(state: &State, phone: &str) -> bool {
    state.hellos.get(phone).is_some_and(|hello| hello.pin)
}
