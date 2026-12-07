//! The account and the copies in the cloud (spec 27.5).

use serde::{Deserialize, Serialize};

/// `cloud.status`: where the owner stands with the account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudStatus {
    /// The server the app talks to; empty when none is set up.
    pub url: String,
    pub signed_in: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub email: Option<String>,
    /// Bytes the account's copies take, when the server answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub used: Option<u64>,
    /// Bytes the account may keep, when the server answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub quota: Option<u64>,
    /// A sign-in waits for the owner to open the link in the e-mail, or to
    /// finish on Google's page.
    pub pending: bool,
    /// This Botloft can sign in with Google (spec 47.3).
    pub google: bool,
    /// Whether this computer has the account's copy key (spec 47.2), when
    /// the server answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub key: Option<CloudKeyState>,
    /// The account keeps the key sealed with a recovery code (47.4), when
    /// the server answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub recovery: Option<bool>,
    /// The account's name (spec 47.6), as last seen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub name: Option<String>,
    /// Unix time in milliseconds of the account's picture, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub photo_at: Option<i64>,
    /// The account signs in with Google, whose Drive keeps the copy key
    /// (47.4), when the server answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub with_google: Option<bool>,
    /// Whether the owner's Drive keeps the copy key, as the last Google
    /// sign-in on this computer saw it; `false` when the owner did not give
    /// Botloft the Drive folder, and the app then asks for a recovery code.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub key_in_drive: Option<bool>,
    /// The Google account whose Drive keeps the full backups (47.11), when
    /// known: chosen on Google's page, or the one the owner signed in with.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub drive_account: Option<String>,
}

/// Where this computer stands with the account's copy key (spec 47.4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum CloudKeyState {
    Ready,
    /// The account has a key this computer does not: it comes from another
    /// computer, the phone, the owner's Drive or the recovery code.
    Missing,
}

/// `cloud.signin`: the e-mail the link goes to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSigninParams {
    pub email: String,
    /// The app's language (`en`, `pt-BR`, `es`), for the e-mail.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub locale: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSigninStarted {
    /// Seconds the link in the e-mail works.
    pub wait: u32,
}

/// `cloud.signin_google`: the app's language, for the page Google comes back
/// to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSigninGoogleParams {
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub locale: Option<String>,
}

/// Google's page, for the app to open in the browser (spec 47.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSigninGoogle {
    pub url: String,
}

/// `cloud.signin_failed`: a Google sign-in that did not end in the account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSigninFailed {
    /// `google_refused`, `google_failed`, `offline`, or the server's reason.
    pub reason: String,
}

/// `cloud.recovery_create`: the new recovery code, shown to the owner once
/// (spec 47.4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudRecoveryCode {
    pub code: String,
}

/// `cloud.recovery_use`: the code as the owner typed it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudRecoveryUseParams {
    pub code: String,
}

/// A copy the account keeps.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudCopy {
    pub id: String,
    /// Bytes.
    pub size: u64,
    /// Unix time in milliseconds.
    pub created: i64,
    /// The computer that sent it (spec 47.5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub device: Option<String>,
    /// The id of the account's key that sealed it; none on a copy sealed
    /// with a passphrase.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub key_id: Option<String>,
    /// `true` when this computer sent it: the gate never offers to bring
    /// back what the computer itself just sent (spec 47.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub from_here: Option<bool>,
}

/// `cloud.copies`, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudCopies {
    pub copies: Vec<CloudCopy>,
}

/// `cloud.download` and `cloud.delete`: which copy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudCopyParams {
    pub id: String,
}

/// A copy fetched, where the app goes on with `backup.stage`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudDownloaded {
    pub path: String,
}

/// `cloud.signed_in`: the owner opened the link and this computer is in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSignedIn {
    pub email: String,
}

/// Which way the bytes of a [`CloudProgress`] go.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum CloudDirection {
    Upload,
    Download,
}

/// `cloud.progress`: how much of a copy went up or came down.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudProgress {
    pub direction: CloudDirection,
    pub sent: u64,
    pub total: u64,
}

/// `autobackup.status` and the `autobackup.changed` notification (spec
/// 47.5): the copies go up by themselves while the account and its key are
/// here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AutoBackupStatus {
    /// Signed in, with the account's key on this computer.
    pub enabled: bool,
    /// Unix time in milliseconds of the last copy it sent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_ok_at: Option<i64>,
    /// Unix time in milliseconds of the next look; absent when it is off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub next_at: Option<i64>,
    /// Why the last try failed (a `reason` of 27.5).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_error: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_absent_is_left_out_of_the_json_not_sent_as_null() {
        let off = AutoBackupStatus {
            enabled: false,
            last_ok_at: None,
            next_at: None,
            last_error: None,
        };
        let json = serde_json::to_value(&off).expect("json");
        assert_eq!(json, serde_json::json!({ "enabled": false }));
        let out = CloudStatus {
            url: "u".to_owned(),
            signed_in: false,
            email: None,
            used: None,
            quota: None,
            pending: false,
            google: false,
            key: None,
            recovery: None,
            name: None,
            photo_at: None,
            with_google: None,
            key_in_drive: None,
            drive_account: None,
        };
        let json = serde_json::to_value(&out).expect("json");
        assert!(json.get("email").is_none() && json.get("used").is_none());
    }
}
