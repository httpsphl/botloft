//! Bringing Claude Code up to date once a day (spec 53.6), with its own
//! `claude update`: a new model only shows in the list of a Claude Code that
//! knows it. The program is swapped under the running processes, which go on
//! with the one they started with (spec 19).

use std::ffi::OsString;
use std::io;
use std::path::Path;
use std::sync::Arc;

use tracing::{info, warn};

use super::{change, environment, kept, reread, tell};
use crate::self_update::{self, Wait};
use crate::state::Daemon;

/// What the owner can set to keep Claude Code from changing by itself.
const OFF: [&str; 2] = ["DISABLE_AUTOUPDATER", "DISABLE_UPDATES"];

/// Whether to update now: it is time, the owner lets it, and nobody is
/// working.
pub(super) fn due(daemon: &Daemon, wait: &mut Wait) -> bool {
    wait.over(daemon, || {
        let last = kept(daemon);
        daemon.settings.get().update_claude
            && daemon.supervisor.claude_is_found()
            && self_update::is_due(
                last.updated_at,
                last.update_error.is_some(),
                daemon.clock.now_ms(),
            )
    })
}

/// Whether the computer or the owner keeps programs from updating Claude
/// Code: in a container it comes with the image (spec 42.11).
fn off(env: &[(OsString, OsString)]) -> bool {
    let on = |value: &str| !matches!(value.trim(), "" | "0" | "false");
    std::env::var_os("BOTLOFT_IN_CONTAINER").is_some()
        || env.iter().any(|(name, value)| {
            OFF.iter().any(|off| name.eq_ignore_ascii_case(off)) && on(&value.to_string_lossy())
        })
}

pub(super) async fn run(daemon: &Arc<Daemon>, program: &Path) {
    let before = daemon.supervisor.claude_version();
    let (path, dir) = (program.to_owned(), daemon.paths.home.join("models"));
    let updated = tokio::task::spawn_blocking(move || {
        let env = environment()?;
        if off(&env) {
            return Ok(false);
        }
        self_update::run(&path, &env, &dir.join("update.log")).map(|()| true)
    })
    .await
    .unwrap_or_else(|err| Err(io::Error::other(err)));
    let error = match updated {
        Ok(false) => None,
        Ok(true) => {
            reread(daemon).await;
            let now = daemon.supervisor.claude_version();
            if now != before {
                info!(from = ?before, to = ?now, "Claude Code was updated");
            }
            None
        }
        Err(err) => {
            warn!("Claude Code could not be updated: {err}");
            Some(err.to_string())
        }
    };
    let at = daemon.clock.now_ms();
    let told = kept(daemon).update_error != error;
    change(daemon, |kept| {
        kept.updated_at = Some(at);
        kept.update_error = error;
    });
    if told {
        tell(daemon);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_owners_variables_turn_it_off() {
        let env = |name: &str, value: &str| vec![(OsString::from(name), OsString::from(value))];
        assert!(!off(&[]));
        assert!(off(&env("DISABLE_AUTOUPDATER", "1")));
        assert!(off(&env("Disable_Updates", "true")));
        assert!(!off(&env("DISABLE_AUTOUPDATER", "0")));
        assert!(!off(&env("DISABLE_AUTOUPDATER", "")));
        assert!(!off(&env("OTHER", "1")));
    }
}
