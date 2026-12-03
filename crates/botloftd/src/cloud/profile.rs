//! The account's name and picture (spec 47.6): kept on the server, and a copy
//! here (`<home>\account\`) so the app shows them without the network and
//! the rail has the picture at once.

use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};

use super::client::{CALL, Server};
use super::{Cloud, CloudError};

/// What this computer knows of the profile.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub name: Option<String>,
    pub photo_at: Option<i64>,
}

fn folder(home: &Path) -> PathBuf {
    home.join("account")
}

/// The profile as last seen; nothing seen is empty.
pub fn cached(home: &Path) -> Profile {
    fs::read(folder(home).join("profile.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// The picture as a data URL, if this computer has it.
pub fn photo_url(home: &Path) -> Option<String> {
    let bytes = fs::read(folder(home).join("photo.png")).ok()?;
    Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}

fn save(home: &Path, profile: &Profile, photo: Option<&[u8]>) -> std::io::Result<()> {
    let dir = folder(home);
    fs::create_dir_all(&dir)?;
    match photo {
        Some(bytes) => fs::write(dir.join("photo.png"), bytes)?,
        None if profile.photo_at.is_none() => {
            let _ = fs::remove_file(dir.join("photo.png"));
        }
        None => {}
    }
    fs::write(
        dir.join("profile.json"),
        serde_json::to_vec(profile).map_err(std::io::Error::other)?,
    )
}

/// Forgets the profile: the account left this computer.
pub fn forget(home: &Path) {
    let _ = fs::remove_dir_all(folder(home));
}

impl Server {
    /// `PUT /v1/me/profile {name}`
    pub async fn set_name(&self, token: &str, name: &str) -> Result<(), CloudError> {
        self.send(
            self.http
                .put(self.url("/v1/me/profile"))
                .bearer_auth(token)
                .json(&serde_json::json!({ "name": name }))
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// `PUT /v1/me/photo` with a PNG.
    pub async fn put_photo(&self, token: &str, png: Vec<u8>) -> Result<(), CloudError> {
        self.send(
            self.http
                .put(self.url("/v1/me/photo"))
                .bearer_auth(token)
                .header("content-type", "image/png")
                .body(png)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// `DELETE /v1/me/photo`
    pub async fn delete_photo(&self, token: &str) -> Result<(), CloudError> {
        self.send(
            self.http
                .delete(self.url("/v1/me/photo"))
                .bearer_auth(token)
                .timeout(CALL),
        )
        .await
        .map(|_| ())
    }

    /// `GET /v1/me/photo`: the bytes, or `None` when the account has none.
    pub async fn photo(&self, token: &str) -> Result<Option<Vec<u8>>, CloudError> {
        let reply = self
            .send(
                self.http
                    .get(self.url("/v1/me/photo"))
                    .bearer_auth(token)
                    .timeout(CALL),
            )
            .await;
        match reply {
            Ok(reply) => Ok(Some(
                reply
                    .bytes()
                    .await
                    .map_err(|_| CloudError::offline())?
                    .to_vec(),
            )),
            Err(err) if err.reason == "not_found" => Ok(None),
            Err(err) => Err(err),
        }
    }
}

impl Cloud {
    /// Brings the copy here up to what the server says (`name`, `photo_at`),
    /// fetching the picture only when it changed. True when anything did.
    pub async fn sync_profile(
        &self,
        home: &Path,
        server: &Server,
        token: &str,
        seen: Profile,
    ) -> Result<bool, CloudError> {
        let here = cached(home);
        if here == seen {
            return Ok(false);
        }
        let photo = match seen.photo_at {
            Some(_) if seen.photo_at != here.photo_at => server.photo(token).await?,
            _ => None,
        };
        save(home, &seen, photo.as_deref())
            .map_err(|_| CloudError::other("could not keep the profile here".into()))?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_profile_and_picture_are_kept_and_forgotten() {
        let dir = tempfile::tempdir().expect("dir");
        assert_eq!(cached(dir.path()), Profile::default());
        assert_eq!(photo_url(dir.path()), None);
        let profile = Profile {
            name: Some("Ana".into()),
            photo_at: Some(5),
        };
        save(dir.path(), &profile, Some(b"png")).expect("save");
        assert_eq!(cached(dir.path()), profile);
        assert_eq!(
            photo_url(dir.path()).as_deref(),
            Some("data:image/png;base64,cG5n")
        );
        let none = Profile {
            name: Some("Ana".into()),
            photo_at: None,
        };
        save(dir.path(), &none, None).expect("save");
        assert_eq!(photo_url(dir.path()), None);
        forget(dir.path());
        assert_eq!(cached(dir.path()), Profile::default());
    }
}
