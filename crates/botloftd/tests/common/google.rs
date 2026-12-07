//! A stand-in for Google (spec 47.3): a key that signs ID tokens, its JWKS
//! for the account server, and a token address that hands out the token for
//! a code only to the verifier that matches the sign-in's challenge.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};

use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::rsa::KeySize;
use aws_lc_rs::signature::{KeyPair, RSA_PKCS1_SHA256, RsaKeyPair};
use axum::Router;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;

use super::google_drive::{self, Full};

/// The client id of the Botloft app, in tests.
pub const CLIENT: &str = "botloft-test.apps.googleusercontent.com";

/// What the token address expects for the one code it knows, and the one
/// file of the app's hidden Drive folder (47.4).
#[derive(Clone, Default)]
struct Expected {
    code: String,
    challenge: String,
    redirect: String,
    id_token: String,
    drive: Option<String>,
    /// The owner unticked the Drive folder on Google's page.
    no_drive: bool,
    /// The full backups (47.11).
    full: Full,
}

type Shared = Arc<Mutex<Expected>>;

pub struct FakeGoogle {
    key: RsaKeyPair,
    expected: Shared,
    pub base: String,
    pub token_url: String,
}

impl FakeGoogle {
    pub async fn start() -> Self {
        let expected = Arc::new(Mutex::new(Expected::default()));
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let address: SocketAddr = listener.local_addr().expect("address");
        let app = Router::new()
            .route("/token", post(token))
            .route("/drive/files", get(list))
            .route("/drive/files/{id}", get(read).delete(remove))
            .route("/upload/files", post(create))
            .route("/upload/files/{id}", axum::routing::patch(replace))
            .route("/upload/session/{n}", put(piece))
            .with_state(Arc::clone(&expected));
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        expected.lock().expect("lock").full.base = format!("http://{address}");
        Self {
            key: RsaKeyPair::generate(KeySize::Rsa2048).expect("rsa key"),
            expected,
            base: format!("http://{address}"),
            token_url: format!("http://{address}/token"),
        }
    }

    /// What the app's hidden Drive folder holds, if anything.
    pub fn drive(&self) -> Option<String> {
        self.expected.lock().expect("lock").drive.clone()
    }

    /// A full backup some computer sent before.
    pub fn add_full(&self, device: &str, created: i64) -> String {
        let mut expected = self.expected.lock().expect("lock");
        expected.full.add(device, created, b"an older backup")
    }

    /// The full backups in the folder, as they are now.
    pub fn full(&self) -> Full {
        self.expected.lock().expect("lock").full.clone()
    }

    pub fn empty_drive(&self) {
        self.expected.lock().expect("lock").drive = None;
    }

    /// The keys the account server checks ID tokens with.
    pub fn jwks(&self) -> Value {
        let public = self.key.public_key();
        let n = public.modulus().big_endian_without_leading_zero().to_vec();
        let e = public.exponent().big_endian_without_leading_zero().to_vec();
        json!({ "keys": [{
            "kid": "test-key", "kty": "RSA", "alg": "RS256", "use": "sig",
            "n": URL_SAFE_NO_PAD.encode(n), "e": URL_SAFE_NO_PAD.encode(e),
        }]})
    }

    /// An ID token for `email`, as Google signs it for the Botloft app.
    pub fn id_token(&self, sub: &str, email: &str) -> String {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("time")
            .as_secs() as i64;
        let claims = json!({
            "iss": "https://accounts.google.com", "aud": CLIENT, "sub": sub,
            "email": email, "email_verified": true, "name": "Ana Lima",
            "iat": now, "exp": now + 3600,
        });
        let header = json!({ "alg": "RS256", "kid": "test-key", "typ": "JWT" });
        let signed = format!(
            "{}.{}",
            URL_SAFE_NO_PAD.encode(header.to_string()),
            URL_SAFE_NO_PAD.encode(claims.to_string())
        );
        let mut signature = vec![0u8; self.key.public_modulus_len()];
        self.key
            .sign(
                &RSA_PKCS1_SHA256,
                &SystemRandom::new(),
                signed.as_bytes(),
                &mut signature,
            )
            .expect("sign");
        format!("{signed}.{}", URL_SAFE_NO_PAD.encode(signature))
    }

    /// The owner picks their account on Google's page: `code` will be good
    /// for the sign-in whose page asked with `challenge` and `redirect`.
    pub fn approve(&self, code: &str, challenge: &str, redirect: &str, id_token: String) {
        let mut expected = self.expected.lock().expect("lock");
        expected.code = code.to_owned();
        expected.challenge = challenge.to_owned();
        expected.redirect = redirect.to_owned();
        expected.id_token = id_token;
    }

    /// The next sign-ins come without the Drive folder, as when the owner
    /// unticks it on Google's page.
    pub fn untick_drive(&self) {
        self.expected.lock().expect("lock").no_drive = true;
    }
}

/// `POST /token`, a form as Google takes it.
async fn token(State(expected): State<Shared>, body: String) -> Response {
    let form: Vec<(String, String)> = url_pairs(&body);
    let get = |name: &str| {
        form.iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.clone())
            .unwrap_or_default()
    };
    let expected = expected.lock().expect("lock").clone();
    let verifier = get("code_verifier");
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let good = get("grant_type") == "authorization_code"
        && get("client_id") == CLIENT
        && !expected.code.is_empty()
        && get("code") == expected.code
        && challenge == expected.challenge
        && get("redirect_uri") == expected.redirect;
    if !good {
        return (
            StatusCode::BAD_REQUEST,
            axum::Json(json!({ "error": "invalid_grant" })),
        )
            .into_response();
    }
    axum::Json(json!({
        "id_token": expected.id_token,
        "access_token": "ya29.test",
        "scope": if expected.no_drive {
            "openid email profile"
        } else {
            "openid email profile https://www.googleapis.com/auth/drive.appdata"
        },
        "token_type": "Bearer",
        "expires_in": 3599,
    }))
    .into_response()
}

/// `GET /drive/files?spaces=appDataFolder&q=…`: the one file, if there is one.
async fn list(
    State(shared): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    if google_drive::wants_full(&query) {
        return shared.lock().expect("lock").full.list();
    }
    let files = if shared.lock().expect("lock").drive.is_some() {
        json!([{ "id": "file-1" }])
    } else {
        json!([])
    };
    axum::Json(json!({ "files": files })).into_response()
}

/// `GET /drive/files/<id>?alt=media`
async fn read(State(shared): State<Shared>, Path(id): Path<String>) -> Response {
    if id.starts_with("full-") {
        let full = shared.lock().expect("lock").full.read(&id);
        return full.map_or(
            StatusCode::NOT_FOUND.into_response(),
            IntoResponse::into_response,
        );
    }
    match shared.lock().expect("lock").drive.clone() {
        Some(content) if id == "file-1" => content.into_response(),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

/// `DELETE /drive/files/<id>`
async fn remove(State(shared): State<Shared>, Path(id): Path<String>) -> StatusCode {
    shared.lock().expect("lock").full.delete(&id)
}

/// `PUT /upload/session/<n>`: a piece of a full backup.
async fn piece(
    State(shared): State<Shared>,
    Path(n): Path<usize>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    shared.lock().expect("lock").full.piece(n, &headers, &body)
}

/// Between the headers and the body of a part.
const SEPARATOR: &str = "\r\n\r\n";

/// `POST /upload/files?uploadType=multipart`: the content is the last part.
async fn create(
    State(shared): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    headers: HeaderMap,
    body: String,
) -> Response {
    if query.get("uploadType").map(String::as_str) == Some("resumable") {
        return shared.lock().expect("lock").full.start(&headers, &body);
    }
    let content = body
        .split("--botloft-key-boundary")
        .nth(2)
        .and_then(|part| part.split(SEPARATOR).nth(1))
        .map(|text| text.trim_end().to_owned());
    match content {
        Some(content) if body.contains("\"appDataFolder\"") => {
            shared.lock().expect("lock").drive = Some(content);
            axum::Json(json!({ "id": "file-1" })).into_response()
        }
        _ => StatusCode::BAD_REQUEST.into_response(),
    }
}

/// `PATCH /upload/files/<id>?uploadType=media`
async fn replace(State(shared): State<Shared>, Path(id): Path<String>, body: String) -> Response {
    if id != "file-1" {
        return StatusCode::NOT_FOUND.into_response();
    }
    shared.lock().expect("lock").drive = Some(body);
    axum::Json(json!({ "id": id })).into_response()
}

fn url_pairs(body: &str) -> Vec<(String, String)> {
    let url = reqwest::Url::parse(&format!("http://form.invalid/?{body}")).expect("form");
    url.query_pairs()
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect()
}
