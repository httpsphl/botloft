//! The copy key of an account (spec 47.2), which the server never holds. It
//! keeps only the key's id, so two computers never seal with different keys,
//! and the key sealed with the recovery code, which only the owner has.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::app::AppState;
use crate::error::ApiError;
use crate::session::Computer;

/// The longest sealed thing the server keeps for an account (the key sealed
/// with the recovery code, or for another computer), as base64 url-safe text.
pub const MAX_SEALED: usize = 512;

/// A key id: 16 lowercase hexadecimal characters (8 bytes of its SHA-256).
pub fn valid_key_id(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Sealed bytes as they travel: base64 url-safe, not empty, not too long.
pub fn valid_sealed(text: &str) -> bool {
    !text.is_empty() && text.len() <= MAX_SEALED && URL_SAFE_NO_PAD.decode(text).is_ok()
}

#[derive(Deserialize)]
pub struct SetKey {
    key_id: String,
    /// The id the account has now, to put a new key in its place (starting
    /// over: the old copies stay sealed with the old key).
    #[serde(default)]
    replace: Option<String>,
}

/// What setting the key ended in.
enum Set {
    Done,
    Taken,
}

fn set_key(
    conn: &mut Connection,
    account_id: i64,
    key_id: &str,
    replace: Option<&str>,
) -> rusqlite::Result<Set> {
    let tx = conn.transaction()?;
    let current: Option<String> = tx.query_row(
        "SELECT key_id FROM accounts WHERE id = ?1",
        [account_id],
        |row| row.get(0),
    )?;
    let outcome = match current.as_deref() {
        None => {
            tx.execute(
                "UPDATE accounts SET key_id = ?1 WHERE id = ?2",
                params![key_id, account_id],
            )?;
            Set::Done
        }
        Some(now) if now == key_id => Set::Done,
        Some(now) if replace == Some(now) => {
            // The recovery code sealed the old key, and the requests wait for
            // it: neither means anything now.
            tx.execute(
                "UPDATE accounts SET key_id = ?1, recovery = NULL, recovery_at = NULL \
                 WHERE id = ?2",
                params![key_id, account_id],
            )?;
            tx.execute(
                "DELETE FROM key_requests WHERE account_id = ?1",
                [account_id],
            )?;
            Set::Done
        }
        Some(_) => Set::Taken,
    };
    tx.commit()?;
    Ok(outcome)
}

/// `PUT /v1/keys {key_id, replace?}`: the first computer names the key; the
/// same id again is fine; another id only with `replace` set to the current
/// one (`409` `key_exists` otherwise).
pub async fn set(
    State(state): State<AppState>,
    Computer(who): Computer,
    Json(body): Json<SetKey>,
) -> Result<Json<Value>, ApiError> {
    let replace_ok = body.replace.as_deref().is_none_or(valid_key_id);
    if !valid_key_id(&body.key_id) || !replace_ok {
        return Err(ApiError::bad_key());
    }
    let outcome = state
        .db
        .run(|conn| set_key(conn, who.account_id, &body.key_id, body.replace.as_deref()))?;
    match outcome {
        Set::Done => Ok(Json(json!({ "key_id": body.key_id }))),
        Set::Taken => Err(ApiError::key_exists()),
    }
}

#[derive(Deserialize)]
pub struct Recovery {
    key_id: String,
    sealed: String,
}

/// `PUT /v1/keys/recovery {key_id, sealed}`: the key sealed with the recovery
/// code, for the account's key and no other (`409` `key_changed`).
pub async fn set_recovery(
    State(state): State<AppState>,
    Computer(who): Computer,
    Json(body): Json<Recovery>,
) -> Result<StatusCode, ApiError> {
    if !valid_key_id(&body.key_id) || !valid_sealed(&body.sealed) {
        return Err(ApiError::bad_key());
    }
    let now = state.clock.now();
    let changed = state.db.run(|conn| {
        conn.execute(
            "UPDATE accounts SET recovery = ?1, recovery_at = ?2 WHERE id = ?3 AND key_id = ?4",
            params![body.sealed, now, who.account_id, body.key_id],
        )
    })?;
    if changed == 0 {
        return Err(ApiError::key_changed());
    }
    Ok(StatusCode::NO_CONTENT)
}

/// `GET /v1/keys/recovery`: `{key_id, sealed, created}`, or `404`. Only the
/// recovery code opens it.
pub async fn recovery(
    State(state): State<AppState>,
    Computer(who): Computer,
) -> Result<Json<Value>, ApiError> {
    let found: Option<(String, String, i64)> = state.db.run(|conn| {
        conn.query_row(
            "SELECT key_id, recovery, recovery_at FROM accounts \
             WHERE id = ?1 AND recovery IS NOT NULL AND key_id IS NOT NULL",
            [who.account_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
    })?;
    let (key_id, sealed, created) = found.ok_or_else(ApiError::not_found)?;
    Ok(Json(
        json!({ "key_id": key_id, "sealed": sealed, "created": created }),
    ))
}

/// `DELETE /v1/keys/recovery`
pub async fn clear_recovery(
    State(state): State<AppState>,
    Computer(who): Computer,
) -> Result<StatusCode, ApiError> {
    state.db.run(|conn| {
        conn.execute(
            "UPDATE accounts SET recovery = NULL, recovery_at = NULL WHERE id = ?1",
            [who.account_id],
        )
    })?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_id_is_sixteen_hex_characters() {
        assert!(valid_key_id("0123456789abcdef"));
        assert!(!valid_key_id("0123456789ABCDEF"));
        assert!(!valid_key_id("0123456789abcde"));
        assert!(!valid_key_id("0123456789abcdeg"));
    }

    #[test]
    fn sealed_text_is_base64_and_short() {
        assert!(valid_sealed("AAEC"));
        assert!(!valid_sealed(""));
        assert!(!valid_sealed("not base64!"));
        assert!(!valid_sealed(&"A".repeat(MAX_SEALED + 4)));
    }
}
