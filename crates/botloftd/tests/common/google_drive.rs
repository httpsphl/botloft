//! The full backups of the app's hidden Drive folder (spec 47.11), as the
//! stand-in Google keeps them: an upload in pieces that answers each one with
//! 308 and where it stands, the list by `appProperties`, the file, and
//! deleting it.

use std::collections::HashMap;

use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};

/// One full backup in the folder.
#[derive(Clone)]
pub struct FullFile {
    pub id: String,
    pub props: Value,
    pub content: Vec<u8>,
}

/// An upload under way.
#[derive(Clone)]
struct Session {
    about: Value,
    size: u64,
    got: Vec<u8>,
}

#[derive(Clone, Default)]
pub struct Full {
    /// The stand-in's own address, for the upload's session address.
    pub base: String,
    pub files: Vec<FullFile>,
    sessions: Vec<Session>,
    made: u32,
    /// Pieces taken, every upload together.
    pub pieces: u32,
}

/// A list asks for the full backups, not for the copy key's file.
pub fn wants_full(query: &HashMap<String, String>) -> bool {
    query
        .get("q")
        .is_some_and(|q| q.contains("'kind'") && q.contains("botloft-full"))
}

impl Full {
    pub fn add(&mut self, device: &str, created: i64, content: &[u8]) -> String {
        self.made += 1;
        let id = format!("full-{}", self.made);
        self.files.push(FullFile {
            id: id.clone(),
            props: json!({ "kind": "botloft-full", "device": device, "created": created.to_string() }),
            content: content.to_vec(),
        });
        id
    }

    fn about(file: &FullFile) -> Value {
        json!({ "id": file.id, "size": file.content.len().to_string(), "appProperties": file.props })
    }

    /// `GET /drive/files?q=appProperties has {…}`
    pub fn list(&self) -> Response {
        let files: Vec<Value> = self.files.iter().map(Self::about).collect();
        axum::Json(json!({ "files": files })).into_response()
    }

    pub fn read(&self, id: &str) -> Option<Vec<u8>> {
        let file = self.files.iter().find(|file| file.id == id)?;
        Some(file.content.clone())
    }

    pub fn delete(&mut self, id: &str) -> StatusCode {
        let before = self.files.len();
        self.files.retain(|file| file.id != id);
        if self.files.len() < before {
            StatusCode::NO_CONTENT
        } else {
            StatusCode::NOT_FOUND
        }
    }

    /// `POST /upload/files?uploadType=resumable`: the session's address
    /// comes back in `Location`.
    pub fn start(&mut self, headers: &HeaderMap, body: &str) -> Response {
        let about: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let size = headers
            .get("x-upload-content-length")
            .and_then(|value| value.to_str().ok())
            .and_then(|size| size.parse().ok());
        let (true, Some(size)) = (about["parents"][0] == "appDataFolder", size) else {
            return StatusCode::BAD_REQUEST.into_response();
        };
        self.sessions.push(Session {
            about,
            size,
            got: Vec::new(),
        });
        let at = format!("{}/upload/session/{}", self.base, self.sessions.len() - 1);
        (StatusCode::OK, [("location", at)]).into_response()
    }

    /// `PUT /upload/session/<n>` with `Content-Range: bytes a-b/size`, or
    /// `bytes */size` to ask where it stands.
    pub fn piece(&mut self, n: usize, headers: &HeaderMap, body: &[u8]) -> Response {
        let Some(session) = self.sessions.get_mut(n) else {
            return StatusCode::NOT_FOUND.into_response();
        };
        let range = headers
            .get("content-range")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .trim_start_matches("bytes ")
            .to_owned();
        let (span, total) = range.split_once('/').unwrap_or(("", ""));
        if total.parse::<u64>().ok() != Some(session.size) {
            return StatusCode::BAD_REQUEST.into_response();
        }
        if span != "*" {
            let first = span
                .split('-')
                .next()
                .and_then(|at| at.parse::<usize>().ok());
            if first != Some(session.got.len()) {
                return StatusCode::BAD_REQUEST.into_response();
            }
            session.got.extend_from_slice(body);
            self.pieces += 1;
        }
        if session.got.len() as u64 == session.size {
            let session = session.clone();
            self.made += 1;
            let file = FullFile {
                id: format!("full-{}", self.made),
                props: session.about["appProperties"].clone(),
                content: session.got,
            };
            let about = Self::about(&file);
            self.files.push(file);
            return axum::Json(about).into_response();
        }
        let status = StatusCode::from_u16(308).expect("308");
        match session.got.len() {
            0 => status.into_response(),
            got => (status, [("range", format!("bytes=0-{}", got - 1))]).into_response(),
        }
    }
}
