//! `drive.*` (spec 47.11): the full backup in the owner's Google Drive.
//! Everything, the agents' folders included, sealed with the account's key
//! like the cloud copies, so neither Google nor the Botloft server can open
//! it. Another computer of the account lists them, brings one down and goes
//! on with `backup.stage`, as for any other backup.

use std::path::Path;

use botloft_core::protocol::{
    BackupScope, CloudDirection, CloudDownloaded, DriveBackup, DriveBackupParams, DriveBackups,
    DriveConnect, DriveConnectParams,
};
use tracing::info;

use super::cloud::{fail, progress, run, signed_in};
use super::{ApiResult, backup};
use crate::backup::export;
use crate::backup::seal::Lock;
use crate::cloud::drive_files::{self, Listed, Meta};
use crate::cloud::{CloudError, Credentials, signin};
use crate::state::Daemon;

/// The folder a full backup for the Drive is made in.
const UPLOAD_DIR: &str = "drive-upload";
/// How many full backups the Drive keeps: the newest ones.
pub const KEEP: usize = 3;

/// A refusal of the Drive's access means it ended: Google's page next time.
fn drive_fail(daemon: &Daemon, err: CloudError) -> super::ApiError {
    if err.reason == "needs_google" {
        daemon.cloud.drop_drive();
    }
    fail(daemon, err)
}

/// The access to the Drive that keeps the backups; with no Google account
/// picked yet, Google's page first.
fn token(daemon: &Daemon, credentials: &Credentials) -> ApiResult<String> {
    credentials
        .backup_account()
        .ok_or_else(CloudError::needs_google)
        .and_then(|wanted| daemon.cloud.drive_token(wanted))
        .map_err(|err| drive_fail(daemon, err))
}

fn backup_of(listed: Listed, here: &str) -> DriveBackup {
    // The name was cut when the backup went up; a long one matches only cut.
    let here = drive_files::device_label(here);
    let from_here = listed.device.as_deref() == Some(here.as_str());
    DriveBackup {
        id: listed.id,
        size: listed.size,
        created: listed.created,
        device: listed.device,
        from_here: from_here.then_some(true),
    }
}

/// `drive.connect`: Google's page for the Drive that keeps the backups,
/// straight to its Google account; Google's chooser when there is none yet
/// or the owner wants another (`choose`). Not on a server: Google would come
/// back to the owner's computer.
pub fn connect(daemon: &Daemon, params: DriveConnectParams) -> ApiResult<DriveConnect> {
    if daemon.server || !daemon.cloud.settings.google.available() {
        return Err(fail(daemon, CloudError::no_google()));
    }
    let (_, credentials) = signed_in(daemon)?;
    let hint = if params.choose == Some(true) {
        None
    } else {
        credentials.backup_account()
    };
    let url = daemon
        .cloud
        .start_drive(daemon.port, daemon.desktop.locale(), hint)
        .map_err(|err| fail(daemon, err))?;
    Ok(DriveConnect { url })
}

/// `drive.backups`
pub fn backups(daemon: &Daemon) -> ApiResult<DriveBackups> {
    let (_, credentials) = signed_in(daemon)?;
    let token = token(daemon, &credentials)?;
    let google = &daemon.cloud.settings.google;
    let listed = run(drive_files::list(google, &token)).map_err(|err| drive_fail(daemon, err))?;
    let here = signin::device_name();
    Ok(DriveBackups {
        backups: listed
            .into_iter()
            .map(|one| backup_of(one, &here))
            .collect(),
    })
}

/// `drive.backup`: everything, sealed with the account's key and sent to the
/// Drive; then only the newest few are kept there.
pub fn backup(daemon: &Daemon) -> ApiResult<DriveBackup> {
    let (_, credentials) = signed_in(daemon)?;
    let key = credentials
        .copy_key()
        .ok_or_else(|| fail(daemon, CloudError::no_key()))?;
    let token = token(daemon, &credentials)?;
    let google = &daemon.cloud.settings.google;
    let _sending = daemon.cloud.sending();
    let folder = daemon.paths.home.join(UPLOAD_DIR);
    let exported = export::export_to(daemon, Lock::Key(&key), BackupScope::Full, &folder)
        .map_err(backup::api)?;
    let sent = run(send(daemon, &token, &exported.path, &key.id()));
    // The sealed file is not kept: the Drive has it, or the next try makes a
    // new one.
    let _ = std::fs::remove_dir_all(&folder);
    let listed = sent.map_err(|err| drive_fail(daemon, err))?;
    info!(bytes = listed.size, "a full backup went to the Drive");
    prune(google, &token, &listed.id);
    Ok(backup_of(listed, &signin::device_name()))
}

async fn send(
    daemon: &Daemon,
    token: &str,
    path: &str,
    key_id: &str,
) -> Result<Listed, CloudError> {
    let path = Path::new(path);
    let sha256 = crate::cloud::hash_file(path)
        .await
        .map_err(|_| CloudError::other("could not read the backup to send".to_owned()))?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "botloft.botloft".to_owned());
    let device = signin::device_name();
    drive_files::upload(
        &daemon.cloud.settings.google,
        token,
        path,
        Meta {
            name: &name,
            device: &device,
            created: daemon.clock.now_ms(),
            key_id,
            sha256: &sha256,
        },
        progress(daemon, CloudDirection::Upload),
    )
    .await
}

/// Deletes all but the newest backups, never the one just sent; a failure
/// leaves them for the next time.
fn prune(google: &crate::cloud::GoogleSettings, token: &str, sent: &str) {
    let Ok(listed) = run(drive_files::list(google, token)) else {
        return;
    };
    for old in listed.iter().skip(KEEP).filter(|old| old.id != sent) {
        if let Err(err) = run(drive_files::delete(google, token, &old.id)) {
            tracing::warn!("an old full backup stays in the Drive: {}", err.reason);
        }
    }
}

/// `drive.download`: the backup comes to `<home>\cloud-download`, and the app
/// goes on with `backup.stage`, as for a cloud copy.
pub fn download(daemon: &Daemon, params: DriveBackupParams) -> ApiResult<CloudDownloaded> {
    let (_, credentials) = signed_in(daemon)?;
    let token = token(daemon, &credentials)?;
    let google = &daemon.cloud.settings.google;
    let listed = run(drive_files::list(google, &token)).map_err(|err| drive_fail(daemon, err))?;
    let found = listed
        .into_iter()
        .find(|one| one.id == params.id)
        .ok_or_else(|| super::ApiError::NotFound("that backup is no longer in the Drive".into()))?;
    let folder = daemon.paths.home.join("cloud-download");
    let _ = std::fs::remove_dir_all(&folder);
    let dest = folder.join("copy.botloft");
    run(drive_files::download(
        google,
        &token,
        &found.id,
        found.sha256.as_deref(),
        &dest,
        progress(daemon, CloudDirection::Download),
    ))
    .map_err(|err| drive_fail(daemon, err))?;
    info!(bytes = found.size, "a full backup came from the Drive");
    Ok(CloudDownloaded {
        path: dest.display().to_string(),
    })
}

/// `drive.delete`
pub fn delete(daemon: &Daemon, params: DriveBackupParams) -> ApiResult<()> {
    let (_, credentials) = signed_in(daemon)?;
    let token = token(daemon, &credentials)?;
    run(drive_files::delete(
        &daemon.cloud.settings.google,
        &token,
        &params.id,
    ))
    .map_err(|err| drive_fail(daemon, err))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn listed(device: &str) -> Listed {
        Listed {
            id: "f1".into(),
            size: 1,
            created: 1,
            device: Some(drive_files::device_label(device)),
            sha256: None,
        }
    }

    #[test]
    fn a_long_computer_name_still_knows_its_own_backups() {
        let long = "Mac-runner-".repeat(8);
        assert!(long.chars().count() > 60);
        assert_eq!(backup_of(listed(&long), &long).from_here, Some(true));
        assert_eq!(backup_of(listed("Desk"), "Desk").from_here, Some(true));
        assert_eq!(backup_of(listed("Desk"), "Laptop").from_here, None);
    }
}
