//! What Botloft takes on this computer's disk, and freeing what is safe to
//! free (the "Disk space" page). Everything of Botloft's is measured; only
//! the agents' browsers' temporary files and the database's free pages are
//! ever removed here. Nothing about paths or names goes to the log.

mod clean;
mod measure;
#[cfg(test)]
mod tests;
mod walk;

use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use botloft_core::protocol::{StorageClean, StorageCleaned, StorageUsage};
use botloft_store::{Compacted, DbFiles, Store, compact_needs};
use tracing::info;

use crate::browser::ProfileHold;
use crate::platform;
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

use clean::browser_temporary;

/// How long a measurement is answered again without walking the disk.
const KEPT_MS: i64 = 10 * 60 * 1000;

/// The last measurement, kept in memory, one measurement at a time and one
/// cleaning at a time.
#[derive(Default)]
pub struct Storage {
    last: Mutex<Option<StorageUsage>>,
    measuring: Mutex<()>,
    /// Taken before `measuring`, never after: a cleaning measures again.
    cleaning: Mutex<()>,
    /// Counts the measurements done, so a caller that waited for another
    /// one takes its result instead of walking again.
    done: AtomicU64,
}

impl Storage {
    fn last(&self) -> Option<StorageUsage> {
        self.last
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    fn keep(&self, usage: &StorageUsage) {
        *self
            .last
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(usage.clone());
        self.done.fetch_add(1, Ordering::SeqCst);
    }
}

/// `storage.usage`: the last measurement when it is younger than 10
/// minutes and `fresh` is false, otherwise a new one. Slow: it walks every
/// folder of Botloft's.
pub fn usage(daemon: &Daemon, fresh: bool) -> botloft_store::Result<StorageUsage> {
    let seen = daemon.storage.done.load(Ordering::SeqCst);
    let _one_at_a_time = daemon
        .storage
        .measuring
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(last) = daemon.storage.last() {
        let measured_meanwhile = daemon.storage.done.load(Ordering::SeqCst) != seen;
        let young = daemon.clock.now_ms().saturating_sub(last.measured_at) < KEPT_MS;
        if measured_meanwhile || (!fresh && young) {
            return Ok(last);
        }
    }
    let usage = measure_now(daemon)?;
    daemon.storage.keep(&usage);
    Ok(usage)
}

/// A new measurement, whatever the last one was: after a cleaning, one
/// taken by another caller meanwhile may come from before it.
fn measure_again(daemon: &Daemon) -> botloft_store::Result<StorageUsage> {
    let _one_at_a_time = daemon
        .storage
        .measuring
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let usage = measure_now(daemon)?;
    daemon.storage.keep(&usage);
    Ok(usage)
}

fn measure_now(daemon: &Daemon) -> botloft_store::Result<StorageUsage> {
    let known = {
        let store = daemon.store();
        measure::Known {
            bots: store.bots(None, true)?,
            crews: store.crews(true)?,
            free_pages: store.free_page_bytes()?,
        }
    };
    let mut usage = measure::measure(
        &daemon.paths,
        daemon.browsers.profiles_root(),
        &known,
        daemon.clock.now_ms(),
    );
    // A crew made while the walk ran is no leftover.
    let crews = daemon.store().crews(true)?;
    measure::list_leftovers(
        &mut usage.leftovers,
        crews.iter().map(|crew| crew.slug.as_str()),
    );
    let total = usage.parts.iter().map(|part| part.bytes).sum::<u64>();
    info!(
        bytes = total,
        agents = usage.agents.len(),
        leftovers = usage.leftovers.len(),
        "measured the disk space"
    );
    Ok(usage)
}

/// What the owner reads when the database could not be tidied up whole.
const UNSETTLED: &str = "could not finish now: try again in a moment";
/// What the owner reads when the disk has too little free room to tidy up.
const NO_ROOM: &str = "there is not enough free space on the disk to tidy up now";

/// Whether a compaction that `needs` bytes free may start: when the system
/// cannot say the disk's `free` bytes, it runs as it always did.
fn room_to_compact(free: Option<u64>, needs: u64) -> bool {
    free.is_none_or(|free| free >= needs)
}

/// Compacts `store`, unless `free_of` says the disk of its file has less
/// free room than that takes ([`compact_needs`]): then it does not start
/// and nothing changes. `home` stands in for a file with no folder.
fn compact(
    store: &Store,
    home: &Path,
    free_of: impl Fn(&Path) -> Option<u64>,
) -> ApiResult<Compacted> {
    if let Some(db) = store.file() {
        let needs = compact_needs(DbFiles::of(&db).main, store.free_page_bytes()?);
        if !room_to_compact(free_of(db.parent().unwrap_or(home)), needs) {
            info!(needs, "too little free room to compact the database");
            return Err(ApiError::validation(NO_ROOM));
        }
    }
    Ok(store.compact()?)
}

/// `storage.clean`: clears the agents' browsers' temporary files or
/// compacts the database, then measures again. One cleaning at a time.
/// A compaction that a reader kept from finishing fails with a conflict,
/// after the measurement. One on a disk with less free room than it needs
/// ([`compact_needs`]) is refused before it starts, and nothing changes.
pub fn clean(daemon: &Daemon, what: StorageClean) -> ApiResult<StorageCleaned> {
    let _one_at_a_time = daemon
        .storage
        .cleaning
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let (freed, skipped, settled) = match what {
        StorageClean::BrowserCache => {
            let cleared = browser_temporary(daemon.browsers.profiles_root(), |profile| {
                hold_profile(daemon, profile)
            });
            info!(
                freed = cleared.freed,
                skipped = cleared.skipped,
                "cleared the browsers' temporary files"
            );
            (cleared.freed, cleared.skipped, true)
        }
        StorageClean::Database => {
            // Everything else waits for the store meanwhile: a few seconds.
            let store = daemon.store();
            let compacted = compact(&store, &daemon.paths.home, |disk| {
                platform::disk_space(disk).map(|(free, _)| free)
            })?;
            drop(store);
            info!(
                freed = compacted.freed,
                settled = compacted.settled,
                "compacted the database"
            );
            (compacted.freed, 0, compacted.settled)
        }
    };
    let usage = measure_again(daemon)?;
    if !settled {
        return Err(ApiError::Conflict(UNSETTLED.to_owned()));
    }
    Ok(StorageCleaned {
        freed,
        skipped,
        usage,
    })
}

/// A profile kept free of browsers while it is cleared.
enum Held<'a> {
    Browser {
        _hold: ProfileHold<'a>,
    },
    Logins {
        _hold: tokio::sync::OwnedMutexGuard<()>,
    },
}

/// Holds the profile unless a browser may be running on it: an agent's,
/// the logins window's or the one printing a document.
fn hold_profile<'a>(daemon: &'a Daemon, profile: &str) -> Option<Held<'a>> {
    if profile == crate::browser::LOGINS_PROFILE {
        let hold = daemon.logins.hold()?;
        return Some(Held::Logins { _hold: hold });
    }
    let hold = daemon.browsers.hold_profile(profile)?;
    Some(Held::Browser { _hold: hold })
}
