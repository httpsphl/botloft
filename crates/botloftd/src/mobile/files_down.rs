//! The files a phone asks for (spec 28.14): one the owner sent with a
//! message, or one an agent shared. A picture's small version goes inside
//! the sealed answer. The file itself is sealed here with a key of its own
//! and left on the server for that phone only; the key goes in the answer,
//! so the server cannot open the file.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64;
use botloft_core::protocol::{PHONE_FILE_MAX, PhoneFile, PhoneFileRef, ToPhone};
use tokio::sync::Semaphore;

use super::bridge::blocking_result;
use super::seal::SealError;
use super::{Mobile, identity, thumb};
use crate::service::{attachments, files};
use crate::state::Daemon;

/// What the seal of every file from the computer is bound to: not the
/// phone's `botloft-file-1`, so a file cannot pass for one going the other
/// way. One key seals one file only, so the nonce can be the same for all.
const AAD: &[u8] = b"botloft-file-down-1";
const NONCE: [u8; 12] = [0; 12];

/// Files read at once: a chat full of big pictures waits its turn.
static READING: Semaphore = Semaphore::const_new(2);

fn cipher(key: &[u8; 32]) -> Result<Aes256Gcm, SealError> {
    Aes256Gcm::new_from_slice(key).map_err(|_| SealError::Key)
}

/// A file sealed for the phone.
pub fn seal_file(key: &[u8; 32], plain: &[u8]) -> Result<Vec<u8>, SealError> {
    let payload = Payload {
        msg: plain,
        aad: AAD,
    };
    cipher(key)?
        .encrypt(&NONCE.into(), payload)
        .map_err(|_| SealError::Auth)
}

/// The file inside, as the phone opens it (for the tests).
#[cfg(test)]
pub fn open_file(key: &[u8; 32], sealed: &[u8]) -> Result<Vec<u8>, SealError> {
    let payload = Payload {
        msg: sealed,
        aad: AAD,
    };
    cipher(key)?
        .decrypt(&NONCE.into(), payload)
        .map_err(|_| SealError::Auth)
}

/// A file the phone asked for, where it is now.
struct Found {
    path: PathBuf,
    name: String,
    media_type: String,
    size: u64,
}

/// Only what the app itself could open: a file the owner sent, or one of
/// the agent's that `files.read` reads (spec 8.4).
fn find(daemon: &Daemon, file: &PhoneFileRef) -> Option<Found> {
    match file {
        PhoneFileRef::Attachment { attachment_id } => {
            let (attachment, path) = attachments::located(daemon, attachment_id).ok()?;
            let size = std::fs::metadata(&path).ok()?.len();
            Some(Found {
                path,
                name: attachment.name,
                media_type: attachment.media_type,
                size,
            })
        }
        PhoneFileRef::BotFile { bot_id, path } => {
            let (path, size) = files::located(daemon, bot_id, Path::new(path))?;
            let name = path.file_name()?.to_string_lossy().into_owned();
            Some(Found {
                media_type: files::media_type(&name).to_owned(),
                path,
                name,
                size,
            })
        }
    }
}

enum Read {
    Thumb(String),
    Whole {
        name: String,
        media_type: String,
        bytes: Vec<u8>,
    },
}

/// The small picture, or the file's bytes; or why not, in the phone's words.
fn read(daemon: &Daemon, file: &PhoneFileRef, small: bool) -> Result<Read, &'static str> {
    let found = find(daemon, file).ok_or("not_found")?;
    if found.size > PHONE_FILE_MAX {
        return Err("too_big");
    }
    if small && !found.media_type.starts_with("image/") {
        return Err("no_thumb");
    }
    let bytes = std::fs::read(&found.path).map_err(|_| "not_found")?;
    if bytes.len() as u64 > PHONE_FILE_MAX {
        return Err("too_big");
    }
    if small {
        return thumb::thumbnail(&bytes).map(Read::Thumb).ok_or("no_thumb");
    }
    Ok(Read::Whole {
        name: found.name,
        media_type: found.media_type,
        bytes,
    })
}

fn refused(req: u32, reason: &str) -> ToPhone {
    ToPhone::File {
        req,
        ok: false,
        reason: Some(reason.to_owned()),
        thumb: None,
        file: None,
    }
}

/// The answer to `file.get`, once the file is read and, asked for whole,
/// sealed and on the server.
async fn answer(
    daemon: &Arc<Daemon>,
    phone: &str,
    req: u32,
    file: PhoneFileRef,
    small: bool,
) -> ToPhone {
    let Ok(turn) = READING.acquire().await else {
        return refused(req, "failed");
    };
    let read = blocking_result(daemon, move |daemon| read(daemon, &file, small)).await;
    let (name, media_type, bytes) = match read.unwrap_or(Err("failed")) {
        Err(reason) => return refused(req, reason),
        Ok(Read::Thumb(thumb)) => {
            return ToPhone::File {
                req,
                ok: true,
                reason: None,
                thumb: Some(thumb),
                file: None,
            };
        }
        Ok(Read::Whole {
            name,
            media_type,
            bytes,
        }) => (name, media_type, bytes),
    };
    let size = bytes.len() as u64;
    let mut key = [0u8; 32];
    if getrandom::fill(&mut key).is_err() {
        return refused(req, "failed");
    }
    let sealed = tokio::task::spawn_blocking(move || seal_file(&key, &bytes)).await;
    drop(turn);
    let (Ok(Ok(sealed)), Ok((server, credentials))) = (sealed, identity(daemon)) else {
        return refused(req, "failed");
    };
    match server
        .send_phone_file(&credentials.token, phone, sealed)
        .await
    {
        Ok(id) => ToPhone::File {
            req,
            ok: true,
            reason: None,
            thumb: None,
            file: Some(PhoneFile {
                id,
                key: B64.encode(key),
                name,
                media_type,
                size,
            }),
        },
        Err(err) => refused(
            req,
            match err.reason {
                reason @ ("queue_full" | "rate_limited" | "too_big") => reason,
                _ => "failed",
            },
        ),
    }
}

impl Mobile {
    /// `file.get`. The answer goes when it is ready; meanwhile the relay
    /// goes on. At most 30 files and 30 small pictures a minute.
    pub(super) fn file_get(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        req: u32,
        file: PhoneFileRef,
        small: bool,
    ) {
        let kind = if small { "thumb" } else { "file" };
        if !self.within_limit(daemon, format!("{kind}:{phone}")) {
            self.send_to(daemon, phone, &refused(req, "rate_limited"));
            return;
        }
        let (daemon, phone) = (Arc::clone(daemon), phone.to_owned());
        tokio::spawn(async move {
            let answer = answer(&daemon, &phone, req, file, small).await;
            daemon.mobile.send_to(&daemon, &phone, &answer);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_for_the_phone_opens_only_as_one_from_the_computer() {
        let key = [5u8; 32];
        let sealed = seal_file(&key, b"a chart").expect("seal");
        assert_eq!(open_file(&key, &sealed).expect("open"), b"a chart");
        // A file sealed the phone's way does not pass for one of these.
        let other = super::super::files::seal_file(&key, b"a chart").expect("seal");
        assert_eq!(open_file(&key, &other).err(), Some(SealError::Auth));
        assert_eq!(open_file(&[6u8; 32], &sealed).err(), Some(SealError::Auth));
    }
}
