//! `autobackup.status` (spec 47.5): the copies go up by themselves while the
//! account and its key are here, so there is nothing to turn on or off. The
//! sending itself is `crate::autobackup`.

use botloft_core::protocol::AutoBackupStatus;

use crate::state::Daemon;

/// `autobackup.status`
pub fn status(daemon: &Daemon) -> AutoBackupStatus {
    crate::autobackup::status(daemon)
}
