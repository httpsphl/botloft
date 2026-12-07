//! The full backup in the owner's Google Drive (spec 47.11): everything,
//! sealed with the account's key, in the app's hidden Drive folder, for
//! another computer of the account to bring back.

use serde::{Deserialize, Serialize};

/// `drive.connect` params.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveConnectParams {
    /// Google's account chooser, to send the backups to another Google
    /// account; otherwise the page goes straight to the one they go to.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub choose: Option<bool>,
}

/// `drive.connect`: Google's page, for the app to open. The daemon holds the
/// Drive's access for the hour it lasts and says so with `drive.connected`.
/// The Google account picked there keeps the backups from then on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveConnect {
    pub url: String,
}

/// `drive.connected`: Google's page came back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveConnected {
    pub ok: bool,
    /// Why not, for the app to word (`google_refused`, `google_failed`,
    /// `no_drive`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub reason: Option<String>,
}

/// One full backup in the owner's Drive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveBackup {
    /// Drive's id of the file.
    pub id: String,
    /// Bytes.
    pub size: u64,
    /// Unix time in milliseconds.
    pub created: i64,
    /// The computer that made it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub device: Option<String>,
    /// `true` when this computer made it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub from_here: Option<bool>,
}

/// `drive.backups`, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveBackups {
    pub backups: Vec<DriveBackup>,
}

/// `drive.download` and `drive.delete`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DriveBackupParams {
    pub id: String,
}
