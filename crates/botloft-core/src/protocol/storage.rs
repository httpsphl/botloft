//! What Botloft takes on this computer's disk (the "Disk space" page): the
//! measurement by kind of data, and the two cleanings that only remove what
//! is worthless by nature.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;

/// `storage.usage`: the measurement.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct StorageUsageParams {
    /// Measure again even when the last result is younger than 10 minutes.
    /// Missing means false.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub fresh: Option<bool>,
}

/// The disk that holds Botloft's own folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DiskSpace {
    /// Bytes free on the disk.
    pub free: u64,
    /// Size of the disk in bytes.
    pub total: u64,
}

/// A kind of data Botloft keeps on disk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum StorageKind {
    /// The agents' browser profiles.
    Browsers,
    /// The agents' folders (the agents' root).
    Folders,
    /// The database and its write-ahead and shared-memory files.
    Database,
    /// Local copies: before-update, exports, cloud downloads, restore staging.
    Copies,
    /// What was kept from before a restore.
    Restores,
    /// The rest of Botloft's own folder.
    Other,
}

/// One kind of data: its size and how much of it can be freed safely.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct StoragePart {
    pub kind: StorageKind,
    /// Bytes this kind takes.
    pub bytes: u64,
    /// Of those bytes, what a cleaning of this kind frees (0 when nothing is
    /// safe to free here).
    pub reclaimable: u64,
}

/// What one agent takes: its folder and its browser profile.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentStorage {
    pub bot_id: BotId,
    pub name: String,
    /// The agent is archived.
    pub archived: bool,
    /// Bytes in the agent's folder.
    pub folder: u64,
    /// Bytes in the agent's browser profile.
    pub browser: u64,
}

/// A folder under the agents' root that belongs to no crew of today.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LeftoverFolder {
    /// Full path of the folder.
    pub path: String,
    pub bytes: u64,
}

/// The result of `storage.usage`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct StorageUsage {
    /// When the measurement was taken, Unix time in ms.
    pub measured_at: i64,
    /// The disk of Botloft's folder; null when the system cannot say.
    pub disk: Option<DiskSpace>,
    /// Bytes that must be free on that disk to compact the database
    /// (`storage.clean {database}`): about the size of the rewritten
    /// database, plus 5 percent and 32 MiB. Below it, the cleaning refuses.
    pub compact_needs: u64,
    /// Always all six kinds, in the order of `StorageKind`; bytes may be 0.
    pub parts: Vec<StoragePart>,
    /// Every agent in the database, biggest (folder + browser) first.
    pub agents: Vec<AgentStorage>,
    /// Folders of agents that no longer exist, biggest first, at most 20.
    pub leftovers: Vec<LeftoverFolder>,
}

/// What `storage.clean` removes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum StorageClean {
    /// Temporary files of the agents' browsers (logins stay).
    BrowserCache,
    /// Compact the database: free pages and the write-ahead file.
    Database,
}

/// `storage.clean`: what to clean.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct StorageCleanParams {
    pub what: StorageClean,
}

/// The result of `storage.clean`. A compaction of the database that a
/// reader kept from finishing answers no result but a conflict error
/// (`error_code::CONFLICT`), after measuring again. One with less free room
/// on the disk than `StorageUsage::compact_needs` answers a validation error
/// and changes nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct StorageCleaned {
    /// Bytes freed.
    pub freed: u64,
    /// Browser profiles left with some or all of their temporary files:
    /// their browser was in use, or a file could not be removed.
    pub skipped: u32,
    /// The measurement taken again after cleaning.
    pub usage: StorageUsage,
}
