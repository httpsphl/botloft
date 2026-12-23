//! What an agent that asks through its own protocol (Codex, Antigravity) has
//! in common when it does (spec 30): what is refused without the owner, and
//! the owner's answer for the rest.

use std::path::PathBuf;

use botloft_core::protocol::PermissionMode;
use serde_json::Value;

use crate::approvals;
use crate::seat::Seat;
use crate::state::Daemon;

/// Whether `text` names a folder of `fenced` (slashes and case aside). A
/// folder whose name only starts like a fenced one (`Docs` and `Docs2`,
/// `Ana` and `Ana2`) is another folder.
pub(super) fn touches(fenced: &[PathBuf], text: &str) -> bool {
    let flat = |value: &str| value.replace('\\', "/").to_lowercase();
    let text = flat(text);
    fenced
        .iter()
        .map(|folder| flat(&folder.to_string_lossy()))
        .filter(|folder| !folder.is_empty())
        .any(|folder| {
            text.match_indices(&folder).any(|(at, _)| {
                text[at + folder.len()..]
                    .chars()
                    .next()
                    .is_none_or(|next| !(next.is_alphanumeric() || matches!(next, '_' | '-' | '.')))
            })
        })
}

/// The bot's mode as it is now: the owner may have changed it since the
/// process started.
pub(super) fn mode(daemon: &Daemon, bot: &Seat) -> PermissionMode {
    daemon
        .store()
        .bot(bot)
        .ok()
        .flatten()
        .map_or(PermissionMode::Default, |record| record.permission_mode)
}

/// Whether the request goes ahead: a rule of the bot or the owner says so
/// (spec 10.1). Waits for the owner. An error is why not, for the bot.
pub(super) async fn decide(
    daemon: &Daemon,
    bot: &Seat,
    generation: u64,
    tool: &str,
    input: &Value,
    item_id: &str,
) -> Result<(), String> {
    approvals::agent_request(daemon, bot, generation, tool, input, item_id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_that_names_a_fenced_folder_is_caught_whatever_the_slashes_and_case() {
        let fenced = vec![PathBuf::from(r"C:\Users\Ana\Botloft\Other")];
        assert!(touches(
            &fenced,
            "type C:/users/ana/botloft/other/notes.txt"
        ));
        assert!(touches(
            &fenced,
            r"Get-Content 'C:\Users\Ana\Botloft\Other\a'"
        ));
        assert!(!touches(&fenced, r"C:\Users\Ana\Botloft\Mine\a.txt"));
        assert!(!touches(&[], "anything"));
    }

    #[test]
    fn a_folder_that_only_starts_like_a_fenced_one_is_not_caught() {
        let fenced = vec![PathBuf::from(r"C:\Users\Ana\Botloft\Suite")];
        assert!(!touches(&fenced, r"C:\Users\Ana\Botloft\Suite2\Ana\a.txt"));
        assert!(!touches(&fenced, r"C:\Users\Ana\Botloft\Suite.old\a.txt"));
        assert!(touches(&fenced, r"C:\Users\Ana\Botloft\Suite\Ana\a.txt"));
        assert!(touches(&fenced, r"dir C:\Users\Ana\Botloft\Suite"));
        assert!(touches(&fenced, r"type 'C:\Users\Ana\Botloft\Suite'"));
        // A fenced mention still counts after a harmless look-alike.
        assert!(touches(
            &fenced,
            r"copy C:\Users\Ana\Botloft\Suite2\a C:\Users\Ana\Botloft\Suite\b"
        ));
    }
}
