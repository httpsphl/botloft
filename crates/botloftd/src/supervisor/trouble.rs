//! Telling the owner why an agent does not come up (spec 7.3). A start that
//! fails, and a process that ends right after it started, are tried again
//! after a growing delay; with nothing said the agent only looks like it
//! restarts for ever. The reason goes in its chat once for each run of
//! failures, not once for each try.

use botloft_core::protocol::{ChatBody, NoticeCode, NoticeItem, NoticeLevel};

use crate::chat::items;
use crate::seat::Seat;
use crate::state::Daemon;

/// Processes that end at once before the owner hears of it: the first may
/// be a conversation that could not be resumed, which the next start
/// replaces with a new one (spec 7.3).
const EARLY_EXITS_BEFORE_TELLING: u32 = 2;
/// The reason is a line of the chat, not a page.
const REASON_MAX: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    /// No process came to exist.
    Launch,
    /// The process ended on its own right after it started.
    EarlyExit,
}

/// The starts of one conversation that went wrong in a row.
#[derive(Debug, Default)]
pub(super) struct StartTrouble {
    kind: Option<Kind>,
    count: u32,
    told: bool,
}

impl StartTrouble {
    /// One more failure of `kind`; another kind starts its own count.
    fn one_more(&mut self, kind: Kind) -> u32 {
        if self.kind != Some(kind) {
            *self = Self {
                kind: Some(kind),
                ..Self::default()
            };
        }
        self.count += 1;
        self.count
    }

    /// The start failed before any process existed, for `reason`. Returns
    /// what to tell the owner, the first time in a row.
    pub(super) fn launch_failed(&mut self, reason: &str) -> Option<NoticeItem> {
        self.one_more(Kind::Launch);
        if std::mem::replace(&mut self.told, true) {
            return None;
        }
        Some(notice(format!(
            "Botloft could not start this agent: {}. It keeps trying, less often each time.",
            one_line(reason)
        )))
    }

    /// A process ended. `asked`: Botloft or the owner stopped it; `early`:
    /// it ended on its own right after it started, with `code`. Returns
    /// what to tell the owner once that happens again and again. Any other
    /// end makes the next failure news.
    pub(super) fn after_exit(
        &mut self,
        asked: bool,
        early: bool,
        code: Option<u32>,
    ) -> Option<NoticeItem> {
        if asked || !early {
            self.clear();
            return None;
        }
        if self.one_more(Kind::EarlyExit) < EARLY_EXITS_BEFORE_TELLING
            || std::mem::replace(&mut self.told, true)
        {
            return None;
        }
        let code = code
            .map(|code| format!(" (exit code {code})"))
            .unwrap_or_default();
        Some(notice(format!(
            "This agent stops right after it starts{code}. Botloft keeps trying, less often \
             each time."
        )))
    }

    /// The owner asked for a new start: what goes wrong next is news.
    pub(super) fn clear(&mut self) {
        *self = Self::default();
    }
}

fn notice(text: String) -> NoticeItem {
    NoticeItem {
        level: NoticeLevel::Error,
        code: Some(NoticeCode::StartFailed),
        text,
    }
}

/// An error's words as part of a sentence: one line, no final dot, not long.
fn one_line(reason: &str) -> String {
    let line = reason.split_whitespace().collect::<Vec<_>>().join(" ");
    let line = line.trim_end_matches('.');
    match line.char_indices().nth(REASON_MAX) {
        Some((end, _)) => format!("{}...", &line[..end]),
        None => line.to_owned(),
    }
}

/// Says it in the conversation's chat. Never under the supervisor lock:
/// the chat takes the store's (see the lock order in `supervisor`).
pub(super) fn tell(daemon: &Daemon, seat: &Seat, notice: NoticeItem) {
    items::add_to(daemon, seat, ChatBody::Notice(notice));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(notice: Option<NoticeItem>) -> Option<String> {
        notice.map(|notice| {
            assert_eq!(notice.level, NoticeLevel::Error);
            assert_eq!(notice.code, Some(NoticeCode::StartFailed));
            notice.text
        })
    }

    #[test]
    fn a_start_that_fails_is_told_once_in_a_row() {
        let mut trouble = StartTrouble::default();
        assert_eq!(
            text(trouble.launch_failed("agy was not found;\n install Antigravity.")).as_deref(),
            Some(
                "Botloft could not start this agent: agy was not found; install Antigravity. \
                 It keeps trying, less often each time."
            )
        );
        assert_eq!(trouble.launch_failed("agy was not found"), None);
        assert_eq!(trouble.launch_failed("something else"), None);

        // Asked to start again, the owner hears of the next one.
        trouble.clear();
        assert!(trouble.launch_failed("agy was not found").is_some());
    }

    #[test]
    fn a_process_that_ends_at_once_is_told_the_second_time() {
        let mut trouble = StartTrouble::default();
        assert_eq!(trouble.after_exit(false, true, Some(1)), None);
        assert_eq!(
            text(trouble.after_exit(false, true, Some(1))).as_deref(),
            Some(
                "This agent stops right after it starts (exit code 1). Botloft keeps trying, \
                 less often each time."
            )
        );
        assert_eq!(trouble.after_exit(false, true, Some(1)), None);

        // One that lasted, or that was stopped, ends the row.
        assert_eq!(trouble.after_exit(false, false, Some(1)), None);
        assert_eq!(trouble.after_exit(false, true, None), None);
        assert_eq!(trouble.after_exit(true, true, None), None);
        assert_eq!(trouble.after_exit(false, true, None), None);
        assert_eq!(
            text(trouble.after_exit(false, true, None)).as_deref(),
            Some(
                "This agent stops right after it starts. Botloft keeps trying, less often each \
                 time."
            )
        );
    }

    #[test]
    fn each_kind_of_failure_has_its_own_row() {
        let mut trouble = StartTrouble::default();
        assert!(trouble.launch_failed("no program").is_some());
        // The program is there now, and ends at once.
        assert_eq!(trouble.after_exit(false, true, Some(2)), None);
        assert!(trouble.after_exit(false, true, Some(2)).is_some());
        assert!(trouble.launch_failed("no program").is_some());
    }

    #[test]
    fn a_long_reason_is_cut() {
        let cut = one_line(&"x".repeat(2 * REASON_MAX));
        assert_eq!(cut.chars().count(), REASON_MAX + 3);
        assert!(cut.ends_with("..."));
    }
}
