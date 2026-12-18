//! The routes (spec 27.3, 27.4, 47) and what every handler shares.

use std::sync::Arc;

use axum::Router;
use axum::routing::{delete, get, post, put};

use crate::clock::Clock;
use crate::config::Config;
use crate::db::Db;
use crate::download::Releases;
use crate::google::GoogleKeys;
use crate::hub::Hub;
use crate::mailer::Mailer;
use crate::push::Pusher;
use crate::store::CopyStore;
use crate::{
    copies, download, files, google_login, health, key_requests, keys, login, pairing, phone,
    profile, push_api, relay, removal, session, site, support,
};

#[derive(Clone)]
pub struct AppState {
    pub db: Db,
    pub mailer: Arc<Mailer>,
    pub clock: Clock,
    pub config: Arc<Config>,
    pub store: CopyStore,
    pub hub: Hub,
    pub push: Pusher,
    pub releases: Releases,
    /// The keys Google signs its ID tokens with (spec 47.3).
    pub google: GoogleKeys,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/", get(site::index))
        .route("/download/{system}", get(download::installer))
        .route("/health", get(health::check))
        .route("/brand/mark.png", get(crate::html::mark))
        .route("/brand/flame.png", get(crate::html::mark))
        .route("/v1/login", post(login::ask))
        .route(
            "/v1/login/confirm",
            get(login::confirm_page).post(login::confirm),
        )
        .route("/v1/login/{request}", get(login::poll))
        .route("/v1/login/google", post(google_login::sign_in))
        .route("/v1/me", get(session::me))
        .route("/v1/me/profile", put(profile::set_name))
        .route(
            "/v1/me/photo",
            get(profile::photo)
                .put(profile::set_photo)
                .delete(profile::clear_photo),
        )
        .route("/v1/keys", put(keys::set))
        .route(
            "/v1/keys/recovery",
            get(keys::recovery)
                .put(keys::set_recovery)
                .delete(keys::clear_recovery),
        )
        .route(
            "/v1/keys/requests",
            get(key_requests::open).post(key_requests::ask),
        )
        .route(
            "/v1/keys/requests/{id}",
            get(key_requests::status).delete(key_requests::drop),
        )
        .route("/v1/keys/requests/{id}/answer", post(key_requests::answer))
        .route("/v1/logout", post(session::logout))
        .route("/v1/devices/{id}", delete(session::remove_device))
        .route("/m", get(phone::index))
        .route("/m/", get(phone::index))
        .route("/m/{*path}", get(phone::file))
        .route("/v1/push/key", get(push_api::key))
        .route(
            "/v1/push/subscribe",
            post(push_api::subscribe).delete(push_api::unsubscribe),
        )
        .route("/v1/relay", get(relay::relay))
        .route("/v1/pairings", post(pairing::open))
        .route(
            "/v1/pairings/{id}",
            get(pairing::status).delete(pairing::cancel),
        )
        .route("/v1/pairings/{id}/join", post(pairing::join))
        .route("/v1/pairings/{id}/accept", post(pairing::accept))
        .route("/v1/pairings/{id}/result", get(pairing::result))
        .route("/v1/copies", get(copies::list).put(copies::put))
        .route("/v1/copies/{id}", get(copies::get).delete(copies::remove))
        .route("/v1/files", put(files::put))
        .route("/v1/files/{id}", get(files::get).delete(files::remove))
        .route("/v1/support", post(support::send))
        .route("/v1/account/delete", post(removal::ask))
        .route(
            "/v1/account/delete/confirm",
            get(removal::confirm_page).post(removal::confirm),
        )
        .fallback(site::other)
        .with_state(state)
}
