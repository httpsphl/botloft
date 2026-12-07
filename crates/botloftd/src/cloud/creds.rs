//! What this computer holds of the account: the token of its sign-in, in
//! `secrets\cloud.json`, readable only by the current user (spec 27.3, 13).

use std::fmt;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::platform;

#[derive(Clone, Serialize, Deserialize)]
pub struct Credentials {
    /// The server the token is for: another address is another account.
    pub url: String,
    pub token: String,
    pub email: String,
    pub device: String,
    /// The account's copy key (spec 47.2), once this computer has it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    /// Whether the owner's Google Drive keeps that key, as the last Google
    /// sign-in here saw it (47.4); unknown after an e-mail sign-in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drive: Option<bool>,
    /// The Google account whose Drive keeps the full backups (47.11): the
    /// one the owner chose on Google's page, or the one they signed in with.
    /// It need not be the account's e-mail.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drive_account: Option<String>,
}

impl Credentials {
    pub fn copy_key(&self) -> Option<crate::backup::copy_key::CopyKey> {
        self.key
            .as_deref()
            .and_then(crate::backup::copy_key::CopyKey::from_text)
    }

    /// Whose Drive the full backups go to: the one chosen, else the
    /// account's own Google account when a Google sign-in here kept the key
    /// in its Drive (sign-ins from before the choice existed).
    pub fn backup_account(&self) -> Option<&str> {
        self.drive_account
            .as_deref()
            .or_else(|| (self.drive == Some(true)).then_some(self.email.as_str()))
    }
}

/// What a computer keeps for an account when it signs in to it again.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Kept {
    pub key: Option<String>,
    pub drive: Option<bool>,
    pub drive_account: Option<String>,
}

impl fmt::Debug for Credentials {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Credentials(<redacted>)")
    }
}

fn file(secrets_dir: &Path) -> PathBuf {
    secrets_dir.join("cloud.json")
}

/// What is stored; nothing stored, or a file that cannot be read, is signed out.
pub fn load(secrets_dir: &Path) -> Option<Credentials> {
    let bytes = std::fs::read(file(secrets_dir)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// What this computer already holds for the account at `url` with `email`:
/// the copy key, whether the Drive keeps it and whose Drive has the full
/// backups. Signing in again to the same account must not drop the key, or
/// the copies would need the Drive, another computer or the recovery code.
pub fn kept(secrets_dir: &Path, url: &str, email: &str) -> Kept {
    load(secrets_dir)
        .filter(|held| held.url == url && held.email.eq_ignore_ascii_case(email))
        .map_or_else(Kept::default, |held| Kept {
            key: held.key,
            drive: held.drive,
            drive_account: held.drive_account,
        })
}

/// Notes the Google account whose Drive keeps the full backups (47.11).
pub fn remember_drive_account(secrets_dir: &Path, google: &str) {
    let Some(held) = load(secrets_dir) else {
        return;
    };
    if held.drive_account.as_deref() != Some(google) {
        let noted = Credentials {
            drive_account: Some(google.to_owned()),
            ..held
        };
        let _ = save(secrets_dir, &noted);
    }
}

/// Notes whether the owner's Drive keeps the copy key.
pub fn remember_drive(secrets_dir: &Path, in_drive: bool) {
    let Some(held) = load(secrets_dir) else {
        return;
    };
    if held.drive != Some(in_drive) {
        let noted = Credentials {
            drive: Some(in_drive),
            ..held
        };
        let _ = save(secrets_dir, &noted);
    }
}

pub fn save(secrets_dir: &Path, credentials: &Credentials) -> io::Result<()> {
    std::fs::create_dir_all(secrets_dir)?;
    platform::restrict_to_current_user(secrets_dir)?;
    let path = file(secrets_dir);
    let tmp = path.with_extension("tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec(credentials).map_err(io::Error::other)?,
    )?;
    platform::restrict_to_current_user(&tmp)?;
    std::fs::rename(&tmp, &path)
}

pub fn remove(secrets_dir: &Path) {
    let _ = std::fs::remove_file(file(secrets_dir));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credentials_are_kept_and_never_printed() {
        let dir = tempfile::tempdir().expect("dir");
        assert!(load(dir.path()).is_none());
        let credentials = Credentials {
            url: "https://cloud.example.org".to_owned(),
            token: "secret-token".to_owned(),
            email: "ana@exemplo.com".to_owned(),
            device: "dev_1".to_owned(),
            key: None,
            drive: None,
            drive_account: None,
        };
        save(dir.path(), &credentials).expect("save");
        let back = load(dir.path()).expect("load");
        assert_eq!(back.token, "secret-token");
        assert_eq!(format!("{back:?}"), "Credentials(<redacted>)");
        remember_drive(dir.path(), false);
        remember_drive_account(dir.path(), "ana.backup@gmail.example");
        let url = "https://cloud.example.org";
        assert_eq!(
            kept(dir.path(), url, "ANA@exemplo.com"),
            Kept {
                key: None,
                drive: Some(false),
                drive_account: Some("ana.backup@gmail.example".into()),
            }
        );
        assert_eq!(kept(dir.path(), url, "bia@exemplo.com"), Kept::default());
        remove(dir.path());
        assert!(load(dir.path()).is_none());
    }

    #[test]
    fn the_backups_go_to_the_chosen_google_account_else_the_signed_in_one() {
        let mut credentials = Credentials {
            url: "https://cloud.example.org".to_owned(),
            token: "t".to_owned(),
            email: "ana@empresa.example".to_owned(),
            device: "dev_1".to_owned(),
            key: None,
            drive: None,
            drive_account: None,
        };
        // An e-mail account that never chose: Google's page asks.
        assert_eq!(credentials.backup_account(), None);
        // A Google sign-in that kept the key in its Drive.
        credentials.drive = Some(true);
        assert_eq!(credentials.backup_account(), Some("ana@empresa.example"));
        credentials.drive_account = Some("ana.backup@gmail.example".to_owned());
        assert_eq!(
            credentials.backup_account(),
            Some("ana.backup@gmail.example")
        );
    }

    #[test]
    fn a_broken_file_reads_as_signed_out() {
        let dir = tempfile::tempdir().expect("dir");
        std::fs::write(dir.path().join("cloud.json"), "{not json").expect("write");
        assert!(load(dir.path()).is_none());
    }
}
