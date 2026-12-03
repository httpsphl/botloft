//! The copy key in the owner's own Google Drive (spec 47.4): one small file in
//! the app's hidden folder (`appDataFolder`), read and written with the access
//! token of the Google sign-in, which is never kept.

use reqwest::{Client, Url};
use serde_json::{Value, json};

use super::CloudError;
use super::client::CALL;
use super::google::GoogleSettings;
use crate::backup::copy_key::CopyKey;

pub const FILE_NAME: &str = "botloft-copy-key.json";
const BOUNDARY: &str = "botloft-key-boundary";

fn offline(_: reqwest::Error) -> CloudError {
    CloudError::offline()
}

fn failed(what: &str) -> CloudError {
    CloudError::google_failed(&format!("Google Drive {what}"))
}

/// Whether the owner let Botloft use the app's Drive folder: Google's page
/// lets them untick it. An answer without the list (an older Google, the
/// tests' one) is taken as yes, and Drive itself says no if it was not.
pub fn granted(scope: Option<&str>) -> bool {
    let granted = scope.is_none_or(|scope| {
        scope
            .split_whitespace()
            .any(|one| one == "https://www.googleapis.com/auth/drive.appdata")
    });
    if !granted {
        tracing::info!("the Google sign-in came without access to the app's Drive folder");
    }
    granted
}

/// A refusal from Drive, with its status and Google's reason in the log
/// (codes such as `insufficientPermissions` or `accessNotConfigured`, which
/// say nothing of the owner).
async fn refused(reply: reqwest::Response, what: &str) -> CloudError {
    let status = reply.status();
    let answer: Value = reply.json().await.unwrap_or(Value::Null);
    let reason = answer["error"]["errors"][0]["reason"]
        .as_str()
        .or(answer["error"]["status"].as_str())
        .unwrap_or("none");
    tracing::warn!("Google Drive {what}: {status}, reason {reason}");
    failed(what)
}

/// `base` and `path` with `pairs` in the query.
fn address(base: &str, path: &str, pairs: &[(&str, &str)]) -> Result<Url, CloudError> {
    Url::parse_with_params(&format!("{base}{path}"), pairs)
        .map_err(|_| failed("has an address that is not one"))
}

/// The id of the key's file, if there is one.
async fn find(
    google: &GoogleSettings,
    http: &Client,
    token: &str,
) -> Result<Option<String>, CloudError> {
    let query = format!("name = '{FILE_NAME}'");
    let url = address(
        &google.drive_url,
        "/files",
        &[
            ("spaces", "appDataFolder"),
            ("q", &query),
            ("fields", "files(id)"),
        ],
    )?;
    let reply = http
        .get(url)
        .bearer_auth(token)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if !reply.status().is_success() {
        return Err(refused(reply, "did not list the app's folder").await);
    }
    let listed: Value = reply.json().await.map_err(|_| failed("answered oddly"))?;
    Ok(listed["files"][0]["id"].as_str().map(str::to_owned))
}

/// The key kept in the owner's Drive, if any.
pub async fn read(google: &GoogleSettings, token: &str) -> Result<Option<CopyKey>, CloudError> {
    let http = Client::new();
    let Some(id) = find(google, &http, token).await? else {
        return Ok(None);
    };
    let url = address(
        &google.drive_url,
        &format!("/files/{id}"),
        &[("alt", "media")],
    )?;
    let reply = http
        .get(url)
        .bearer_auth(token)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if !reply.status().is_success() {
        return Err(refused(reply, "did not hand the key back").await);
    }
    let kept: Value = reply.json().await.map_err(|_| failed("answered oddly"))?;
    let key = kept["key"].as_str().and_then(CopyKey::from_text);
    Ok(key.filter(|key| kept["key_id"].as_str() == Some(key.id().as_str())))
}

/// Keeps `key` in the owner's Drive, in place of what was there.
pub async fn write(google: &GoogleSettings, token: &str, key: &CopyKey) -> Result<(), CloudError> {
    let http = Client::new();
    let content = json!({ "v": 1, "key_id": key.id(), "key": key.to_text() }).to_string();
    let request = match find(google, &http, token).await? {
        Some(id) => http
            .patch(address(
                &google.upload_url,
                &format!("/files/{id}"),
                &[("uploadType", "media")],
            )?)
            .header("content-type", "application/json")
            .body(content),
        None => {
            let meta = json!({ "name": FILE_NAME, "parents": ["appDataFolder"] });
            let body = format!(
                "--{BOUNDARY}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n\
                 --{BOUNDARY}\r\ncontent-type: application/json\r\n\r\n{content}\r\n--{BOUNDARY}--\r\n"
            );
            http.post(address(
                &google.upload_url,
                "/files",
                &[("uploadType", "multipart")],
            )?)
            .header(
                "content-type",
                format!("multipart/related; boundary={BOUNDARY}"),
            )
            .body(body)
        }
    };
    let reply = request
        .bearer_auth(token)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if reply.status().is_success() {
        Ok(())
    } else {
        Err(refused(reply, "did not keep the key").await)
    }
}

#[cfg(test)]
mod tests {
    use super::granted;

    #[test]
    fn the_drive_folder_is_used_only_when_the_owner_granted_it() {
        let all = "openid https://www.googleapis.com/auth/userinfo.email \
                   https://www.googleapis.com/auth/drive.appdata";
        assert!(granted(Some(all)));
        assert!(!granted(Some(
            "openid https://www.googleapis.com/auth/userinfo.email"
        )));
        assert!(granted(None), "no list: Drive itself decides");
    }
}
