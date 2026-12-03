//! Signing in with Google (spec 47.3): the daemon opens Google's page, Google
//! sends the browser back to the daemon on 127.0.0.1, and the daemon turns
//! the code into a device of the account. A stand-in plays Google; the real
//! account server runs in this process.

mod common;

use common::TestDaemon;
use common::cloud_server::cloud_server_google;
use common::google::FakeGoogle;
use reqwest::Url;
use serde_json::{Value, json};

/// The value of `name` in the query of `url`.
fn param(url: &Url, name: &str) -> String {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
        .unwrap_or_default()
}

/// What the browser shows when Google sends it back with `query`.
async fn come_back(t: &TestDaemon, query: &str) -> String {
    let reply = reqwest::get(format!("{}/google/done?{query}", t.http()))
        .await
        .expect("page");
    assert!(reply.status().is_success(), "{}", reply.status());
    let policy = reply
        .headers()
        .get("content-security-policy")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    assert!(policy.starts_with("default-src 'none'"), "{policy}");
    reply.text().await.expect("text")
}

async fn google_page(app: &mut common::Client) -> Url {
    let started = app
        .call("cloud.signin_google", json!({ "locale": "pt-BR" }))
        .await
        .expect("signin_google");
    Url::parse(started["url"].as_str().expect("url")).expect("parse")
}

#[tokio::test]
async fn the_owner_signs_in_with_google_and_the_server_gets_only_the_id_token() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let t = TestDaemon::start_with_google(&cloud.url, &google.token_url).await;
    let mut app = t.session().await;

    let status = app.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(status["google"], true);
    assert_eq!(status["signedIn"], false);

    let page = google_page(&mut app).await;
    assert_eq!(param(&page, "client_id"), common::google::CLIENT);
    let pending = app.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(pending["pending"], true);

    google.approve(
        "code-1",
        &param(&page, "code_challenge"),
        &param(&page, "redirect_uri"),
        google.id_token("g-1", "ana@exemplo.com"),
    );
    let shown = come_back(&t, &format!("state={}&code=code-1", param(&page, "state"))).await;
    assert!(shown.contains("Pronto"), "{shown}");

    let signed = app.notification("cloud.signed_in").await;
    assert_eq!(signed["email"], "ana@exemplo.com");
    let status = app.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(status["signedIn"], true);
    assert_eq!(status["email"], "ana@exemplo.com");
    assert_eq!(status["pending"], false);

    // The same page again is no use: the flow was taken.
    let again = come_back(&t, &format!("state={}&code=code-1", param(&page, "state"))).await;
    assert!(
        again.contains("não vale mais") || again.contains("no longer valid"),
        "{again}"
    );
}

#[tokio::test]
async fn a_no_on_googles_page_or_a_bad_code_ends_without_an_account() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let t = TestDaemon::start_with_google(&cloud.url, &google.token_url).await;
    let mut app = t.session().await;

    let page = google_page(&mut app).await;
    let shown = come_back(
        &t,
        &format!("state={}&error=access_denied", param(&page, "state")),
    )
    .await;
    assert!(shown.contains("cancelado"), "{shown}");
    let failed = app.notification("cloud.signin_failed").await;
    assert_eq!(failed["reason"], "google_refused");

    // A code Google never gave for this sign-in.
    let page = google_page(&mut app).await;
    google.approve(
        "code-1",
        &param(&page, "code_challenge"),
        &param(&page, "redirect_uri"),
        google.id_token("g-1", "ana@exemplo.com"),
    );
    come_back(&t, &format!("state={}&code=forged", param(&page, "state"))).await;
    let failed = app.notification("cloud.signin_failed").await;
    assert_eq!(failed["reason"], "google_failed");

    // A stranger's state finds nothing, and starts nothing.
    let shown = come_back(&t, "state=not-ours&code=code-1").await;
    assert!(shown.contains("não vale mais") || shown.contains("no longer valid"));
    let status = app.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(status["signedIn"], false);
}

#[tokio::test]
async fn a_botloft_without_a_google_client_offers_no_google() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let t = TestDaemon::start_with_cloud(&cloud.url).await;
    let mut app = t.session().await;
    let status = app.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(status["google"], false);
    let refused = app
        .call("cloud.signin_google", json!({}))
        .await
        .expect_err("no google");
    assert_eq!(refused.reason, "no_google");
}
