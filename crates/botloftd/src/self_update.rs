//! Bringing an engine up to date once a day with its own `update` command
//! (spec 53.6, 53.8): a new model only shows in the list of a program that
//! knows it. The program is swapped under the running processes, which go
//! on with the one they started with (spec 19).

use std::ffi::OsString;
use std::io;
use std::path::Path;
use std::time::Duration;

use tokio::time::Instant;

use crate::kept::is_old;
use crate::runtime::claude::{command, finish};
use crate::state::Daemon;

const DAY_MS: i64 = 24 * 60 * 60_000;
/// After one that failed, such as without internet.
const RETRY_MS: i64 = 60 * 60_000;
/// Not in the first minutes, when the agents are starting.
const SETTLE: Duration = Duration::from_secs(5 * 60);
/// How long it waits for a moment when nobody works.
const PATIENCE: Duration = Duration::from_secs(24 * 60 * 60);
/// The update downloads the whole program, hundreds of megabytes.
const LIMIT: Duration = Duration::from_secs(20 * 60);

/// Since when an update is due, while agents work.
#[derive(Default)]
pub(crate) struct Wait {
    started: Option<Instant>,
    since: Option<Instant>,
}

impl Wait {
    /// Whether to update now: it is `due`, and no agent is working, or some
    /// have been working for a whole day.
    pub fn over(&mut self, daemon: &Daemon, due: impl FnOnce() -> bool) -> bool {
        let started = *self.started.get_or_insert_with(Instant::now);
        if started.elapsed() < SETTLE || !due() {
            self.since = None;
            return false;
        }
        let since = *self.since.get_or_insert_with(Instant::now);
        if *daemon.supervisor.busy_bots().borrow() > 0 && since.elapsed() < PATIENCE {
            return false;
        }
        self.since = None;
        true
    }
}

/// Whether the last update, which was at `at` and `failed` or not, is a day
/// old.
pub(crate) fn is_due(at: Option<i64>, failed: bool, now: i64) -> bool {
    is_old(at, now, if failed { RETRY_MS } else { DAY_MS })
}

/// Runs `<program> update` with `env`: it exits with 0 when it updated and
/// when there was nothing newer. What it says goes to `log`, whose last
/// line is the error when it does not work.
pub(crate) fn run(program: &Path, env: &[(OsString, OsString)], log: &Path) -> io::Result<()> {
    if let Some(dir) = log.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let said = std::fs::File::create(log)?;
    let mut command = command(program, &["update"], env);
    command.stdout(said.try_clone()?).stderr(said);
    let mut child = command.spawn()?;
    let status = finish(&mut child, LIMIT)?;
    if status.success() {
        return Ok(());
    }
    let said = std::fs::read(log).unwrap_or_default();
    let said = String::from_utf8_lossy(&said);
    let last = said.lines().map(str::trim).rfind(|line| !line.is_empty());
    Err(io::Error::other(match last {
        Some(line) => line.chars().take(300).collect(),
        None => format!("`update` ended with {status}"),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_due_once_a_day_and_an_hour_after_one_that_failed() {
        let hour = 60 * 60_000;
        assert!(is_due(None, false, 0));
        assert!(!is_due(Some(0), false, 23 * hour));
        assert!(is_due(Some(0), false, 24 * hour));
        assert!(!is_due(Some(0), true, hour - 1));
        assert!(is_due(Some(0), true, hour));
    }
}
