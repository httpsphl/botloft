//! The Google picture as the account's, the first time (spec 47.6): only when
//! the account has none, only from Google's own picture host, and shrunk like
//! a crew logo before it goes to the server.

use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use reqwest::Url;

use super::client::{CALL, Server};

/// The largest picture fetched from Google.
const MOST: usize = 2 * 1024 * 1024;

/// The `picture` of an ID token Google just gave this computer. It came
/// straight from Google over TLS, so its claims are read without the server's
/// checks; only this address is taken from it.
pub fn picture_of(id_token: &str) -> Option<Url> {
    let payload = id_token.split('.').nth(1)?;
    let claims: serde_json::Value =
        serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
    let url = Url::parse(claims["picture"].as_str()?).ok()?;
    googles(&url).then_some(url)
}

/// An https address on Google's picture host.
fn googles(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|host| {
            host == "googleusercontent.com" || host.ends_with(".googleusercontent.com")
        })
}

/// Puts the Google picture on an account that has none. A failure only
/// leaves the account without one.
pub async fn adopt(server: &Server, token: &str, id_token: &str) {
    let Some(url) = picture_of(id_token) else {
        return;
    };
    let has_one = server
        .me(token, CALL)
        .await
        .map_or(true, |me| me.photo_at.is_some());
    if has_one {
        return;
    }
    let fetched = async {
        let reply = reqwest::Client::new()
            .get(url)
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?;
        let bytes = reply.bytes().await.ok()?;
        (bytes.len() <= MOST).then(|| bytes.to_vec())
    };
    let Some(bytes) = fetched.await else {
        return;
    };
    let Ok(pictures) = crate::logo::normalize(&bytes) else {
        return;
    };
    if let Err(err) = server.put_photo(token, pictures.image).await {
        tracing::warn!("could not keep the Google picture: {}", err.reason);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn token(claims: &str) -> String {
        format!("h.{}.s", URL_SAFE_NO_PAD.encode(claims))
    }

    #[test]
    fn only_googles_picture_host_is_taken() {
        let good = token(r#"{"picture":"https://lh3.googleusercontent.com/a/abc=s96-c"}"#);
        assert_eq!(
            picture_of(&good).map(|url| url.host_str().unwrap_or_default().to_owned()),
            Some("lh3.googleusercontent.com".to_owned())
        );
        for bad in [
            r#"{"picture":"http://lh3.googleusercontent.com/a/abc"}"#,
            r#"{"picture":"https://evilgoogleusercontent.com/a"}"#,
            r#"{"picture":"https://googleusercontent.com.evil.example/a"}"#,
            r#"{"picture":"https://127.0.0.1/a"}"#,
            r#"{"name":"Ana"}"#,
        ] {
            assert!(picture_of(&token(bad)).is_none(), "{bad}");
        }
        assert!(picture_of("not a token").is_none());
    }
}
