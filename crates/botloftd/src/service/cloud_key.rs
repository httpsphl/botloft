//! `cloud.recovery_create`, `cloud.recovery_use` and `cloud.key_reset` (spec
//! 47.4): the ways the account's copy key reaches a computer, or starts over.

use botloft_core::protocol::{
    CloudKeyAsk, CloudKeyAskCheck, CloudKeyAskState, CloudKeyRequest, CloudKeyRequestParams,
    CloudKeyRequests, CloudRecoveryCode, CloudRecoveryUseParams,
};

use super::ApiResult;
use super::cloud::{fail, run};
use crate::cloud::approve::{Asked, Request};
use crate::state::{Daemon, Event};

/// The key changed on this computer: the automatic copies look again.
fn key_changed(daemon: &Daemon) {
    daemon.mobile.wake();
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

/// `cloud.key_ask`: asks the account's other computers for the key.
pub fn key_ask(daemon: &Daemon) -> ApiResult<CloudKeyAsk> {
    let (id, code, expires_at) =
        run(daemon.cloud.ask_key(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))?;
    Ok(CloudKeyAsk {
        id,
        code,
        expires_at,
    })
}

/// `cloud.key_ask_check`: the app asks while it shows the code.
pub fn key_ask_check(daemon: &Daemon) -> ApiResult<CloudKeyAskCheck> {
    let asked =
        run(daemon.cloud.check_key(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))?;
    let state = match asked {
        Asked::Waiting => CloudKeyAskState::Waiting,
        Asked::Ready => {
            key_changed(daemon);
            CloudKeyAskState::Ready
        }
        Asked::Refused => CloudKeyAskState::Refused,
        Asked::Expired => CloudKeyAskState::Expired,
    };
    Ok(CloudKeyAskCheck { state })
}

/// `cloud.key_ask_cancel`
pub fn key_ask_cancel(daemon: &Daemon) -> ApiResult<()> {
    run(daemon.cloud.cancel_ask(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))
}

/// The requests as the app shows them.
pub(crate) fn requests_of(requests: Vec<Request>) -> CloudKeyRequests {
    CloudKeyRequests {
        requests: requests
            .into_iter()
            .map(|request| CloudKeyRequest {
                id: request.id,
                device: request.device_name,
                code: request.code,
                created_at: request.created,
            })
            .collect(),
    }
}

/// `cloud.key_requests`: what the account's other computers ask now.
pub fn key_requests(daemon: &Daemon) -> ApiResult<CloudKeyRequests> {
    let requests =
        run(daemon.cloud.key_requests(&daemon.paths.secrets())).map_err(|err| fail(daemon, err))?;
    Ok(requests_of(requests))
}

/// The list changed here: every app hears it.
fn announce(daemon: &Daemon) {
    if let Ok(requests) = key_requests(daemon) {
        daemon.emit(Event::CloudKeyRequests(requests));
    }
}

/// `cloud.key_approve`: the key goes to the computer that asked.
pub fn key_approve(daemon: &Daemon, params: CloudKeyRequestParams) -> ApiResult<()> {
    run(daemon
        .cloud
        .approve_key(&daemon.paths.secrets(), &params.id))
    .map_err(|err| fail(daemon, err))?;
    announce(daemon);
    Ok(())
}

/// `cloud.key_refuse`: "That was not me".
pub fn key_refuse(daemon: &Daemon, params: CloudKeyRequestParams) -> ApiResult<()> {
    run(daemon.cloud.refuse_key(&daemon.paths.secrets(), &params.id))
        .map_err(|err| fail(daemon, err))?;
    announce(daemon);
    Ok(())
}
