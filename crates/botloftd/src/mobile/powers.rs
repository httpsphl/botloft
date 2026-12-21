//! What a phone with its PIN on may do more (spec 28.5): allow for good,
//! allow what is answered at the computer, and allow for the agent's turn
//! only. The owner can turn this off at the computer; a phone that did not
//! say it knows the powers, or whose PIN is off, has none of it.

use botloft_core::protocol::ApprovalCard;
use botloft_store::StoreError;
use tracing::warn;

use super::{Mobile, hello};
use crate::state::Daemon;

/// The cap of a page that knows the powers: `withPin`, `always` and `once`
/// on the card and on `approval.answer`, and `powers` on the `hello`.
pub(crate) const POWERS: &str = "powers";

/// Whether the owner left the phones' powers on (they are, unless turned off).
pub(super) fn switch_on(daemon: &Daemon) -> bool {
    match daemon.store().phone_powers() {
        Ok(on) => on,
        Err(err) => {
            warn!("could not read whether the phones' powers are on: {err}");
            false
        }
    }
}

/// Whether a phone may allow `card` so: never what it was not shown whole;
/// what is answered at the computer, and for good, only with its powers;
/// for the turn only, only what can be.
pub(super) fn may_allow(card: &ApprovalCard, powers: bool, always: bool, once: bool) -> bool {
    !card.cut
        && (!card.at_computer || (card.with_pin && powers))
        && (!always || (powers && card.always.is_some()))
        && (!once || card.once)
}

impl Mobile {
    /// Whether `phone`'s powers are on: its page knows them, it said its PIN
    /// is on, and the owner left them on.
    pub(super) fn powers_on(&self, daemon: &Daemon, phone: &str) -> bool {
        let pin = hello::pin_on(&self.lock(), phone);
        pin && self.can(phone, POWERS) && switch_on(daemon)
    }

    /// `mobile.set_powers`: the owner turned them on or off. Each connected
    /// phone that knows them hears it at once, in a new `hello`.
    pub fn set_powers(&self, daemon: &Daemon, on: bool) -> Result<(), StoreError> {
        daemon.store().set_phone_powers(on)?;
        for phone in self.online_phones(daemon) {
            if self.can(&phone.id, POWERS) {
                self.say_hello(daemon, &phone.id);
            }
        }
        self.changed(daemon);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use botloft_core::ids::{ApprovalId, BotId};
    use botloft_core::protocol::{AllowKind, AllowScope, CardBot};

    use super::*;

    fn card(at_computer: bool, with_pin: bool) -> ApprovalCard {
        ApprovalCard {
            approval_id: ApprovalId::generate(),
            bot: CardBot {
                id: BotId::generate(),
                name: "Lead".into(),
                color: "#000000".into(),
            },
            crew: "Ops".into(),
            created_at: 0,
            tool_name: "Bash".into(),
            summary: String::new(),
            explanation: None,
            text: "git status".into(),
            cut: false,
            at_computer,
            with_pin,
            always: Some(AllowScope {
                tool_name: "Bash".into(),
                kind: AllowKind::Command,
                value: "git status".into(),
            }),
            once: false,
            origin: None,
        }
    }

    #[test]
    fn a_phone_allows_for_good_and_at_the_computer_only_with_its_powers() {
        let plain = card(false, false);
        assert!(may_allow(&plain, false, false, false));
        assert!(
            !may_allow(&plain, false, true, false),
            "for good needs the powers"
        );
        assert!(may_allow(&plain, true, true, false));
        assert!(
            !may_allow(&plain, true, false, true),
            "this one has no turn-only allow"
        );

        let computer = card(true, true);
        assert!(!may_allow(&computer, false, false, false));
        assert!(may_allow(&computer, true, false, false));
        let once = ApprovalCard {
            once: true,
            ..computer.clone()
        };
        assert!(may_allow(&once, true, false, true));

        // Never: what stays at the computer, and what was cut.
        assert!(!may_allow(&card(true, false), true, false, false));
        let cut = ApprovalCard { cut: true, ..plain };
        assert!(!may_allow(&cut, true, false, false));
        let forever = ApprovalCard {
            always: None,
            ..computer
        };
        assert!(!may_allow(&forever, true, true, false));
    }
}
