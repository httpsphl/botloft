//! The files between a phone and its computer (spec 28.14): one side puts
//! the sealed bytes here, the other takes them, and they go. A phone sends
//! only to its computer; a computer sends to one of its phones, named in
//! `x-botloft-to`. The key that opens a file travels inside the relay, where
//! the server cannot read it.

use axum::Json;
use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::header::{CONTENT_LENGTH, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::Response;
use serde_json::{Value, json};

use crate::app::AppState;
use crate::devices::{Kind, Who};
use crate::error::ApiError;
use crate::file_rows::{self, Dir, NewFile, Taker, blob_key};
use crate::session::Authed;
use crate::{accounts, limits, relay_rows, tokens, upload};

/// The biggest file: 20 MiB, and the 16 bytes of the seal's tag.
pub const MAX_FILE: u64 = (20 << 20) + 16;

/// Which way a file from `who` goes, and between which phone and computer.
struct Route {
    dir: Dir,
    phone: String,
    computer: String,
}

fn route(who: &Who, headers: &HeaderMap) -> Result<Route, ApiError> {
    match who.kind {
        Kind::Phone => Ok(Route {
            dir: Dir::Up,
            phone: who.device_id.clone(),
            computer: who.peer.clone().ok_or_else(ApiError::wrong_device)?,
        }),
        Kind::Computer => Ok(Route {
            dir: Dir::Down,
            phone: upload::header_text(headers, "x-botloft-to")
                .ok_or_else(ApiError::wrong_device)?
                .to_owned(),
            computer: who.device_id.clone(),
        }),
    }
}

/// The side `who` takes files as.
fn taker(who: &Who) -> Taker<'_> {
    match who.kind {
        Kind::Computer => Taker::Computer(&who.device_id),
        Kind::Phone => Taker::Phone(&who.device_id),
    }
}

/// `PUT /v1/files`
pub async fn put(
    State(state): State<AppState>,
    Authed(who): Authed,
    headers: HeaderMap,
    body: Body,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let (declared, wanted) = upload::declared(&headers)?;
    if declared > MAX_FILE {
        return Err(ApiError::file_too_big());
    }
    let route = route(&who, &headers)?;
    // What ran out makes room first.
    sweep(&state).await;
    let now = state.clock.now();
    let limit_key = tokens::hash(&who.device_id);
    let rule = match route.dir {
        Dir::Up => &limits::PHONE_FILES,
        Dir::Down => &limits::COMPUTER_FILES,
    };
    let allowed = state.db.run(|conn| {
        // A computer sends only to a phone connected with it.
        if route.dir == Dir::Down && !relay_rows::is_phone_of(conn, &route.phone, &route.computer)?
        {
            return Ok(Err(Refused::NotTheirs));
        }
        if !file_rows::has_room(conn, &route.phone, route.dir, now)? {
            return Ok(Err(Refused::Full));
        }
        Ok(limits::take(conn, now, &[(rule, &limit_key)])?.map_err(Refused::Wait))
    })?;
    match allowed {
        Ok(()) => {}
        Err(Refused::NotTheirs) => return Err(ApiError::wrong_device()),
        Err(Refused::Full) => {
            return Err(match route.dir {
                Dir::Up => ApiError::files_waiting(),
                Dir::Down => ApiError::phone_files_waiting(),
            });
        }
        Err(Refused::Wait(wait)) => return Err(ApiError::rate_limited(wait)),
    }

    let temp = upload::receive(&state, body, declared, &wanted).await?;
    let id = format!("fil_{}", &tokens::random()?[..16]);
    let key = blob_key(who.account_id, &id);
    state.store.put_file(&key, temp.path(), declared).await?;
    let file = NewFile {
        id: &id,
        account_id: who.account_id,
        phone: &route.phone,
        computer: &route.computer,
        size: declared as i64,
        sha256: &wanted,
        dir: route.dir,
        now,
    };
    // The phone may have been cut off meanwhile: then the bytes go too.
    let expires = match state.db.run(|conn| file_rows::add(conn, &file)) {
        Ok(expires) => expires,
        Err(err) => {
            state.store.delete(&key).await;
            return Err(err);
        }
    };
    Ok((
        StatusCode::CREATED,
        Json(json!({ "id": id, "size": declared, "expires": expires })),
    ))
}

/// Why a file was not taken in.
enum Refused {
    NotTheirs,
    Full,
    Wait(u64),
}

/// `GET /v1/files/<id>`: only for the side the file was sent to, and only
/// until it runs out.
pub async fn get(
    State(state): State<AppState>,
    Authed(who): Authed,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    let now = state.clock.now();
    let file = state
        .db
        .run(|conn| file_rows::find(conn, taker(&who), &id, now))?
        .ok_or_else(ApiError::not_found)?;
    let stream = state
        .store
        .read(&blob_key(file.account_id, &id), None)
        .await?;
    let mut response = Response::new(Body::from_stream(stream));
    let headers = response.headers_mut();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/octet-stream"),
    );
    headers.insert(CONTENT_LENGTH, HeaderValue::from(file.size));
    if let Ok(hash) = HeaderValue::from_str(&file.sha256) {
        headers.insert("x-botloft-sha256", hash);
    }
    Ok(response)
}

/// `DELETE /v1/files/<id>`: the side it was sent to took it.
pub async fn remove(
    State(state): State<AppState>,
    Authed(who): Authed,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let key = state
        .db
        .run(|conn| file_rows::take(conn, taker(&who), &id))?
        .ok_or_else(ApiError::not_found)?;
    state.store.delete(&key).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Drops what ran out: the files nobody took, rows and bytes, and the rest
/// of what expires (spec 27.3). The server runs it every few minutes, and
/// before a file comes in.
pub async fn sweep(state: &AppState) {
    let now = state.clock.now();
    let keys = state.db.run(|conn| {
        accounts::purge(conn, now)?;
        file_rows::take_expired(conn, now)
    });
    for key in keys.unwrap_or_default() {
        state.store.delete(&key).await;
    }
}
