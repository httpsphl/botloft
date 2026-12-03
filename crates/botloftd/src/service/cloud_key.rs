//! `cloud.recovery_create`, `cloud.recovery_use` and `cloud.key_reset` (spec
//! 47.4): the ways the account's copy key reaches a computer, or starts over.

use botloft_core::protocol::{CloudRecoveryCode, CloudRecoveryUseParams};

use super::ApiResult;
use super::cloud::{fail, run};
use crate::state::{Daemon, Event};

/// The key changed on this computer: the automatic copies look again.
fn key_changed(daemon: &Daemon) {
    daemon.autobackup.reset();
    daemon.autobackup.wake();
    daemon.emit(Event::AutoBackupChanged(crate::autobackup::status(daemon)));
}

/// `cloud.recovery_create`: a new code, in place of any older one.
pub fn recovery_create(daemon: &Daemon) -> ApiResult<CloudRecoveryCode> {
    let code =
        run(daemon.cloud.new_recovery(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))?;
    Ok(CloudRecoveryCode { code })
}

/// `cloud.recovery_use`: the key back from the code the owner typed.
pub fn recovery_use(daemon: &Daemon, params: CloudRecoveryUseParams) -> ApiResult<()> {
    run(daemon
        .cloud
        .use_recovery(&daemon.paths.secrets(), &params.code))
    .map_err(|err| fail(daemon, err))?;
    key_changed(daemon);
    Ok(())
}

/// `cloud.key_reset`: a new key for the account; its older copies stay sealed
/// with the old one.
pub fn key_reset(daemon: &Daemon) -> ApiResult<()> {
    run(daemon.cloud.reset_key(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))?;
    key_changed(daemon);
    Ok(())
}
