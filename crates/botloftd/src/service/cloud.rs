//! `cloud.*` (spec 27.5). These wait for the network, so the connection
//! answers them aside (`rpc::ASIDE`) and the app is never held up.

use std::future::Future;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use botloft_core::protocol::{
    BackupScope, CloudCopies, CloudCopy, CloudCopyParams, CloudDirection, CloudDownloaded,
    CloudKeyState, CloudProgress, CloudSigninGoogle, CloudSigninGoogleParams, CloudSigninParams,
    CloudSigninStarted, CloudStatus,
};
use tracing::info;

use super::{ApiError, ApiResult, backup};
use crate::backup::copy_key::CopyKey;
use crate::backup::export;
use crate::backup::fingerprint::light_fingerprint;
use crate::backup::seal::Lock;
use crate::cloud::signin::Signin;
use crate::cloud::{self, CloudError, Credentials, Progress, Server};
use crate::state::{Daemon, Event};

/// How long `cloud.status` waits for the server's numbers.
const STATUS_WAIT: Duration = Duration::from_secs(5);

/// The service runs on the blocking pool, where the network waits belong.
pub(crate) fn run<T>(work: impl Future<Output = T>) -> T {
    tokio::runtime::Handle::current().block_on(work)
}

/// A refused token ends the sign-in on this computer: it was revoked.
pub(crate) fn fail(daemon: &Daemon, err: CloudError) -> ApiError {
    if err.reason == "unauthorized" {
        daemon.cloud.forget(&daemon.paths.secrets());
        crate::cloud::profile::forget(&daemon.paths.home);
        daemon.mobile.forget(daemon);
        daemon.emit(Event::CloudSignedOut);
        return ApiError::Rule {
            reason: "signed_out",
            message: "sign in again to use the account".to_owned(),
        };
    }
    ApiError::Rule {
        reason: err.reason,
        message: err.message,
    }
}

pub(crate) fn signed_in(daemon: &Daemon) -> ApiResult<(Server, Credentials)> {
    let server = daemon.cloud.server().map_err(|err| fail(daemon, err))?;
    let credentials = daemon
        .cloud
        .credentials(&daemon.paths.secrets())
        .ok_or_else(|| fail(daemon, CloudError::not_signed_in()))?;
    Ok((server, credentials))
}

/// Tells the apps how a transfer goes, at most every 100 ms.
pub(crate) fn progress(daemon: &Daemon, direction: CloudDirection) -> Progress {
    let events = daemon.events();
    let last = Mutex::new(Instant::now() - Duration::from_secs(1));
    Arc::new(move |sent, total| {
        let mut last = last.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if sent >= total || last.elapsed() >= Duration::from_millis(100) {
            *last = Instant::now();
            let _ = events.send(Event::CloudProgress(CloudProgress {
                direction,
                sent,
                total,
            }));
        }
    })
}

/// What this computer knows of the account without asking the server: the
/// sign-in kept here and the profile last seen (spec 47.7).
fn here(daemon: &Daemon) -> (CloudStatus, Option<Credentials>) {
    let mut status = CloudStatus {
        url: daemon.cloud.url().to_owned(),
        signed_in: false,
        email: None,
        used: None,
        quota: None,
        pending: daemon.cloud.is_pending(),
        google: daemon.cloud.settings.google.available() && !daemon.server,
        key: None,
        recovery: None,
        name: None,
        photo_at: None,
        with_google: None,
        key_in_drive: None,
        drive_account: None,
    };
    let credentials = daemon.cloud.credentials(&daemon.paths.secrets());
    if let Some(credentials) = &credentials {
        status.signed_in = true;
        status.email = Some(credentials.email.clone());
        let seen = crate::cloud::profile::cached(&daemon.paths.home);
        status.name = seen.name;
        status.photo_at = seen.photo_at;
        status.key_in_drive = credentials.drive;
        status.drive_account = credentials.backup_account().map(str::to_owned);
    }
    (status, credentials)
}

/// `cloud.status_quick`: `cloud.status` from what this computer keeps, with
/// nothing from the server (no space used, no key state). The app decides
/// between the gate and Botloft on it, so a slow server never holds the
/// window (spec 47.7).
pub fn status_quick(daemon: &Daemon) -> CloudStatus {
    here(daemon).0
}

/// `cloud.status`
pub fn status(daemon: &Daemon) -> ApiResult<CloudStatus> {
    let (mut status, credentials) = here(daemon);
    let Some(credentials) = credentials else {
        return Ok(status);
    };
    let Ok(server) = daemon.cloud.server() else {
        return Ok(status);
    };
    match run(server.me(&credentials.token, STATUS_WAIT)) {
        Ok(me) => {
            status.email = Some(me.email.clone());
            status.used = Some(me.used);
            status.quota = Some(me.quota);
            status.recovery = Some(me.recovery);
            status.name = me.name.clone();
            status.photo_at = me.photo_at;
            status.with_google = Some(me.google);
            super::cloud_profile::seen(daemon, &server, &credentials.token, &me);
            let here = credentials.copy_key();
            let ready = match (&me.key_id, here) {
                (Some(id), Some(key)) => key.id() == *id,
                // The account has no key yet: this computer makes it.
                (None, _) => make_key(daemon).is_ok(),
                (Some(_), None) => false,
            };
            status.key = Some(if ready {
                CloudKeyState::Ready
            } else {
                CloudKeyState::Missing
            });
            // With the key here, the relay hears the other computers (47.4).
            daemon.mobile.wake();
        }
        // Revoked from another computer.
        Err(err) if err.reason == "unauthorized" => {
            let _ = fail(daemon, err);
            status.signed_in = false;
            status.email = None;
        }
        // Offline or slow: the screen still shows who is signed in.
        Err(_) => {}
    }
    Ok(status)
}

/// `cloud.signin`
pub fn signin(daemon: &Daemon, params: CloudSigninParams) -> ApiResult<CloudSigninStarted> {
    let locale = params
        .locale
        .filter(|locale| !locale.trim().is_empty())
        .unwrap_or_else(|| daemon.desktop.locale());
    let wait = run(daemon.cloud.start_signin(Signin {
        email: params.email.trim().to_owned(),
        locale,
        secrets: daemon.paths.secrets(),
        events: daemon.events(),
    }))
    .map_err(|err| fail(daemon, err))?;
    Ok(CloudSigninStarted { wait })
}

/// `cloud.signin_google` (spec 47.3): Google's page, for the app to open. The
/// rest happens when Google sends the browser back to `/google/done`. Not on
/// a server: Google would send the browser back to the owner's own computer.
pub fn signin_google(
    daemon: &Daemon,
    params: CloudSigninGoogleParams,
) -> ApiResult<CloudSigninGoogle> {
    if daemon.server {
        return Err(fail(daemon, CloudError::no_google()));
    }
    let locale = params
        .locale
        .filter(|locale| !locale.trim().is_empty())
        .unwrap_or_else(|| daemon.desktop.locale());
    let url = daemon
        .cloud
        .start_google(daemon.port, locale)
        .map_err(|err| fail(daemon, err))?;
    Ok(CloudSigninGoogle { url })
}

/// `cloud.signin_cancel`
pub fn signin_cancel(daemon: &Daemon) {
    daemon.cloud.cancel_signin();
}

/// `cloud.signout`: the server is told if it can be, and this computer forgets
/// either way.
pub fn signout(daemon: &Daemon) {
    daemon.cloud.cancel_signin();
    if let Ok((server, credentials)) = signed_in(daemon) {
        let _ = run(server.logout(&credentials.token));
    }
    daemon.cloud.forget(&daemon.paths.secrets());
    crate::cloud::profile::forget(&daemon.paths.home);
    // The phones go with the account (spec 28.6).
    daemon.mobile.forget(daemon);
    // Without the account there is nowhere to send the copies.
    daemon.autobackup.reset();
    daemon.emit(Event::AutoBackupChanged(crate::autobackup::status(daemon)));
    daemon.emit(Event::CloudSignedOut);
}

/// `cloud.upload`: a light copy sealed with the account's key, sent as the
/// account's newest now rather than at the automatic copies' next look.
pub fn upload(daemon: &Daemon) -> ApiResult<CloudCopy> {
    let (_, credentials) = signed_in(daemon)?;
    let key = match credentials.copy_key() {
        Some(key) => key,
        None => make_key(daemon).map_err(|err| fail(daemon, err))?,
    };
    // What the copy holds, taken first: the automatic copies then know this
    // one covers it and do not send the same thing again soon.
    let covers = light_fingerprint(daemon).ok();
    let copy = send_light(daemon, &key)?;
    if let Some(fingerprint) = covers {
        daemon
            .autobackup
            .covered(fingerprint, daemon.clock.now_ms());
        daemon.emit(Event::AutoBackupChanged(crate::autobackup::status(daemon)));
    }
    Ok(copy)
}

/// Makes a light copy sealed with the account's `key` and sends it, one at a
/// time. The owner's button and the automatic copies both come here.
pub(crate) fn send_light(daemon: &Daemon, key: &CopyKey) -> ApiResult<CloudCopy> {
    let (server, credentials) = signed_in(daemon)?;
    let _sending = daemon.cloud.sending();
    let exported =
        export::export(daemon, Lock::Key(key), BackupScope::Light).map_err(backup::api)?;
    let sent = run(cloud::upload(
        &server,
        &credentials.token,
        std::path::Path::new(&exported.path),
        &key.id(),
        progress(daemon, CloudDirection::Upload),
    ));
    // The sealed file is not kept: the server has it, or it failed and the
    // next try makes a new one.
    if let Some(folder) = std::path::Path::new(&exported.path).parent() {
        let _ = std::fs::remove_dir_all(folder);
    }
    let mut copy = sent.map_err(|err| fail(daemon, err))?;
    info!(bytes = copy.size, "a copy went up to the cloud");
    daemon.autobackup.sent_here(&copy.id);
    copy.from_here = Some(true);
    Ok(copy)
}

/// The account's key, made by this computer when the account has none yet;
/// `no_key` when it has one this computer does not.
pub(crate) fn make_key(daemon: &Daemon) -> Result<CopyKey, CloudError> {
    match run(daemon.cloud.ensure_key(&daemon.paths.secrets(), None))? {
        crate::cloud::key::KeyState::Ready(key) => Ok(key),
        crate::cloud::key::KeyState::Missing => Err(CloudError::no_key()),
    }
}

/// `cloud.copies`
pub fn copies(daemon: &Daemon) -> ApiResult<CloudCopies> {
    let (server, credentials) = signed_in(daemon)?;
    let mut copies = run(server.copies(&credentials.token)).map_err(|err| fail(daemon, err))?;
    let sent = daemon.autobackup.snapshot().sent;
    for copy in &mut copies {
        if sent.contains(&copy.id) {
            copy.from_here = Some(true);
        }
    }
    Ok(CloudCopies { copies })
}

/// `cloud.download`: the copy comes to `<home>\cloud-download`, and the app
/// goes on with `backup.stage`. (It cannot be `restore`: staging empties it.)
pub fn download(daemon: &Daemon, params: CloudCopyParams) -> ApiResult<CloudDownloaded> {
    let (server, credentials) = signed_in(daemon)?;
    let folder = daemon.paths.home.join("cloud-download");
    let _ = std::fs::remove_dir_all(&folder);
    let dest = folder.join("copy.botloft");
    run(cloud::download(
        &server,
        &credentials.token,
        &params.id,
        &dest,
        progress(daemon, CloudDirection::Download),
    ))
    .map_err(|err| fail(daemon, err))?;
    Ok(CloudDownloaded {
        path: dest.display().to_string(),
    })
}

/// `cloud.delete`
pub fn delete(daemon: &Daemon, params: CloudCopyParams) -> ApiResult<()> {
    let (server, credentials) = signed_in(daemon)?;
    run(server.delete_copy(&credentials.token, &params.id)).map_err(|err| fail(daemon, err))
}

/// `cloud.delete_account`: the server mails a link; nothing is deleted until
/// the owner presses the button there.
pub fn delete_account(daemon: &Daemon) -> ApiResult<()> {
    let (server, credentials) = signed_in(daemon)?;
    run(server.delete_account(&credentials.token, &daemon.desktop.locale()))
        .map_err(|err| fail(daemon, err))
}
