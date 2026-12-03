//! A stand-in for Google (spec 47.3): a key that signs ID tokens, its JWKS
//! for the account server, and a token address that hands out the token for
//! a code only to the verifier that matches the sign-in's challenge.

use std::net::SocketAddr;
use std::sync::{Arc, Mutex};

use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::rsa::KeySize;
use aws_lc_rs::signature::{KeyPair, RSA_PKCS1_SHA256, RsaKeyPair};
use axum::Router;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;

/// The client id of the Botloft app, in tests.
pub const CLIENT: &str = "botloft-test.apps.googleusercontent.com";

/// What the token address expects for the one code it knows.
#[derive(Clone, Default)]
struct Expected {
    code: String,
    challenge: String,
    redirect: String,
    id_token: String,
}

pub struct FakeGoogle {
    key: RsaKeyPair,
    expected: Arc<Mutex<Expected>>,
    pub token_url: String,
}

impl FakeGoogle {
    pub async fn start() -> Self {
        let expected = Arc::new(Mutex::new(Expected::default()));
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let address: SocketAddr = listener.local_addr().expect("address");
        let app = Router::new()
            .route("/token", post(token))
            .with_state(Arc::clone(&expected));
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        Self {
            key: RsaKeyPair::generate(KeySize::Rsa2048).expect("rsa key"),
            expected,
            token_url: format!("http://{address}/token"),
        }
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
        *self.expected.lock().expect("lock") = Expected {
            code: code.to_owned(),
            challenge: challenge.to_owned(),
            redirect: redirect.to_owned(),
            id_token,
        };
    }
}

/// `POST /token`, a form as Google takes it.
async fn token(State(expected): State<Arc<Mutex<Expected>>>, body: String) -> Response {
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
        "token_type": "Bearer",
        "expires_in": 3599,
    }))
    .into_response()
}

fn url_pairs(body: &str) -> Vec<(String, String)> {
    let url = reqwest::Url::parse(&format!("http://form.invalid/?{body}")).expect("form");
    url.query_pairs()
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect()
}
