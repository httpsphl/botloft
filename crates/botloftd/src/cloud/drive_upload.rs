//! Sending a full backup to the Drive in pieces it can pick up again (a
//! resumable upload, spec 47.11): a piece the network dropped is sent again
//! from where Drive says it stands.

use std::io::SeekFrom;
use std::path::Path;
use std::time::Duration;

use reqwest::Client;
use reqwest::header::{CONTENT_LENGTH, CONTENT_RANGE, LOCATION, RANGE};
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncSeekExt};

use super::drive_files::{CALL, KIND, Listed, Meta, address, failed, listed_of, offline, refused};
use super::google::GoogleSettings;
use super::{CloudError, Progress};

/// A piece of an upload: Drive wants multiples of 256 KiB.
const PIECE: u64 = 8 * 1024 * 1024;
/// How long one piece may take.
const PIECE_WAIT: Duration = Duration::from_secs(300);
/// Tries for a piece the network dropped.
const TRIES: u32 = 4;

/// Sends the backup at `path`, in pieces, telling `progress` as they go.
pub async fn upload(
    google: &GoogleSettings,
    token: &str,
    path: &Path,
    meta: Meta<'_>,
    progress: Progress,
) -> Result<Listed, CloudError> {
    let size = tokio::fs::metadata(path)
        .await
        .map_err(|_| failed("could not read the backup to send"))?
        .len();
    // Drive answers each piece with 308, which is no redirect here.
    let http = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| failed("could not be reached"))?;
    let created = meta.created.to_string();
    // Drive takes at most 124 bytes for a property's name and value.
    let device: String = meta.device.chars().take(60).collect();
    let about = json!({
        "name": meta.name,
        "parents": ["appDataFolder"],
        "appProperties": {
            "kind": KIND,
            "device": device,
            "created": created,
            "key": meta.key_id,
            "sha256": meta.sha256,
        },
    });
    let start = address(
        &google.upload_url,
        "/files",
        &[
            ("uploadType", "resumable"),
            ("fields", "id,size,appProperties"),
        ],
    )?;
    let reply = http
        .post(start)
        .bearer_auth(token)
        .header("x-upload-content-type", "application/octet-stream")
        .header("x-upload-content-length", size)
        .json(&about)
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    if !reply.status().is_success() {
        return Err(refused(reply, "did not start the upload").await);
    }
    let session = reply
        .headers()
        .get(LOCATION)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
        .ok_or_else(|| failed("gave no address to send to"))?;
    let mut file = tokio::fs::File::open(path)
        .await
        .map_err(|_| failed("could not read the backup to send"))?;
    let mut offset = 0u64;
    let mut tries = 0u32;
    loop {
        let end = (offset + PIECE).min(size);
        let sent = send_piece(&http, &session, token, &mut file, offset, end, size).await;
        let step = match sent {
            Ok(step) => step,
            Err(err) if err.reason == "offline" && tries + 1 < TRIES => {
                tries += 1;
                tokio::time::sleep(Duration::from_secs(2u64.pow(tries))).await;
                // Where Drive stands, after a piece that may or may not have arrived.
                ask_where(&http, &session, token, size).await?
            }
            Err(err) => return Err(err),
        };
        match step {
            Step::Done(file) => {
                progress(size, size);
                return listed_of(&file).ok_or_else(|| failed("answered oddly"));
            }
            Step::Next(next) => {
                if next > offset {
                    tries = 0;
                }
                offset = next;
                progress(offset, size);
            }
        }
    }
}

/// Where an upload stands after a piece.
enum Step {
    Next(u64),
    Done(Value),
}

/// The byte after the last one Drive has, from its `Range: bytes=0-N`.
fn next_of(reply: &reqwest::Response) -> u64 {
    reply
        .headers()
        .get(RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(|range| range.rsplit('-').next())
        .and_then(|last| last.parse::<u64>().ok())
        .map_or(0, |last| last + 1)
}

async fn step_of(reply: reqwest::Response, what: &str) -> Result<Step, CloudError> {
    match reply.status().as_u16() {
        308 => Ok(Step::Next(next_of(&reply))),
        200 | 201 => Ok(Step::Done(
            reply.json().await.map_err(|_| failed("answered oddly"))?,
        )),
        _ => Err(refused(reply, what).await),
    }
}

async fn send_piece(
    http: &Client,
    session: &str,
    token: &str,
    file: &mut tokio::fs::File,
    offset: u64,
    end: u64,
    size: u64,
) -> Result<Step, CloudError> {
    let mut piece = vec![0u8; usize::try_from(end - offset).unwrap_or(0)];
    file.seek(SeekFrom::Start(offset))
        .await
        .map_err(|_| failed("could not read the backup to send"))?;
    file.read_exact(&mut piece)
        .await
        .map_err(|_| failed("could not read the backup to send"))?;
    let reply = http
        .put(session)
        .bearer_auth(token)
        .header(CONTENT_LENGTH, piece.len())
        .header(CONTENT_RANGE, format!("bytes {offset}-{}/{size}", end - 1))
        .body(piece)
        .timeout(PIECE_WAIT)
        .send()
        .await
        .map_err(offline)?;
    step_of(reply, "did not take a piece of the backup").await
}

async fn ask_where(
    http: &Client,
    session: &str,
    token: &str,
    size: u64,
) -> Result<Step, CloudError> {
    let reply = http
        .put(session)
        .bearer_auth(token)
        .header(CONTENT_LENGTH, 0)
        .header(CONTENT_RANGE, format!("bytes */{size}"))
        .timeout(CALL)
        .send()
        .await
        .map_err(offline)?;
    step_of(reply, "did not say how much it has").await
}
