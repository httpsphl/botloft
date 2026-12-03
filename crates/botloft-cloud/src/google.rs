//! Signing in with Google (spec 47.3). The app signs in with Google itself,
//! on the owner's computer, and sends only the ID token; this checks that
//! Google signed it for the Botloft app, and for whom.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use crate::app::AppState;
use crate::error::ApiError;
use crate::jwt::{self, Jwk, Jwks};
use crate::login::clean_email;

/// `[google]` in `cloud.toml`. Without it there is no Google sign-in.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Google {
    /// The OAuth client ids of the Botloft app ("Desktop app" clients). An ID
    /// token made for any other client is refused.
    pub client_ids: Vec<String>,
    /// Where Google publishes the keys that sign its ID tokens.
    #[serde(default = "default_jwks")]
    pub jwks_url: String,
}

fn default_jwks() -> String {
    "https://www.googleapis.com/oauth2/v3/certs".to_owned()
}

impl Google {
    pub fn check(&self) -> anyhow::Result<()> {
        if self.client_ids.iter().all(|id| id.trim().is_empty()) {
            anyhow::bail!("[google] client_ids must name the app's OAuth client");
        }
        if !self.jwks_url.starts_with("https://") {
            anyhow::bail!("[google] jwks_url must be an https address");
        }
        Ok(())
    }
}

const ISSUERS: [&str; 2] = ["https://accounts.google.com", "accounts.google.com"];
/// How long the published keys are kept before they are fetched again.
const FRESH_MS: i64 = 3_600_000;
/// A token with a key id nobody knows fetches the keys at most this often.
const UNKNOWN_GAP_MS: i64 = 60_000;
/// How far the clocks of Google and this server may differ.
const LEEWAY_S: i64 = 300;

/// Who a checked ID token is.
pub struct GoogleUser {
    pub subject: String,
    pub email: String,
    pub name: Option<String>,
}

#[derive(Deserialize)]
struct Claims {
    iss: String,
    aud: Value,
    sub: String,
    exp: i64,
    #[serde(default)]
    iat: i64,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    email_verified: Value,
    #[serde(default)]
    name: Option<String>,
}

/// Google's keys as last fetched, shared by every request.
#[derive(Clone, Default)]
pub struct GoogleKeys(Arc<Mutex<Keys>>);

#[derive(Default)]
struct Keys {
    list: Vec<Jwk>,
    fetched_at: Option<i64>,
    fixed: bool,
}

impl GoogleKeys {
    /// Keys that are never fetched, from a JWKS document: for tests.
    pub fn fixed(jwks: &Value) -> Self {
        let list = serde_json::from_value::<Jwks>(jwks.clone())
            .map(|jwks| jwks.keys)
            .unwrap_or_default();
        Self(Arc::new(Mutex::new(Keys {
            list,
            fetched_at: Some(0),
            fixed: true,
        })))
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Keys> {
        self.0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The key `kid`, fetching the list when it is old or does not have it.
    async fn find(&self, url: &str, kid: &str, now: i64) -> Result<Option<Jwk>, ApiError> {
        let (hit, due) = {
            let keys = self.lock();
            let hit = keys.list.iter().find(|key| key.kid == kid).cloned();
            let due = !keys.fixed
                && match (keys.fetched_at, &hit) {
                    (None, _) => true,
                    (Some(at), Some(_)) => now - at > FRESH_MS,
                    (Some(at), None) => now - at > UNKNOWN_GAP_MS,
                };
            (hit, due)
        };
        if !due {
            return Ok(hit);
        }
        match fetch(url).await {
            Ok(list) => {
                let mut keys = self.lock();
                keys.list = list;
                keys.fetched_at = Some(now);
                Ok(keys.list.iter().find(|key| key.kid == kid).cloned())
            }
            Err(err) => {
                tracing::warn!("google keys: {err}");
                hit.map(Some).ok_or_else(ApiError::google_down)
            }
        }
    }
}

async fn fetch(url: &str) -> anyhow::Result<Vec<Jwk>> {
    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("botloft-cloud")
        .build()?;
    let reply = http.get(url).send().await?.error_for_status()?;
    let bytes = reply.bytes().await?;
    Ok(serde_json::from_slice::<Jwks>(&bytes)?.keys)
}

/// Who `token` is, if Google signed it for one of the app's clients, it has
/// not run out and its e-mail is confirmed.
pub async fn check(state: &AppState, google: &Google, token: &str) -> Result<GoogleUser, ApiError> {
    let token = jwt::split(token).ok_or_else(ApiError::bad_google)?;
    let now = state.clock.now();
    let key = state
        .google
        .find(&google.jwks_url, &token.kid, now)
        .await?
        .ok_or_else(ApiError::bad_google)?;
    let payload = token.verify(&key).ok_or_else(ApiError::bad_google)?;
    let claims: Claims = serde_json::from_slice(&payload).map_err(|_| ApiError::bad_google())?;
    accept(claims, google, now / 1000)
}

fn accept(claims: Claims, google: &Google, now_s: i64) -> Result<GoogleUser, ApiError> {
    let ours = claims
        .aud
        .as_str()
        .is_some_and(|aud| google.client_ids.iter().any(|id| id == aud));
    let fresh = claims.exp + LEEWAY_S > now_s && claims.iat <= now_s + LEEWAY_S;
    if !ISSUERS.contains(&claims.iss.as_str()) || !ours || !fresh || claims.sub.is_empty() {
        return Err(ApiError::bad_google());
    }
    let verified = claims.email_verified == Value::Bool(true) || claims.email_verified == "true";
    let email = claims.email.as_deref().and_then(clean_email);
    match email {
        Some(email) if verified => Ok(GoogleUser {
            subject: claims.sub,
            email,
            name: claims.name,
        }),
        _ => Err(ApiError::email_unverified()),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn google() -> Google {
        Google {
            client_ids: vec!["app.apps.googleusercontent.com".into()],
            jwks_url: default_jwks(),
        }
    }

    fn claims(change: impl FnOnce(&mut Value)) -> Claims {
        let mut value = json!({
            "iss": "https://accounts.google.com",
            "aud": "app.apps.googleusercontent.com",
            "sub": "1234",
            "exp": 2_000,
            "iat": 1_000,
            "email": "Ana@Exemplo.com",
            "email_verified": true,
            "name": "Ana Lima",
        });
        change(&mut value);
        serde_json::from_value(value).expect("claims")
    }

    #[test]
    fn a_good_token_names_the_person() {
        let user = accept(claims(|_| {}), &google(), 1_500).expect("user");
        assert_eq!(user.subject, "1234");
        assert_eq!(user.email, "ana@exemplo.com");
        assert_eq!(user.name.as_deref(), Some("Ana Lima"));
    }

    #[test]
    fn another_app_issuer_or_time_is_refused() {
        let cases: [(&str, Value); 4] = [
            ("aud", json!("someone-else.apps.googleusercontent.com")),
            ("iss", json!("https://evil.example")),
            ("exp", json!(1_000)),
            ("iat", json!(9_000)),
        ];
        for (field, value) in cases {
            let refused = accept(claims(|c| c[field] = value.clone()), &google(), 1_500);
            assert_eq!(
                refused.err().map(|e| e.reason()),
                Some("bad_google"),
                "{field}"
            );
        }
    }

    #[test]
    fn an_unconfirmed_email_is_refused() {
        for verified in [json!(false), json!(null), json!("false")] {
            let refused = accept(claims(|c| c["email_verified"] = verified), &google(), 1_500);
            assert_eq!(refused.err().map(|e| e.reason()), Some("email_unverified"));
        }
        let text = accept(
            claims(|c| c["email_verified"] = json!("true")),
            &google(),
            1_500,
        );
        assert!(text.is_ok());
    }

    #[test]
    fn the_config_must_name_a_client_and_an_https_address() {
        assert!(google().check().is_ok());
        let empty = Google {
            client_ids: vec![" ".into()],
            ..google()
        };
        assert!(empty.check().is_err());
        let plain = Google {
            jwks_url: "http://www.googleapis.com/oauth2/v3/certs".into(),
            ..google()
        };
        assert!(plain.check().is_err());
    }
}
