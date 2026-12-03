//! `backup.*` (spec 14.2).

use botloft_core::protocol::{
    BackupChunkParams, BackupExportParams, BackupExported, BackupManifest, BackupStageParams,
    FileChunk,
};
use tracing::info;

use super::{ApiError, ApiResult};
use crate::backup::seal::{Lock, SealError, SealedWith, sealed_with};
use crate::backup::{export, restore};
use crate::state::Daemon;

/// A problem the owner can fix, with a `reason` the app words (spec 20.8).
pub(crate) fn api(err: SealError) -> ApiError {
    let reason = match &err {
        SealError::Io(_) => return ApiError::Workspace(std::io::Error::other(err.to_string())),
        SealError::NotABackup => "not_a_backup",
        SealError::Newer => "newer_backup",
        SealError::WrongPassphrase => "wrong_passphrase",
        SealError::ShortPassphrase => "short_passphrase",
        SealError::NeedsKey => "needs_key",
        SealError::NeedsPassphrase => "needs_passphrase",
        SealError::WrongKey => "wrong_key",
    };
    ApiError::Rule {
        reason,
        message: err.to_string(),
    }
}

/// `backup.export`: seals a backup and says where it is.
pub fn export(daemon: &Daemon, params: BackupExportParams) -> ApiResult<BackupExported> {
    let scope = params.scope.unwrap_or_default();
    let exported =
        export::export(daemon, Lock::Passphrase(&params.passphrase), scope).map_err(api)?;
    info!(bytes = exported.size, "backup exported");
    Ok(exported)
}

/// `backup.stage`: opens a backup the owner picked and keeps it ready.
/// Nothing changes yet.
pub fn stage(daemon: &Daemon, params: BackupStageParams) -> ApiResult<BackupManifest> {
    let file = std::path::Path::new(params.path.trim());
    if !file.is_file() {
        return Err(ApiError::NotFound(format!(
            "there is no file at {}",
            params.path
        )));
    }
    // A cloud copy of the account's key opens with it; any other with the
    // passphrase the owner typed (spec 47.2).
    let header = std::fs::File::open(file)
        .map_err(SealError::Io)
        .and_then(|mut opened| sealed_with(&mut opened))
        .map_err(api)?;
    let key = match header {
        SealedWith::Key(id) => Some(
            daemon
                .cloud
                .credentials(&daemon.paths.secrets())
                .and_then(|credentials| credentials.copy_key())
                .filter(|key| key.id() == id)
                .ok_or_else(|| api(SealError::WrongKey))?,
        ),
        SealedWith::Passphrase => None,
    };
    let lock = match (&key, params.passphrase.as_deref()) {
        (Some(key), _) => Lock::Key(key),
        (None, Some(passphrase)) => Lock::Passphrase(passphrase),
        (None, None) => return Err(api(SealError::NeedsPassphrase)),
    };
    restore::stage(&daemon.paths, file, lock).map_err(api)
}

/// `backup.confirm`: the staged backup replaces everything when Botloft
/// starts again, which the app does next.
pub fn confirm(daemon: &Daemon) -> ApiResult<()> {
    restore::confirm(&daemon.paths).map_err(ApiError::Workspace)?;
    info!("a backup will be restored on the next start");
    Ok(())
}

/// `backup.cancel`: the staged backup goes.
pub fn cancel(daemon: &Daemon) -> ApiResult<()> {
    restore::cancel(&daemon.paths);
    Ok(())
}

/// `backup.chunk`: a piece of the backup `backup.export` wrote, for an app on
/// another computer to save it (spec 42.7). Nothing outside the exports
/// folder is read.
pub fn chunk(daemon: &Daemon, params: BackupChunkParams) -> ApiResult<FileChunk> {
    let not_ours = || {
        ApiError::NotFound(format!(
            "{} is not a backup this Botloft wrote",
            params.path
        ))
    };
    let exports = daemon
        .paths
        .home
        .join(export::EXPORTS)
        .canonicalize()
        .map_err(|_| not_ours())?;
    let path = std::path::Path::new(&params.path)
        .canonicalize()
        .map_err(|_| not_ours())?;
    if !path.starts_with(&exports) || !path.is_file() {
        return Err(not_ours());
    }
    super::files::read_piece(&path, params.offset).map_err(|_| not_ours())
}
