//! Backups the owner exports and imports (spec 14.2).

use serde::{Deserialize, Serialize};

/// How much a backup carries (spec 14.2).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum BackupScope {
    /// Everything, conversations and files included. What backups made
    /// before the scope existed hold.
    #[default]
    Full,
    /// What goes to the cloud (spec 27): the structure, the bots' memory and
    /// the routines.
    Light,
}

/// What a backup holds, as its manifest says.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BackupManifest {
    /// The archive's layout version.
    pub format: u32,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// The Botloft version that made it.
    pub version: String,
    /// Missing in a manifest from before the scope existed: `full`.
    #[serde(default)]
    pub scope: BackupScope,
    pub crews: Vec<BackupCrew>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BackupCrew {
    pub name: String,
    /// The crew's bots, archived ones aside.
    pub bots: Vec<String>,
    /// A work folder the owner chose outside Botloft's folders: not in the
    /// backup.
    pub work_folder: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BackupExportParams {
    pub passphrase: String,
    /// `full` when missing.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub scope: Option<BackupScope>,
}

/// `backup.stage`: a backup file the owner picked, and its passphrase.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BackupStageParams {
    pub path: String,
    /// Absent for a cloud copy sealed with the account's key (spec 47.2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub passphrase: Option<String>,
}

/// A backup written and ready for the owner to save elsewhere.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BackupExported {
    pub path: String,
    /// Bytes.
    pub size: u64,
    pub manifest: BackupManifest,
}
