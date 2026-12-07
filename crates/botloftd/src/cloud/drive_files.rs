//! The full backups in the app's hidden Drive folder (spec 47.11): listed,
//! sent in pieces Drive can pick up again (a resumable upload), brought back
//! checked against their SHA-256, and deleted. What each one is goes in its
//! `appProperties`, which only this app reads.

use std::path::Path;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{Client, StatusCode, Url};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;

use super::google::GoogleSettings;
use super::{CloudError, Progress};

pub use super::drive_upload::upload;

/// What marks a file of the folder as a full backup.
pub const KIND: &str = "botloft-full";
/// How long a small call may take.
pub(super) const CALL: Duration = Duration::from_secs(30);

/// One backup in the folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    pub id: String,
    pub size: u64,
    pub created: i64,
    pub device: Option<String>,
    pub sha256: Option<String>,
}

/// What goes with a new backup.
pub struct Meta<'a> {
    pub name: &'a str,
    pub device: &'a str,
    pub created: i64,
    pub key_id: &'a str,
    pub sha256: &'a str,
}

/// The computer's name as a backup carries it: Drive takes at most 124
/// bytes for a property's name and value, so it is cut to 60 letters.
pub fn device_label(name: &str) -> String {
    name.chars().take(60).collect()
}

pub(super) fn offline(_: reqwest::Error) -> CloudError {
    CloudError::offline()
}

pub(super) fn failed(what: &str) -> CloudError {
    CloudError::google_failed(&format!("Google Drive {what}"))
}

pub(super) fn address(base: &str, path: &str, pairs: &[(&str, &str)]) -> Result<Url, CloudError> {
    Url::parse_with_params(&format!("{base}{path}"), pairs)
        .map_err(|_| failed("has an address that is not one"))
}

/// A refusal from Drive, as the reason the app words; Google's own reason
/// code goes to the log (it says nothing of the owner).
pub(super) async fn refused(reply: reqwest::Response, what: &str) -> CloudError {
    let status = reply.status();
    let answer: Value = reply.json().await.unwrap_or(Value::Null);
    let reason = answer["error"]["errors"][0]["reason"]
        .as_str()
        .or(answer["error"]["status"].as_str())
        .unwrap_or("none")
        .to_owned();
    tracing::warn!("Google Drive {what}: {status}, reason {reason}");
    match (status, reason.as_str()) {
        (StatusCode::UNAUTHORIZED, _) => CloudError::needs_google(),
        (_, "storageQuotaExceeded" | "quotaExceeded") => CloudError::drive_full(),
        (StatusCode::FORBIDDEN, "insufficientPermissions" | "appNotAuthorizedToFile") => {
            CloudError::no_drive()
        }
        _ => failed(what),
    }
}

/// The full backups in the folder, newest first.
pub async fn list(google: &GoogleSettings, token: &str) -> Result<Vec<Listed>, CloudError> {
    let query =
        format!("appProperties has {{ key='kind' and value='{KIND}' }} and trashed = false");
    let url = address(
        &google.drive_url,
        "/files",
        &[
            ("spaces", "appDataFolder"),
            ("q", &query),
            ("fields", "files(id,size,appProperties)"),
            ("pageSize", "100"),
        ],
    )?;
    let reply = Client::new()
        .get(url)
        .bearer_auth(token)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if !reply.status().is_success() {
        return Err(refused(reply, "did not list the backups").await);
    }
    let answer: Value = reply.json().await.map_err(|_| failed("answered oddly"))?;
    let mut listed: Vec<Listed> = answer["files"]
        .as_array()
        .map(|files| files.iter().filter_map(listed_of).collect())
        .unwrap_or_default();
    listed.sort_by_key(|one| std::cmp::Reverse(one.created));
    Ok(listed)
}

pub(super) fn listed_of(file: &Value) -> Option<Listed> {
    let props = &file["appProperties"];
    let text = |value: &Value| value.as_str().map(str::to_owned);
    Some(Listed {
        id: text(&file["id"])?,
        // Drive gives sizes as text.
        size: file["size"].as_str().and_then(|size| size.parse().ok())?,
        created: props["created"].as_str().and_then(|at| at.parse().ok())?,
        device: text(&props["device"]),
        sha256: text(&props["sha256"]),
    })
}

/// Brings backup `id` to `dest`. With `sha256`, a file that does not match
/// leaves nothing behind.
pub async fn download(
    google: &GoogleSettings,
    token: &str,
    id: &str,
    sha256: Option<&str>,
    dest: &Path,
    progress: Progress,
) -> Result<(), CloudError> {
    let url = address(
        &google.drive_url,
        &format!("/files/{id}"),
        &[("alt", "media")],
    )?;
    let reply = Client::new()
        .get(url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(offline)?;
    if !reply.status().is_success() {
        return Err(refused(reply, "did not hand the backup back").await);
    }
    let total = reply.content_length().unwrap_or(0);
    if let Some(folder) = dest.parent() {
        tokio::fs::create_dir_all(folder)
            .await
            .map_err(|_| failed("could not be saved here"))?;
    }
    let part = dest.with_extension("part");
    let got = write_body(reply, &part, total, progress).await;
    let good = match (&got, sha256) {
        (Ok(got), Some(wanted)) => got == wanted,
        (Ok(_), None) => true,
        (Err(_), _) => false,
    };
    if !good {
        let _ = tokio::fs::remove_file(&part).await;
        return Err(got.err().unwrap_or_else(|| {
            CloudError::google_failed("the backup that came down is not the one that went up")
        }));
    }
    tokio::fs::rename(&part, dest)
        .await
        .map_err(|_| failed("could not be saved here"))
}

async fn write_body(
    reply: reqwest::Response,
    part: &Path,
    total: u64,
    progress: Progress,
) -> Result<String, CloudError> {
    let mut file = tokio::fs::File::create(part)
        .await
        .map_err(|_| failed("could not be saved here"))?;
    let (mut hasher, mut got) = (Sha256::new(), 0u64);
    let mut body = reply.bytes_stream();
    while let Some(chunk) = body.next().await {
        let chunk = chunk.map_err(|_| CloudError::offline())?;
        hasher.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|_| failed("could not be saved here"))?;
        got += chunk.len() as u64;
        progress(got, total.max(got));
    }
    file.flush()
        .await
        .map_err(|_| failed("could not be saved here"))?;
    Ok(hex::encode(hasher.finalize()))
}

/// Deletes backup `id`; one already gone is fine.
pub async fn delete(google: &GoogleSettings, token: &str, id: &str) -> Result<(), CloudError> {
    let url = address(&google.drive_url, &format!("/files/{id}"), &[])?;
    let reply = Client::new()
        .delete(url)
        .bearer_auth(token)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if reply.status().is_success() || reply.status() == StatusCode::NOT_FOUND {
        Ok(())
    } else {
        Err(refused(reply, "did not delete the backup").await)
    }
}
