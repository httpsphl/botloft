//! The cloud part of the TypeScript bindings (spec 27.5).

use std::fmt::Write as _;

use super::super::*;
use super::Out;

pub(super) fn decls(out: &mut Out) {
    out.decl::<CloudStatus>();
    out.decl::<CloudSigninParams>();
    out.decl::<CloudSigninStarted>();
    out.decl::<CloudSigninGoogleParams>();
    out.decl::<CloudSigninGoogle>();
    out.decl::<CloudSigninFailed>();
    out.decl::<CloudKeyState>();
    out.decl::<CloudRecoveryCode>();
    out.decl::<CloudRecoveryUseParams>();
    out.decl::<CloudKeyAsk>();
    out.decl::<CloudKeyAskState>();
    out.decl::<CloudKeyAskCheck>();
    out.decl::<CloudKeyRequest>();
    out.decl::<CloudKeyRequests>();
    out.decl::<CloudKeyRequestParams>();
    out.decl::<CloudProfileParams>();
    out.decl::<CloudPhotoParams>();
    out.decl::<CloudPhoto>();
    out.decl::<CloudProfile>();
    out.decl::<SupportKind>();
    out.decl::<CloudSupportParams>();
    out.decl::<CloudCopy>();
    out.decl::<CloudCopies>();
    out.decl::<CloudCopyParams>();
    out.decl::<CloudDownloaded>();
    out.decl::<CloudSignedIn>();
    out.decl::<CloudDirection>();
    out.decl::<CloudProgress>();
    out.decl::<AutoBackupStatus>();
}

pub(super) fn methods(out: &mut Out) {
    out.method(
        method::CLOUD_STATUS,
        "undefined",
        &out.name::<CloudStatus>(),
    );
    out.method(
        method::CLOUD_STATUS_QUICK,
        "undefined",
        &out.name::<CloudStatus>(),
    );
    out.method(
        method::CLOUD_SIGNIN,
        &out.name::<CloudSigninParams>(),
        &out.name::<CloudSigninStarted>(),
    );
    out.method(
        method::CLOUD_SIGNIN_GOOGLE,
        &out.name::<CloudSigninGoogleParams>(),
        &out.name::<CloudSigninGoogle>(),
    );
    out.method(method::CLOUD_SIGNIN_CANCEL, "undefined", "null");
    out.method(method::CLOUD_SIGNOUT, "undefined", "null");
    out.method(method::CLOUD_UPLOAD, "undefined", &out.name::<CloudCopy>());
    out.method(
        method::CLOUD_RECOVERY_CREATE,
        "undefined",
        &out.name::<CloudRecoveryCode>(),
    );
    out.method(
        method::CLOUD_RECOVERY_USE,
        &out.name::<CloudRecoveryUseParams>(),
        "null",
    );
    out.method(method::CLOUD_KEY_RESET, "undefined", "null");
    out.method(
        method::CLOUD_KEY_ASK,
        "undefined",
        &out.name::<CloudKeyAsk>(),
    );
    out.method(
        method::CLOUD_KEY_ASK_CHECK,
        "undefined",
        &out.name::<CloudKeyAskCheck>(),
    );
    out.method(method::CLOUD_KEY_ASK_CANCEL, "undefined", "null");
    out.method(
        method::CLOUD_KEY_REQUESTS,
        "undefined",
        &out.name::<CloudKeyRequests>(),
    );
    out.method(
        method::CLOUD_KEY_APPROVE,
        &out.name::<CloudKeyRequestParams>(),
        "null",
    );
    out.method(
        method::CLOUD_KEY_REFUSE,
        &out.name::<CloudKeyRequestParams>(),
        "null",
    );
    out.method(
        method::CLOUD_PROFILE_SET,
        &out.name::<CloudProfileParams>(),
        "null",
    );
    out.method(
        method::CLOUD_PHOTO_SET,
        &out.name::<CloudPhotoParams>(),
        "null",
    );
    out.method(method::CLOUD_PHOTO_CLEAR, "undefined", "null");
    out.method(method::CLOUD_PHOTO, "undefined", &out.name::<CloudPhoto>());
    out.method(
        method::CLOUD_SUPPORT,
        &out.name::<CloudSupportParams>(),
        "null",
    );
    out.method(
        method::CLOUD_COPIES,
        "undefined",
        &out.name::<CloudCopies>(),
    );
    out.method(
        method::CLOUD_DOWNLOAD,
        &out.name::<CloudCopyParams>(),
        &out.name::<CloudDownloaded>(),
    );
    out.method(method::CLOUD_DELETE, &out.name::<CloudCopyParams>(), "null");
    out.method(method::CLOUD_DELETE_ACCOUNT, "undefined", "null");
    out.method(
        method::AUTOBACKUP_STATUS,
        "undefined",
        &out.name::<AutoBackupStatus>(),
    );
}

pub(super) fn notifications(out: &mut Out) {
    let signed_in = out.name::<CloudSignedIn>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {signed_in};",
        notification::CLOUD_SIGNED_IN
    );
    let progress = out.name::<CloudProgress>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {progress};",
        notification::CLOUD_PROGRESS
    );
    let _ = writeln!(
        out.text,
        "  \"{}\": null;",
        notification::CLOUD_SIGNIN_EXPIRED
    );
    let failed = out.name::<CloudSigninFailed>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {failed};",
        notification::CLOUD_SIGNIN_FAILED
    );
    let requests = out.name::<CloudKeyRequests>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {requests};",
        notification::CLOUD_KEY_REQUESTS
    );
    let profile = out.name::<CloudProfile>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {profile};",
        notification::CLOUD_PROFILE
    );
    let _ = writeln!(out.text, "  \"{}\": null;", notification::CLOUD_SIGNED_OUT);
    let changed = out.name::<AutoBackupStatus>();
    let _ = writeln!(
        out.text,
        "  \"{}\": {changed};",
        notification::AUTOBACKUP_CHANGED
    );
}
