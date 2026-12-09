//! The handshake (spec 28.3): each connected phone says what its page can
//! use and whether its PIN is on, and hears this computer's version and what
//! it can do. What a phone said lives in memory only, and goes when the
//! phone does: a phone that comes back says it again.

use botloft_core::protocol::{PhoneItem, ToPhone};

use super::items::{self, Understands};
use super::powers::POWERS;
use super::{Mobile, State};
use crate::state::Daemon;

/// The files of a conversation: `file.get`, and the items that carry them
/// (28.14).
pub(crate) const FILES: &str = "files";
/// A tool call's input and output on request: `tool.detail` (28.12).
pub(crate) const TOOLS: &str = "tools";
/// The agent's list of steps: the `turn` item and `todos` (45.2).
pub(crate) const TODOS: &str = "todos";
/// Stopping the agent: `stop` (9.2).
pub(crate) const STOP: &str = "stop";
/// Reactions and replies (8.9, 9.3): `react`, `reaction`, the reply's
/// `reaction`, the owner's `replyTo` and `send.replyTo`.
pub(crate) const REACTIONS: &str = "reactions";
/// Conversations by subject (40): `conversations`, `conversation` and
/// `conversation.*`, and `conversationId` on what names a conversation.
pub(crate) const CONVERSATIONS: &str = "conversations";
/// An agent's settings from the phone (28.16): `agent` and `agent.set`,
/// and `paused` on its line.
pub(crate) const CONTROL: &str = "control";
/// The owner's routines (28.17): `routines`, `routine`, `routine.gone`,
/// `routine.detail` and `routine.set`.
pub(crate) const ROUTINES: &str = "routines";
/// The plans' usage on the Home (28.15): `usage` in the answer to `home`.
pub(crate) const USAGE: &str = "usage";
/// Searching the chats (28.18): `search`, `found` and `until` on `history`.
pub(crate) const SEARCH: &str = "search";
/// Making an agent and a routine with the PIN's powers (28.19):
/// `agent.create`, `routine.create` and `botId` on `chat.acted`.
pub(crate) const CREATE: &str = "create";

/// What this computer can do for a phone beyond the first version (28.3).
/// Each slice that sends the phone something new adds its name here.
pub(crate) const CAPS: &[&str] = &[
    FILES,
    TOOLS,
    TODOS,
    STOP,
    REACTIONS,
    CONVERSATIONS,
    CONTROL,
    ROUTINES,
    USAGE,
    SEARCH,
    POWERS,
    CREATE,
];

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
        self.say_hello(daemon, phone);
        if pin_changed {
            self.changed(daemon);
        }
    }

    /// Tells `phone` what this computer is, and whether its powers are on.
    pub(super) fn say_hello(&self, daemon: &Daemon, phone: &str) {
        let hello = ToPhone::Hello {
            version: env!("CARGO_PKG_VERSION").to_owned(),
            caps: CAPS.iter().map(|cap| (*cap).to_owned()).collect(),
            powers: self.powers_on(daemon, phone),
        };
        self.send_to(daemon, phone, &hello);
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

    /// What `phone`'s page understands of the conversations' items.
    pub(super) fn understands(&self, phone: &str) -> Understands {
        Understands {
            files: self.can(phone, FILES),
            todos: self.can(phone, TODOS),
        }
    }

    /// `item` as `phone` can show it; `None` for an item it cannot show.
    pub(super) fn understood(&self, phone: &str, item: PhoneItem) -> Option<PhoneItem> {
        items::for_phone(item, self.understands(phone))
    }
}

/// Whether `phone` said its PIN is on.
pub(super) fn pin_on(state: &State, phone: &str) -> bool {
    state.hellos.get(phone).is_some_and(|hello| hello.pin)
}
