//! The automatic copies (spec 47.5): while the account and its key are on
//! this computer, a light copy sealed with the key goes to the cloud by
//! itself, and only when something the owner made has changed.

mod run;
mod secrets;
mod state;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use botloft_core::protocol::AutoBackupStatus;
use tokio::sync::Notify;
use tracing::warn;

pub use self::run::{run, status, tick};
pub use self::secrets::{MemorySecrets, SecretStore, SystemSecrets};
pub(crate) use self::state::Saved;

/// How often it wakes to see whether its time has come.
pub const DEFAULT_TICK: Duration = Duration::from_secs(60);
/// How long it waits after finding nothing new.
pub const CHECK: Duration = Duration::from_secs(15 * 60);
/// How long it waits after sending a copy: at most one an hour.
pub const GAP: Duration = Duration::from_secs(3600);

pub struct AutoBackup {
    file: PathBuf,
    saved: Mutex<Saved>,
    /// Where the passphrase of the copies before the account's key was kept
    /// (spec 27.10); emptied once the key's copies go up.
    secrets: Arc<dyn SecretStore>,
    wake: Notify,
    tick: Duration,
}

impl AutoBackup {
    pub fn new(home: &Path, secrets: Arc<dyn SecretStore>, tick: Duration) -> Self {
        let file = home.join("autobackup.json");
        Self {
            saved: Mutex::new(state::load(&file)),
            file,
            secrets,
            wake: Notify::new(),
            tick,
        }
    }

    pub fn secrets(&self) -> &dyn SecretStore {
        &*self.secrets
    }

    /// Looks now instead of at the next tick: the account or its key changed.
    pub fn wake(&self) {
        self.wake.notify_one();
    }

    pub fn snapshot(&self) -> Saved {
        self.lock().clone()
    }

    /// Changes what it remembers and saves it.
    pub(crate) fn update(&self, change: impl FnOnce(&mut Saved)) {
        let mut saved = self.lock();
        change(&mut saved);
        if let Err(err) = state::save(&self.file, &saved) {
            warn!("could not save the automatic copies' state: {err}");
        }
    }

    /// What the app shows; `enabled` is whether the account and its key
    /// are here.
    pub fn status_of(&self, enabled: bool) -> AutoBackupStatus {
        let saved = self.snapshot();
        AutoBackupStatus {
            enabled,
            last_ok_at: saved.last_ok_at,
            next_at: enabled.then_some(saved.next_at).flatten(),
            last_error: enabled.then_some(saved.last_error).flatten(),
        }
    }

    /// A copy that held `fingerprint` went up at `now`, by hand or by itself:
    /// the next one waits for something new and for the gap.
    pub(crate) fn covered(&self, fingerprint: String, now: i64) {
        self.update(|saved| {
            saved.fingerprint = Some(fingerprint);
            saved.last_ok_at = Some(now);
            saved.next_at = Some(crate::clock::after(now, GAP));
            saved.last_error = None;
        });
        // The key's copies cover what the old passphrase was kept for.
        if self.secrets.available()
            && let Err(err) = self.secrets.delete()
        {
            warn!("could not remove the old automatic backup passphrase: {err}");
        }
    }

    /// This computer sent the copy `id` (spec 47.7).
    pub(crate) fn sent_here(&self, id: &str) {
        self.update(|saved| {
            saved.sent.push(id.to_owned());
            let extra = saved.sent.len().saturating_sub(state::SENT_KEPT);
            saved.sent.drain(..extra);
        });
    }

    /// The account left this computer: the next one starts afresh.
    pub fn reset(&self) {
        self.update(|saved| *saved = Saved::default());
    }

    fn lock(&self) -> MutexGuard<'_, Saved> {
        self.saved
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}
