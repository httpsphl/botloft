//! Why Botloft did not start (spec 14). A daemon that stops while it starts
//! leaves a line in the log, and whoever opened the app only learns that
//! nothing answered. What went wrong with the data goes in
//! `<home>\start-failure.json` in words the owner can read: `botloftd
//! service install` and `restart` end with them, which the app shows, and
//! `reason` lets an app say it in its own words.

use std::fmt;
use std::path::{Path, PathBuf};

use botloft_store::{CopiesBefore, Store, StoreError};
use serde::{Deserialize, Serialize};
use tracing::{debug, warn};

use crate::paths::Paths;

const FILE: &str = "start-failure.json";
/// Next to the database: its copies from before a schema change (spec 12).
pub const COPIES_DIR: &str = "before-update";
/// How many schema versions keep their copy.
const COPIES_KEPT: usize = 2;
const VERSION: &str = env!("CARGO_PKG_VERSION");
/// An error's own words can be long, and the file is for reading.
const DETAIL_MAX: usize = 400;

/// What kind of failure it was.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    /// A migration failed; the data is as the version before left it.
    DataUpdateFailed,
    /// No copy of the data could be made before updating it.
    DataCopyFailed,
    /// A newer Botloft used the data last.
    DataTooNew,
    /// The database did not open.
    DataUnreadable,
}

impl Reason {
    /// Whether the same Botloft on the same data fails the same way, so
    /// only a person asking is worth another try.
    fn settled(self) -> bool {
        matches!(self, Self::DataUpdateFailed | Self::DataTooNew)
    }
}

/// The record of a start that failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartFailure {
    pub reason: Reason,
    /// For the owner, in plain English.
    pub message: String,
    /// What the error said, for whoever looks into it.
    pub detail: String,
    /// The copy of the data from before the update, when one was made.
    pub copy: Option<String>,
    /// The Botloft that failed.
    pub version: String,
    /// Unix ms.
    pub at: i64,
}

impl fmt::Display for StartFailure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for StartFailure {}

impl StartFailure {
    /// What to tell the owner when the database did not open.
    pub fn of(err: &StoreError, at: i64) -> Self {
        let mut detail: String = err.to_string();
        let mut copy = None;
        let (reason, message) = match err {
            StoreError::Migration {
                version,
                copy: made,
                source,
            } => {
                detail = source.to_string();
                copy = made.as_ref().map(|path| path.display().to_string());
                let kept = copy
                    .as_ref()
                    .map(|path| format!(", and a copy of it is at {path}"))
                    .unwrap_or_default();
                (
                    Reason::DataUpdateFailed,
                    format!(
                        "Botloft {VERSION} could not update your data, so it did not start. \
                         Nothing was changed: your data is as the version before left it{kept}. \
                         You can install the version you had before and keep working. Please \
                         report this: step {version} of the update failed ({}).",
                        short(&detail)
                    ),
                )
            }
            StoreError::CopyBefore(source) => {
                detail = source.to_string();
                (
                    Reason::DataCopyFailed,
                    format!(
                        "Botloft did not start: it keeps a copy of your data before updating \
                         it, and the copy could not be made ({}). Nothing was changed. Make \
                         sure the disk has free space, then open Botloft again.",
                        short(&detail)
                    ),
                )
            }
            StoreError::TooNew { .. } => (
                Reason::DataTooNew,
                format!(
                    "Your data was last used by a newer Botloft, and this one ({VERSION}) \
                     cannot read it. Nothing was changed. Install the newest Botloft again."
                ),
            ),
            other => (
                Reason::DataUnreadable,
                format!(
                    "Botloft could not open its data, so it did not start ({}).",
                    short(&other.to_string())
                ),
            ),
        };
        Self {
            reason,
            message,
            detail: short(&detail),
            copy,
            version: VERSION.to_owned(),
            at,
        }
    }
}

fn short(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match line.char_indices().nth(DETAIL_MAX) {
        Some((end, _)) => format!("{}...", &line[..end]),
        None => line,
    }
}

fn file(home: &Path) -> PathBuf {
    home.join(FILE)
}

/// The failure of the last start, if it failed and nothing started since.
pub fn read(home: &Path) -> Option<StartFailure> {
    serde_json::from_str(&std::fs::read_to_string(file(home)).ok()?).ok()
}

/// Writes the record whole: a reader never finds half of it.
fn record(home: &Path, failure: &StartFailure) {
    let fresh = home.join(format!("{FILE}.new"));
    let written = serde_json::to_vec_pretty(failure)
        .map_err(std::io::Error::other)
        .and_then(|json| std::fs::write(&fresh, json))
        .and_then(|()| std::fs::rename(&fresh, file(home)));
    if let Err(err) = written {
        warn!("cannot write down why Botloft did not start: {err}");
    }
}

/// Forgets the last failure: Botloft started, or someone asked for a new
/// try, which gives its own answer.
pub fn clear(home: &Path) {
    match std::fs::remove_file(file(home)) {
        Ok(()) => {}
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
        Err(err) => warn!("cannot delete the record of the last start: {err}"),
    }
}

/// The last failure, when this same Botloft would only fail the same way.
pub fn settled(home: &Path) -> Option<StartFailure> {
    read(home).filter(|failure| failure.version == VERSION && failure.reason.settled())
}

/// Whether a start nobody asked for (the task's minute trigger, a sign-in)
/// should leave things as they are: the last one failed for good, and each
/// new try would copy the database again and fail again. Opening the app
/// asks for a real try (`autostart`).
pub fn waits_for_the_owner(home: &Path) -> bool {
    let Some(failure) = settled(home) else {
        return false;
    };
    debug!(reason = ?failure.reason, "not starting: the last start failed and nothing changed");
    // Nothing should bring the daemon back in the meantime (spec 14.1).
    crate::autostart::stopped_cleanly(home);
    true
}

/// Opens the owner's database, with a copy of it first when its schema is
/// about to change (spec 12). A failure is written down before it is
/// returned, and a database that opens clears the last one.
pub fn open_store(paths: &Paths, stamp: &str, now_ms: i64) -> Result<Store, StartFailure> {
    let dir = paths.home.join(COPIES_DIR);
    let copies = CopiesBefore {
        dir: &dir,
        stamp,
        keep: COPIES_KEPT,
    };
    match Store::open_keeping_copy(&paths.db(), &copies) {
        Ok(store) => {
            clear(&paths.home);
            Ok(store)
        }
        Err(err) => {
            let failure = StartFailure::of(&err, now_ms);
            record(&paths.home, &failure);
            Err(failure)
        }
    }
}

#[cfg(test)]
#[path = "start_failure_tests.rs"]
mod tests;
