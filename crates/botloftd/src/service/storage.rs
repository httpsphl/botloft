//! `storage.usage` and `storage.clean`: what Botloft takes on this
//! computer's disk, and freeing what is worthless by nature (the "Disk
//! space" page). Both are slow, so they run aside from the queue.

use botloft_core::protocol::{
    StorageCleanParams, StorageCleaned, StorageUsage, StorageUsageParams,
};

use super::ApiResult;
use crate::state::Daemon;

/// The last measurement when it is younger than 10 minutes, unless
/// `fresh`; otherwise a new one.
pub fn usage(daemon: &Daemon, params: StorageUsageParams) -> ApiResult<StorageUsage> {
    Ok(crate::storage::usage(
        daemon,
        params.fresh.unwrap_or(false),
    )?)
}

/// Clears the browsers' temporary files or compacts the database, and
/// measures again. A compaction a reader kept from finishing is a conflict.
pub fn clean(daemon: &Daemon, params: StorageCleanParams) -> ApiResult<StorageCleaned> {
    crate::storage::clean(daemon, params.what)
}
