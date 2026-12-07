//! The account and the copies in the cloud (spec 27.5). Only the daemon talks
//! to the server: the app never sees the token. Nothing here runs until the
//! owner asks, and nothing of it goes in the log but the kind of failure.

pub(crate) mod approve;
mod approve_seal;
mod client;
mod client_files;
mod client_keys;
mod client_requests;
mod creds;
mod drive;
pub(crate) mod drive_access;
pub(crate) mod drive_files;
mod drive_upload;
pub(crate) mod google;
pub(crate) mod google_page;
mod google_photo;
pub(crate) mod key;
mod pairing;
pub(crate) mod profile;
mod recovery;
pub(crate) mod signin;
mod transfer;

use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::task::AbortHandle;

pub use client::{Me, Server};
pub use creds::Credentials;
pub use google::GoogleSettings;
pub use pairing::Seen;
pub(crate) use transfer::hash_file;
pub use transfer::{Progress, download, upload};

use crate::config::Config;

/// What `[cloud]` in `config.toml` sets (spec 6).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudSettings {
    /// The server; empty until there is one.
    pub url: String,
    /// How often a waiting sign-in asks whether the link was opened.
    pub poll: Duration,
    /// How often the automatic backup looks whether its time has come.
    pub auto_tick: Duration,
    /// How soon the phone relay tries again after losing the server.
    pub relay_retry: crate::mobile::Retry,
    /// Signing in with Google (spec 47.3).
    pub google: GoogleSettings,
}

impl Default for CloudSettings {
    fn default() -> Self {
        Self {
            url: String::new(),
            poll: Duration::from_secs(2),
            auto_tick: crate::autobackup::DEFAULT_TICK,
            relay_retry: crate::mobile::Retry::default(),
            google: GoogleSettings::default(),
        }
    }
}

impl CloudSettings {
    pub fn from_config(config: &Config) -> Self {
        Self {
            url: config.cloud.url.trim().to_owned(),
            poll: Duration::from_millis(config.cloud.poll_ms),
            auto_tick: crate::autobackup::DEFAULT_TICK,
            relay_retry: crate::mobile::Retry::default(),
            google: GoogleSettings::from_config(config),
        }
    }
}

/// A problem with the cloud, with a `reason` the app words (spec 20.8).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudError {
    pub reason: &'static str,
    pub message: String,
}

impl CloudError {
    pub(crate) fn no_server(message: &str) -> Self {
        Self {
            reason: "no_server",
            message: message.to_owned(),
        }
    }

    pub(crate) fn offline() -> Self {
        Self {
            reason: "offline",
            message: "the server could not be reached".to_owned(),
        }
    }

    pub(crate) fn not_signed_in() -> Self {
        Self {
            reason: "not_signed_in",
            message: "sign in to the account first".to_owned(),
        }
    }

    /// This Botloft has no Google client to sign in with (spec 47.3).
    pub(crate) fn no_google() -> Self {
        Self {
            reason: "no_google",
            message: "signing in with Google is not set up".to_owned(),
        }
    }

    /// This computer has no copy key yet (spec 47.4).
    pub(crate) fn no_key() -> Self {
        Self {
            reason: "no_key",
            message: "this computer does not have the account's key yet".to_owned(),
        }
    }

    /// No access to the owner's Drive right now: Google's page first (47.11).
    pub(crate) fn needs_google() -> Self {
        Self {
            reason: "needs_google",
            message: "open Google's page to let Botloft use your Drive".to_owned(),
        }
    }

    /// The owner did not let Botloft use the app's Drive folder.
    pub(crate) fn no_drive() -> Self {
        Self {
            reason: "no_drive",
            message: "Botloft may not use your Google Drive".to_owned(),
        }
    }

    /// Google's page came back with a Google account that is not the
    /// Botloft account's.
    pub(crate) fn other_google_account() -> Self {
        Self {
            reason: "other_google_account",
            message: "that Google account is not the one of your Botloft account".to_owned(),
        }
    }

    /// The owner's Drive has no room left.
    pub(crate) fn drive_full() -> Self {
        Self {
            reason: "drive_full",
            message: "your Google Drive is full".to_owned(),
        }
    }

    /// The account keeps no recovery code.
    pub(crate) fn no_recovery() -> Self {
        Self {
            reason: "no_recovery",
            message: "the account has no recovery code".to_owned(),
        }
    }

    /// A key that is not the account's, or does not open its copies.
    pub(crate) fn wrong_key() -> Self {
        Self {
            reason: "wrong_key",
            message: "that key is not the one of the account's copies".to_owned(),
        }
    }

    /// The recovery code typed does not open the key.
    pub(crate) fn wrong_code() -> Self {
        Self {
            reason: "wrong_code",
            message: "that recovery code does not open the account's key".to_owned(),
        }
    }

    /// Google did not give the sign-in back.
    pub(crate) fn google_failed(message: &str) -> Self {
        Self {
            reason: "google_failed",
            message: message.to_owned(),
        }
    }

    pub(crate) fn other(message: String) -> Self {
        Self {
            reason: "cloud_error",
            message,
        }
    }

    /// The server's own `reason`; one this build does not know stays generic.
    pub(crate) fn from_server(reason: &str, message: String) -> Self {
        const KNOWN: [&str; 23] = [
            "unauthorized",
            "not_found",
            "bad_email",
            "rate_limited",
            "mail_failed",
            "length_required",
            "bad_length",
            "bad_hash",
            "too_big",
            "quota",
            "bad_range",
            "wrong_device",
            "bad_pairing",
            "pair_expired",
            "no_google",
            "bad_google",
            "email_unverified",
            "google_down",
            "bad_key",
            "key_exists",
            "key_changed",
            "request_expired",
            "queue_full",
        ];
        Self {
            reason: KNOWN
                .iter()
                .find(|known| **known == reason)
                .copied()
                .unwrap_or("cloud_error"),
            message,
        }
    }
}

impl std::fmt::Display for CloudError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

/// The daemon's side of the cloud.
pub struct Cloud {
    pub(crate) settings: CloudSettings,
    pending: Arc<Mutex<Option<AbortHandle>>>,
    /// A sign-in waiting for Google to come back (spec 47.3).
    google: Mutex<Option<google::GoogleFlow>>,
    /// The Drive's access for the full backup, for its hour (47.11).
    drive: Mutex<Option<drive_access::Held>>,
    /// This computer's request for the copy key, while it waits (47.4).
    asking: Mutex<Option<approve::Asking>>,
    /// One copy goes up at a time: a manual one and an automatic one share
    /// the folder the sealed file is made in.
    sending: Mutex<()>,
}

impl Cloud {
    pub fn new(settings: CloudSettings) -> Self {
        Self {
            settings,
            pending: Arc::default(),
            google: Mutex::new(None),
            drive: Mutex::new(None),
            asking: Mutex::new(None),
            sending: Mutex::new(()),
        }
    }

    pub fn url(&self) -> &str {
        &self.settings.url
    }

    /// The server, if there is one set up.
    pub fn server(&self) -> Result<Server, CloudError> {
        Server::new(&self.settings.url)
    }

    /// What this computer holds of the account, if it is for this server.
    pub fn credentials(&self, secrets_dir: &Path) -> Option<Credentials> {
        creds::load(secrets_dir).filter(|credentials| credentials.url == self.settings.url)
    }

    pub fn forget(&self, secrets_dir: &Path) {
        creds::remove(secrets_dir);
    }

    /// Held while a copy is made and sent.
    pub(crate) fn sending(&self) -> std::sync::MutexGuard<'_, ()> {
        self.sending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// A sign-in waits for the link, or for Google.
    pub fn is_pending(&self) -> bool {
        let by_mail = self
            .pending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .is_some();
        by_mail || self.google_waiting()
    }

    pub fn cancel_signin(&self) {
        if let Some(handle) = self
            .pending
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take()
        {
            handle.abort();
        }
        self.google_flow().take();
    }

    fn google_flow(&self) -> std::sync::MutexGuard<'_, Option<google::GoogleFlow>> {
        self.google
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}
