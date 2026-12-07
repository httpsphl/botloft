//! The full backup in the owner's Drive, in the TypeScript bindings (spec 47.11).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<DriveConnectParams>();
    out.decl::<DriveConnect>();
    out.decl::<DriveConnected>();
    out.decl::<DriveBackup>();
    out.decl::<DriveBackups>();
    out.decl::<DriveBackupParams>();
}

pub(super) fn methods(out: &mut Out) {
    let params = out.name::<DriveBackupParams>();
    out.method(
        method::DRIVE_CONNECT,
        &out.name::<DriveConnectParams>(),
        &out.name::<DriveConnect>(),
    );
    out.method(
        method::DRIVE_BACKUPS,
        "undefined",
        &out.name::<DriveBackups>(),
    );
    out.method(
        method::DRIVE_BACKUP,
        "undefined",
        &out.name::<DriveBackup>(),
    );
    out.method(
        method::DRIVE_DOWNLOAD,
        &params,
        &out.name::<CloudDownloaded>(),
    );
    out.method(method::DRIVE_DELETE, &params, "null");
}

pub(super) fn notifications(out: &mut Out) {
    let connected = out.name::<DriveConnected>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {connected};",
        notification::DRIVE_CONNECTED
    );
}
