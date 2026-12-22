//! Bringing Claude Code up to date once a day (spec 53.6), with its own
//! `claude update`: a new model only shows in the list of a Claude Code that
//! knows it. The program is swapped under the running processes, which go on
//! with the one they started with (spec 19).

use std::ffi::OsString;
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use tokio::time::Instant;
use tracing::{info, warn};

use super::{change, environment, kept, reread, tell};
use crate::runtime::claude;
use crate::state::Daemon;

const DAY_MS: i64 = 24 * 60 * 60_000;
/// After one that failed, such as without internet.
const RETRY_MS: i64 = 60 * 60_000;
/// Not in the first minutes, when the agents are starting.
const SETTLE: Duration = Duration::from_secs(5 * 60);
/// How long it waits for a moment when nobody works.
const PATIENCE: Duration = Duration::from_secs(24 * 60 * 60);
/// What the owner can set to keep Claude Code from changing by itself.
const OFF: [&str; 2] = ["DISABLE_AUTOUPDATER", "DISABLE_UPDATES"];

/// Since when an update is due, while agents work.
#[derive(Default)]
pub(super) struct Wait {
    started: Option<Instant>,
    since: Option<Instant>,
}

/// Whether to update now: it is time, the owner lets it, and no agent is
/// working, or some have been working for a whole day.
pub(super) fn due(daemon: &Daemon, wait: &mut Wait) -> bool {
    let started = *wait.started.get_or_insert_with(Instant::now);
    if started.elapsed() < SETTLE
        || !daemon.settings.get().update_claude
        || !daemon.supervisor.claude_is_found()
        || !time_has_come(daemon)
    {
        wait.since = None;
        return false;
    }
    let since = *wait.since.get_or_insert_with(Instant::now);
    if *daemon.supervisor.busy_bots().borrow() > 0 && since.elapsed() < PATIENCE {
        return false;
    }
    wait.since = None;
    true
}

fn time_has_come(daemon: &Daemon) -> bool {
    let kept = kept(daemon);
    let every = if kept.update_error.is_some() {
        RETRY_MS
    } else {
        DAY_MS
    };
    kept.updated_at
        // A clock set back makes any age negative: it is time.
        .is_none_or(|at| !(0..every).contains(&(daemon.clock.now_ms() - at)))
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
        std::fs::create_dir_all(&dir)?;
        claude::update(&path, &env, &dir.join("update.log")).map(|()| true)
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
