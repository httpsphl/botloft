//! Where a note came in (spec 8.14): the version of the memory's history
//! that first had its line as it is now, who made that version and, for
//! the bot's own, the message it had taken up last by then.

use std::collections::HashSet;

use botloft_core::ids::BotId;
use botloft_core::protocol::{NoteCame, TextVersion, VersionAuthor, VersionKind};
use botloft_store::Store;
use tracing::warn;

use crate::approvals::origin;

/// As many versions as the history keeps (spec 8.10).
const KEPT: usize = 100;

/// Where each of `lines` came in, in their order.
pub(super) fn came(store: &Store, bot: &BotId, lines: &[&str]) -> Vec<Option<NoteCame>> {
    let versions = match store.versions(bot, VersionKind::Memory, KEPT) {
        Ok(versions) => versions,
        Err(err) => {
            warn!(bot = %bot, "could not read the memory's history: {err}");
            return vec![None; lines.len()];
        }
    };
    let had: Vec<HashSet<&str>> = versions
        .iter()
        .map(|version| version.text.lines().collect())
        .collect();
    lines
        .iter()
        .map(|line| {
            let index = came_in(&had, line)?;
            Some(of_version(store, bot, &versions[index]))
        })
        .collect()
}

/// The newest version, of `had` newest first, that has `line` right after
/// one that does not. `None` when the oldest kept one had it already.
fn came_in(had: &[HashSet<&str>], line: &str) -> Option<usize> {
    had.windows(2)
        .position(|pair| pair[0].contains(line) && !pair[1].contains(line))
}

fn of_version(store: &Store, bot: &BotId, version: &TextVersion) -> NoteCame {
    let origin = (version.author == VersionAuthor::Agent)
        .then(|| {
            let id = store
                .last_read_message_before(bot, version.created_at)
                .ok()
                .flatten()?;
            store.message(&id).ok().flatten()
        })
        .flatten()
        .map(|message| origin::of_message(store, &message));
    NoteCame {
        author: version.author,
        at: version.created_at,
        origin,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_came_in_with_the_newest_version_that_first_had_it() {
        let versions = ["a\nb\nc", "a\nb", "b", "a\nb"];
        let had: Vec<HashSet<&str>> = versions.iter().map(|v| v.lines().collect()).collect();
        assert_eq!(came_in(&had, "c"), Some(0));
        assert_eq!(came_in(&had, "a"), Some(1), "taken out and put back");
        assert_eq!(came_in(&had, "b"), None, "the oldest kept one had it");
        assert_eq!(came_in(&had, "d"), None, "never there");
        assert_eq!(came_in(&had[..1], "c"), None);
    }
}
