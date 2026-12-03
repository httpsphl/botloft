//! The account's copy key on this computer (spec 47.2, 47.4): made by the
//! first computer, then found in the owner's Drive, or given by the recovery
//! code. The server only ever learns its id.

use std::path::Path;

use super::client::Server;
use super::client_keys::KeySet;
use super::creds::{self, Credentials};
use super::{Cloud, CloudError, drive, recovery};
use crate::backup::copy_key::CopyKey;

/// Where this computer stands with the key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KeyState {
    Ready(CopyKey),
    /// The account has a key this computer does not.
    Missing,
}

/// The access token of a Google sign-in, while it lasts.
pub struct Drive<'a>(pub &'a str);

impl Cloud {
    pub(super) fn signed(&self, secrets: &Path) -> Result<(Server, Credentials), CloudError> {
        let credentials = self
            .credentials(secrets)
            .ok_or_else(CloudError::not_signed_in)?;
        Ok((self.server()?, credentials))
    }

    /// The key on this computer, made if the account has none yet, or found
    /// in the owner's Drive when `drive` is there. A key found is kept in the
    /// Drive too, if it was not.
    pub async fn ensure_key(
        &self,
        secrets: &Path,
        drive: Option<Drive<'_>>,
    ) -> Result<KeyState, CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let me = server.me(&credentials.token, super::client::CALL).await?;
        let local = credentials.copy_key();
        let state = match (me.key_id, local) {
            (Some(id), Some(key)) if key.id() == id => KeyState::Ready(key),
            (None, local) => {
                let key = match local {
                    Some(key) => key,
                    None => {
                        CopyKey::generate().map_err(|err| CloudError::other(err.to_string()))?
                    }
                };
                match server.set_key(&credentials.token, &key.id(), None).await? {
                    KeySet::Done => {
                        keep(secrets, &credentials, &key)?;
                        KeyState::Ready(key)
                    }
                    // Another computer made one at the same moment.
                    KeySet::Taken => KeyState::Missing,
                }
            }
            (Some(id), _) => match &drive {
                Some(Drive(token)) => match drive::read(&self.settings.google, token).await? {
                    Some(key) if key.id() == id => {
                        keep(secrets, &credentials, &key)?;
                        KeyState::Ready(key)
                    }
                    _ => KeyState::Missing,
                },
                None => KeyState::Missing,
            },
        };
        // What the Drive keeps now: the key, or nothing this computer could
        // use (then the key comes another way, and lives outside the Drive).
        match (&state, drive) {
            (KeyState::Ready(key), Some(Drive(token))) => {
                let kept = store_in_drive(self, token, key).await;
                creds::remember_drive(secrets, kept);
            }
            (KeyState::Missing, Some(_)) => creds::remember_drive(secrets, false),
            _ => {}
        }
        Ok(state)
    }

    /// A new recovery code: the key sealed with it goes to the server, and
    /// the code to the owner, once.
    pub async fn new_recovery(&self, secrets: &Path) -> Result<String, CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let key = credentials.copy_key().ok_or_else(CloudError::no_key)?;
        let code =
            recovery::new_code().ok_or_else(|| CloudError::other("no random bytes".into()))?;
        let bytes = recovery::parse(&code).ok_or_else(|| CloudError::other("bad code".into()))?;
        let sealed =
            recovery::seal(&bytes, &key).ok_or_else(|| CloudError::other("seal".into()))?;
        server
            .put_recovery(&credentials.token, &key.id(), &sealed)
            .await?;
        Ok(code)
    }

    /// The key back from the recovery code the owner typed.
    pub async fn use_recovery(&self, secrets: &Path, typed: &str) -> Result<(), CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let code = recovery::parse(typed).ok_or_else(CloudError::wrong_code)?;
        let (key_id, sealed) = server
            .recovery(&credentials.token)
            .await?
            .ok_or_else(CloudError::no_recovery)?;
        let key = recovery::open(&code, &key_id, &sealed).ok_or_else(CloudError::wrong_code)?;
        keep(secrets, &credentials, &key)
    }

    /// Starting over: a new key in place of the account's, whose copies stay
    /// sealed with the old one.
    pub async fn reset_key(&self, secrets: &Path) -> Result<(), CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let me = server.me(&credentials.token, super::client::CALL).await?;
        let key = CopyKey::generate().map_err(|err| CloudError::other(err.to_string()))?;
        match server
            .set_key(&credentials.token, &key.id(), me.key_id.as_deref())
            .await?
        {
            KeySet::Done => keep(secrets, &credentials, &key),
            KeySet::Taken => Err(CloudError::other(
                "the account's key changed meanwhile".into(),
            )),
        }
    }
}

/// Keeps `key` with the sign-in on this computer.
pub(super) fn keep(
    secrets: &Path,
    credentials: &Credentials,
    key: &CopyKey,
) -> Result<(), CloudError> {
    let with_key = Credentials {
        key: Some(key.to_text()),
        ..credentials.clone()
    };
    creds::save(secrets, &with_key)
        .map_err(|_| CloudError::other("could not keep the key on this computer".into()))
}

/// The key in the owner's Drive, so the next computer finds it; a failure
/// here only costs that comfort, so it is noted and passed over.
async fn store_in_drive(cloud: &Cloud, token: &str, key: &CopyKey) -> bool {
    let google = &cloud.settings.google;
    let kept = drive::read(google, token).await;
    if matches!(&kept, Ok(Some(found)) if found == key) {
        return true;
    }
    match drive::write(google, token, key).await {
        Ok(()) => true,
        Err(err) => {
            tracing::warn!(
                "could not keep the copy key in Google Drive: {}",
                err.reason
            );
            false
        }
    }
}
