//! A computer without the copy key asks the account's other computers for it
//! (spec 47.4). It sends a public key of its own; the computer that agrees
//! sends back the copy key sealed to that public key, and the server only
//! passes it on. Both screens show a code made from the public key, so a
//! server that swapped it would be caught by the owner.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::app::AppState;
use crate::error::ApiError;
use crate::key_request_rows::{self as rows, REQUEST_TTL_MS, Status};
use crate::keys::valid_sealed;
use crate::limits::{self, KEY_REQUESTS};
use crate::session::Computer;
use crate::tokens;

#[derive(Deserialize)]
pub struct Ask {
    public_key: String,
}

/// A P-256 public key, uncompressed, in base64 url-safe text.
fn valid_public_key(text: &str) -> bool {
    URL_SAFE_NO_PAD
        .decode(text)
        .ok()
        .is_some_and(|bytes| bytes.len() == 65 && p256::PublicKey::from_sec1_bytes(&bytes).is_ok())
}

/// `POST /v1/keys/requests {public_key}` → `201 {id, expires}`.
pub async fn ask(
    State(state): State<AppState>,
    Computer(who): Computer,
    Json(ask): Json<Ask>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    if !valid_public_key(&ask.public_key) {
        return Err(ApiError::bad_key());
    }
    let now = state.clock.now();
    let device_key = tokens::hash(&who.device_id);
    let taken = state
        .db
        .run(|conn| limits::take(conn, now, &[(&KEY_REQUESTS, &device_key)]))?;
    taken.map_err(ApiError::rate_limited)?;
    let id = format!("krq_{}", &tokens::random()?[..16]);
    let others = state.db.run(|conn| {
        rows::insert(
            conn,
            &id,
            who.account_id,
            &who.device_id,
            &ask.public_key,
            now,
        )?;
        rows::other_computers(conn, who.account_id, &who.device_id)
    })?;
    for device in others {
        state
            .hub
            .send(&device, json!({ "t": "key_request", "id": id }).to_string());
    }
    Ok((
        StatusCode::CREATED,
        Json(json!({ "id": id, "expires": now + REQUEST_TTL_MS })),
    ))
}

/// `GET /v1/keys/requests`: what the account's other computers ask, still
/// waiting.
pub async fn open(
    State(state): State<AppState>,
    Computer(who): Computer,
) -> Result<Json<Value>, ApiError> {
    let now = state.clock.now();
    let open = state
        .db
        .run(|conn| rows::open(conn, who.account_id, &who.device_id, now))?;
    let requests: Vec<Value> = open
        .into_iter()
        .map(|request| {
            json!({
                "id": request.id,
                "device": request.device,
                "device_name": request.device_name,
                "public_key": request.public_key,
                "created": request.created_at,
            })
        })
        .collect();
    Ok(Json(json!({ "requests": requests })))
}

/// `GET /v1/keys/requests/<id>`, by the computer that asked:
/// `{status: "pending" | "refused" | "expired"}` or
/// `{status: "answered", sealed}`, handed out once.
pub async fn status(
    State(state): State<AppState>,
    Computer(who): Computer,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let now = state.clock.now();
    let status = state
        .db
        .run(|conn| rows::take(conn, who.account_id, &who.device_id, &id, now))?;
    Ok(Json(match status {
        Status::Gone => json!({ "status": "expired" }),
        Status::Pending => json!({ "status": "pending" }),
        Status::Refused => json!({ "status": "refused" }),
        Status::Answered(sealed) => json!({ "status": "answered", "sealed": sealed }),
    }))
}

#[derive(Deserialize)]
pub struct Answer {
    sealed: String,
}

/// `POST /v1/keys/requests/<id>/answer {sealed}`, by another computer.
pub async fn answer(
    State(state): State<AppState>,
    Computer(who): Computer,
    Path(id): Path<String>,
    Json(answer): Json<Answer>,
) -> Result<StatusCode, ApiError> {
    if !valid_sealed(&answer.sealed) {
        return Err(ApiError::bad_key());
    }
    settle(&state, &who, &id, Some(&answer.sealed))
}

/// `DELETE /v1/keys/requests/<id>`: the asker gives up, or another computer
/// says no.
pub async fn drop(
    State(state): State<AppState>,
    Computer(who): Computer,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let cancelled = state
        .db
        .run(|conn| rows::cancel(conn, who.account_id, &who.device_id, &id))?;
    if cancelled {
        return Ok(StatusCode::NO_CONTENT);
    }
    settle(&state, &who, &id, None)
}

fn settle(
    state: &AppState,
    who: &crate::devices::Who,
    id: &str,
    sealed: Option<&str>,
) -> Result<StatusCode, ApiError> {
    let now = state.clock.now();
    let asker = state
        .db
        .run(|conn| rows::settle(conn, who.account_id, &who.device_id, id, sealed, now))?;
    let asker = asker.ok_or_else(ApiError::request_gone)?;
    state
        .hub
        .send(&asker, json!({ "t": "key_answer", "id": id }).to_string());
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_real_p256_point_is_a_public_key() {
        let secret = p256::SecretKey::from_slice(&[7u8; 32]).expect("secret");
        let point = secret.public_key().to_sec1_bytes();
        assert!(valid_public_key(&URL_SAFE_NO_PAD.encode(&point)));
        let mut bent = point.to_vec();
        bent[64] ^= 1;
        assert!(!valid_public_key(&URL_SAFE_NO_PAD.encode(&bent)));
        assert!(!valid_public_key(&URL_SAFE_NO_PAD.encode([4u8; 33])));
        assert!(!valid_public_key("not base64!"));
    }
}
