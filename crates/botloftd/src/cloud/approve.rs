//! Both sides of bringing the copy key from another computer (spec 47.4):
//! this computer asks and waits, or another asks and this one agrees.

use std::path::Path;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;

use super::approve_seal::{code_of, open, seal_for};
use super::client_requests::Answer;
use super::key::keep;
use super::{Cloud, CloudError, transfer};
use crate::backup::copy_key::CopyKey;
use crate::backup::seal::{Lock, open_with};
use crate::mobile::seal::Keypair;

/// This computer's request, while it waits.
pub struct Asking {
    id: String,
    pair: Keypair,
}

/// Where this computer's request stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asked {
    Waiting,
    Ready,
    Refused,
    Expired,
}

/// Another computer's request, as the owner sees it here.
pub struct Request {
    pub id: String,
    pub device_name: String,
    pub code: String,
    pub created: i64,
}

impl Cloud {
    /// Asks the account's other computers for the key: the request's id, the
    /// code both screens show, and when it runs out.
    pub async fn ask_key(&self, secrets: &Path) -> Result<(String, String, i64), CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let pair = Keypair::generate().map_err(|_| CloudError::other("no key pair".into()))?;
        let public = URL_SAFE_NO_PAD.encode(pair.public());
        let (id, expires) = server.ask_key(&credentials.token, &public).await?;
        let code = code_of(pair.public());
        *self.asking() = Some(Asking {
            id: id.clone(),
            pair,
        });
        Ok((id, code, expires))
    }

    /// Looks whether the request was answered; a key that came is checked
    /// and kept.
    pub async fn check_key(&self, secrets: &Path) -> Result<Asked, CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let Some(id) = self.asking().as_ref().map(|asking| asking.id.clone()) else {
            return Ok(Asked::Expired);
        };
        let sealed = match server.key_answer(&credentials.token, &id).await? {
            Answer::Pending => return Ok(Asked::Waiting),
            Answer::Refused => {
                self.asking().take();
                return Ok(Asked::Refused);
            }
            Answer::Expired => {
                self.asking().take();
                return Ok(Asked::Expired);
            }
            Answer::Answered(sealed) => sealed,
        };
        let key = self
            .asking()
            .take()
            .and_then(|asking| open(&asking.pair, &id, &sealed))
            .ok_or_else(|| CloudError::other("the answer did not open".into()))?;
        // The account's key, not one a server could have made up: its id,
        // and the copies it already sealed.
        let me = server.me(&credentials.token, super::client::CALL).await?;
        if me.key_id.as_deref() != Some(key.id().as_str()) {
            return Err(CloudError::wrong_key());
        }
        opens_the_copies(&server, &credentials.token, secrets, &key).await?;
        keep(secrets, &credentials, &key)?;
        Ok(Asked::Ready)
    }

    /// Gives up on this computer's request.
    pub async fn cancel_ask(&self, secrets: &Path) -> Result<(), CloudError> {
        let Some(asking) = self.asking().take() else {
            return Ok(());
        };
        let (server, credentials) = self.signed(secrets)?;
        server
            .drop_key_request(&credentials.token, &asking.id)
            .await
    }

    /// What the account's other computers ask, with the code each shows.
    pub async fn key_requests(&self, secrets: &Path) -> Result<Vec<Request>, CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let waiting = server.key_requests(&credentials.token).await?;
        Ok(waiting
            .into_iter()
            .filter_map(|request| {
                let public = URL_SAFE_NO_PAD.decode(&request.public_key).ok()?;
                Some(Request {
                    id: request.id,
                    device_name: request.device_name,
                    code: code_of(&public),
                    created: request.created,
                })
            })
            .collect())
    }

    /// The owner agreed: the key goes to the computer that asked, sealed to
    /// its public key.
    pub async fn approve_key(&self, secrets: &Path, id: &str) -> Result<(), CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        let key = credentials.copy_key().ok_or_else(CloudError::no_key)?;
        let waiting = server.key_requests(&credentials.token).await?;
        let request = waiting
            .iter()
            .find(|request| request.id == id)
            .ok_or_else(|| CloudError::from_server("request_expired", String::new()))?;
        let public = URL_SAFE_NO_PAD
            .decode(&request.public_key)
            .map_err(|_| CloudError::from_server("bad_key", String::new()))?;
        let sealed = seal_for(&public, id, &key)
            .ok_or_else(|| CloudError::from_server("bad_key", String::new()))?;
        server.answer_key(&credentials.token, id, &sealed).await
    }

    /// "That was not me": the request is refused.
    pub async fn refuse_key(&self, secrets: &Path, id: &str) -> Result<(), CloudError> {
        let (server, credentials) = self.signed(secrets)?;
        server.drop_key_request(&credentials.token, id).await
    }

    fn asking(&self) -> std::sync::MutexGuard<'_, Option<Asking>> {
        self.asking
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// The newest copy the account says `key` sealed must open with it; an
/// account with no such copy has nothing to check against.
async fn opens_the_copies(
    server: &super::Server,
    token: &str,
    secrets: &Path,
    key: &CopyKey,
) -> Result<(), CloudError> {
    let copies = server.copies(token).await?;
    let Some(copy) = copies
        .iter()
        .find(|copy| copy.key_id.as_deref() == Some(key.id().as_str()))
    else {
        return Ok(());
    };
    let file = secrets
        .parent()
        .unwrap_or(secrets)
        .join("key-check.botloft");
    let quiet: transfer::Progress = std::sync::Arc::new(|_, _| {});
    transfer::download(server, token, &copy.id, &file, quiet).await?;
    let opened = std::fs::File::open(&file)
        .map_err(|err| CloudError::other(err.to_string()))
        .and_then(|mut sealed| {
            open_with(&mut sealed, &mut std::io::sink(), Lock::Key(key))
                .map_err(|_| CloudError::wrong_key())
        });
    let _ = std::fs::remove_file(&file);
    opened
}
