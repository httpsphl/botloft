//! `POST /v1/login/google` (spec 47.3): the ID token the app got from Google
//! becomes a device of the account, born here the first time.

use std::net::SocketAddr;

use axum::Json;
use axum::extract::{ConnectInfo, Extension, State};
use axum::http::HeaderMap;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::app::AppState;
use crate::error::ApiError;
use crate::limits::{self, PER_ADDRESS};
use crate::login::{clean_device, client_address};
use crate::{google, identities, tokens};

#[derive(Deserialize)]
pub struct GoogleAsk {
    id_token: String,
    #[serde(default)]
    device_name: String,
}

pub async fn sign_in(
    State(state): State<AppState>,
    headers: HeaderMap,
    connection: Option<Extension<ConnectInfo<SocketAddr>>>,
    Json(ask): Json<GoogleAsk>,
) -> Result<Json<Value>, ApiError> {
    let config = state
        .config
        .google
        .as_ref()
        .ok_or_else(ApiError::no_google)?;
    let address = client_address(&state, &headers, connection.map(|Extension(info)| info));
    let (address_key, now) = (tokens::hash(&address), state.clock.now());
    let taken = state
        .db
        .run(|conn| limits::take(conn, now, &[(&PER_ADDRESS, &address_key)]))?;
    taken.map_err(ApiError::rate_limited)?;

    let user = google::check(&state, config, &ask.id_token).await?;
    let device_name = clean_device(&ask.device_name);
    let (token, device) = (
        tokens::random()?,
        format!("dev_{}", &tokens::random()?[..16]),
    );
    let token_hash = tokens::hash(&token);
    let joined = state
        .db
        .run(|conn| identities::join(conn, &user, (&device, &device_name), &token_hash, now))?;
    Ok(Json(json!({
        "status": "approved",
        "token": token,
        "device": device,
        "email": joined.email,
        "created": joined.created,
    })))
}
