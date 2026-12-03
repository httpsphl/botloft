//! The account's name and picture (spec 47.6): what the app shows at the foot
//! of the rail and the owner changes in Settings. Not sealed: it is a profile,
//! seen by the account's own devices only.

use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS};
use axum::response::{IntoResponse, Response};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;

use crate::app::AppState;
use crate::error::ApiError;
use crate::identities;
use crate::session::{Authed, Computer};

/// The biggest picture taken; the app sends a 256 px PNG, far smaller.
pub const MAX_PHOTO: usize = 512 * 1024;
/// The longest name kept, in characters.
const MAX_NAME: usize = 60;

/// What `GET /v1/me` adds about the account.
pub struct Profile {
    pub name: Option<String>,
    pub photo_at: Option<i64>,
    pub key_id: Option<String>,
    pub recovery: bool,
    pub google: bool,
}

pub fn read(conn: &Connection, account_id: i64) -> rusqlite::Result<Profile> {
    let (name, photo_at, key_id, recovery) = conn.query_row(
        "SELECT name, photo_at, key_id, recovery IS NOT NULL FROM accounts WHERE id = ?1",
        [account_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    )?;
    Ok(Profile {
        name,
        photo_at,
        key_id,
        recovery,
        google: identities::has_google(conn, account_id)?,
    })
}

/// A name as it is kept: printable, trimmed, at most 60 characters; nothing
/// left is no name.
pub fn clean_name(raw: &str) -> Option<String> {
    let kept: String = raw
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_NAME)
        .collect();
    let kept = kept.trim();
    (!kept.is_empty()).then(|| kept.to_owned())
}

#[derive(Deserialize)]
pub struct NameBody {
    #[serde(default)]
    name: String,
}

/// `PUT /v1/me/profile {name}`; an empty name clears it.
pub async fn set_name(
    State(state): State<AppState>,
    Computer(who): Computer,
    Json(body): Json<NameBody>,
) -> Result<StatusCode, ApiError> {
    let name = clean_name(&body.name);
    state.db.run(|conn| {
        conn.execute(
            "UPDATE accounts SET name = ?1 WHERE id = ?2",
            params![name, who.account_id],
        )
    })?;
    Ok(StatusCode::NO_CONTENT)
}

/// `GET /v1/me/photo`
pub async fn photo(
    State(state): State<AppState>,
    Authed(who): Authed,
) -> Result<Response, ApiError> {
    let found: Option<(Vec<u8>, String)> = state.db.run(|conn| {
        conn.query_row(
            "SELECT photo, photo_type FROM accounts WHERE id = ?1 AND photo IS NOT NULL",
            [who.account_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
    })?;
    let (bytes, kind) = found.ok_or_else(ApiError::not_found)?;
    Ok((
        [
            (CONTENT_TYPE, kind),
            (CACHE_CONTROL, "private, no-cache".to_owned()),
            (X_CONTENT_TYPE_OPTIONS, "nosniff".to_owned()),
        ],
        bytes,
    )
        .into_response())
}

/// What a picture is, by its first bytes; anything else is refused.
fn kind_of(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.len() > 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

/// `PUT /v1/me/photo`: the bytes of a PNG, JPEG or WebP picture.
pub async fn set_photo(
    State(state): State<AppState>,
    Computer(who): Computer,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    if body.len() > MAX_PHOTO {
        return Err(ApiError::photo_too_big());
    }
    let kind = kind_of(&body).ok_or_else(ApiError::bad_photo)?;
    let now = state.clock.now();
    state.db.run(|conn| {
        conn.execute(
            "UPDATE accounts SET photo = ?1, photo_type = ?2, photo_at = ?3 WHERE id = ?4",
            params![body.as_ref(), kind, now, who.account_id],
        )
    })?;
    Ok(StatusCode::NO_CONTENT)
}

/// `DELETE /v1/me/photo`
pub async fn clear_photo(
    State(state): State<AppState>,
    Computer(who): Computer,
) -> Result<StatusCode, ApiError> {
    state.db.run(|conn| {
        conn.execute(
            "UPDATE accounts SET photo = NULL, photo_type = NULL, photo_at = NULL WHERE id = ?1",
            [who.account_id],
        )
    })?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_printable_trimmed_and_short() {
        assert_eq!(clean_name("  Ana\u{7} Lima "), Some("Ana Lima".into()));
        assert_eq!(clean_name(" \n "), None);
        assert_eq!(clean_name(&"a".repeat(80)).map(|n| n.len()), Some(60));
    }

    #[test]
    fn a_picture_is_known_by_its_first_bytes() {
        assert_eq!(kind_of(b"\x89PNG\r\n\x1a\n...."), Some("image/png"));
        assert_eq!(kind_of(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(kind_of(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(kind_of(b"<svg xmlns=..."), None);
        assert_eq!(kind_of(b""), None);
    }
}
