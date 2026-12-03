//! The loop of the automatic copies (spec 47.5).

use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{AutoBackupStatus, MAKER_CREW};
use tracing::info;

use super::{CHECK, Saved};
use crate::backup::copy_key::CopyKey;
use crate::backup::fingerprint::light_fingerprint;
use crate::service::{ApiError, cloud};
use crate::state::{Daemon, Event};

/// After a failure that may pass by itself, such as being offline.
const SOON: Duration = Duration::from_secs(15 * 60);
/// After one that needs the owner, or a server that keeps saying no.
const LATER: Duration = Duration::from_secs(3600);
/// After an account that is full: only the owner frees space.
const FULL: Duration = Duration::from_secs(24 * 3600);

/// Runs until the daemon stops.
pub async fn run(daemon: Arc<Daemon>) {
    loop {
        let pass = Arc::clone(&daemon);
        let _ = tokio::task::spawn_blocking(move || tick(&pass)).await;
        tokio::select! {
            () = tokio::time::sleep(daemon.autobackup.tick) => {}
            () = daemon.autobackup.wake.notified() => {}
        }
    }
}

/// The account's key, when this computer is signed in and has it.
fn key_here(daemon: &Daemon) -> Option<CopyKey> {
    daemon
        .cloud
        .credentials(&daemon.paths.secrets())?
        .copy_key()
}

/// `autobackup.status`
pub fn status(daemon: &Daemon) -> AutoBackupStatus {
    daemon.autobackup.status_of(key_here(daemon).is_some())
}

enum Outcome {
    Sent(String),
    /// Nothing the owner made changed since the last copy.
    Unchanged,
    Failed {
        reason: String,
        retry: Duration,
    },
}

/// One pass: sends a copy if the account and its key are here, its time has
/// come and something changed. It blocks (disk, network), so it runs on the
/// blocking pool; tests call it after moving the clock.
pub fn tick(daemon: &Daemon) {
    let saved = daemon.autobackup.snapshot();
    let now = daemon.clock.now_ms();
    if saved.next_at.is_some_and(|at| now < at) {
        return;
    }
    if daemon.cloud.credentials(&daemon.paths.secrets()).is_none() {
        return;
    }
    // Signed in before the account had a key (spec 27): it is made here.
    let key = match key_here(daemon) {
        Some(key) => Ok(key),
        None => cloud::make_key(daemon),
    };
    let outcome = match key {
        Ok(key) => attempt(daemon, &saved, &key),
        Err(err) => failed(err.reason, retry_after(err.reason)),
    };
    match outcome {
        Outcome::Sent(fingerprint) => daemon.autobackup.covered(fingerprint, now),
        Outcome::Unchanged => daemon.autobackup.update(|state| {
            state.next_at = Some(crate::clock::after(now, CHECK));
            state.last_error = None;
        }),
        Outcome::Failed { reason, retry } => daemon.autobackup.update(|state| {
            state.next_at = Some(crate::clock::after(now, retry));
            state.last_error = Some(reason);
        }),
    }
    daemon.emit(Event::AutoBackupChanged(status(daemon)));
}

/// How long a failure for `reason` waits before the next try.
fn retry_after(reason: &str) -> Duration {
    match reason {
        "offline" | "cloud_error" | "rate_limited" => SOON,
        "quota" | "too_big" => FULL,
        _ => LATER,
    }
}

fn failed(reason: &str, retry: Duration) -> Outcome {
    Outcome::Failed {
        reason: reason.to_owned(),
        retry,
    }
}

/// Whether this computer holds anything the owner made: a crew, or an
/// assistant in a crew of its own. The Maker's crew is Botloft's.
fn holds_the_owners(daemon: &Daemon) -> bool {
    daemon.store().crews(true).map_or(true, |crews| {
        crews
            .iter()
            .any(|crew| crew.system.as_deref() != Some(MAKER_CREW))
    })
}

fn attempt(daemon: &Daemon, saved: &Saved, key: &CopyKey) -> Outcome {
    // A new computer sends nothing until it holds something of the owner's:
    // its empty copy would be the account's newest, ahead of the one the
    // owner is about to bring back (seen in the first real test, spec 47.5).
    if !holds_the_owners(daemon) {
        return Outcome::Unchanged;
    }
    let Ok(fingerprint) = light_fingerprint(daemon) else {
        return failed("cloud_error", LATER);
    };
    if saved.last_ok_at.is_some() && saved.fingerprint.as_deref() == Some(&fingerprint) {
        return Outcome::Unchanged;
    }
    match cloud::send_light(daemon, key) {
        Ok(copy) => {
            info!(bytes = copy.size, "an automatic copy went up to the cloud");
            Outcome::Sent(fingerprint)
        }
        Err(ApiError::Rule { reason, .. }) => failed(reason, retry_after(reason)),
        Err(_) => failed("cloud_error", LATER),
    }
}
