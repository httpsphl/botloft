//! Signing in with Google (spec 47.3): the app sends the ID token it got from
//! Google, and the server checks it and hands out a device.

mod common;

use axum::http::StatusCode;
use common::google::FakeGoogle;
use common::{server, server_google};
use serde_json::json;

#[tokio::test]
async fn a_first_google_sign_in_makes_the_account_and_the_next_finds_it() {
    let google = FakeGoogle::new();
    let s = server_google(&google);
    let token = google.token(&FakeGoogle::claims("g-1", "Ana@Exemplo.com", s.now_s()));

    let first = s.google_login(&token, "1.1.1.1").await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    let first = first.json();
    assert_eq!(first["status"], "approved");
    assert_eq!(first["email"], "ana@exemplo.com");
    assert_eq!(first["created"], true);
    let device = first["token"].as_str().expect("token");

    let me = s.call("GET", "/v1/me", Some(device), None).await.json();
    assert_eq!(me["email"], "ana@exemplo.com");
    assert_eq!(me["name"], "Ana Lima");
    assert_eq!(me["google"], true);
    assert_eq!(me["key_id"], serde_json::Value::Null);
    assert_eq!(me["devices"][0]["name"], "PC novo");

    // Same Google person, even with a new e-mail there: same account.
    let moved = google.token(&FakeGoogle::claims("g-1", "ana@outro.com", s.now_s()));
    let second = s.google_login(&moved, "1.1.1.1").await.json();
    assert_eq!(second["created"], false);
    assert_eq!(second["email"], "ana@exemplo.com");
    let again = second["token"].as_str().expect("token");
    let devices = s.call("GET", "/v1/me", Some(again), None).await.json()["devices"]
        .as_array()
        .expect("devices")
        .len();
    assert_eq!(devices, 2);
}

#[tokio::test]
async fn google_joins_the_account_of_the_same_email_and_keeps_its_name() {
    let google = FakeGoogle::new();
    let s = server_google(&google);
    let by_mail = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let named = s
        .call(
            "PUT",
            "/v1/me/profile",
            Some(&by_mail),
            Some(json!({ "name": "Ana" })),
        )
        .await;
    assert_eq!(named.status, StatusCode::NO_CONTENT);

    let token = google.token(&FakeGoogle::claims("g-7", "ana@exemplo.com", s.now_s()));
    let joined = s.google_login(&token, "1.1.1.1").await.json();
    assert_eq!(joined["created"], false);
    let device = joined["token"].as_str().expect("token");
    let me = s.call("GET", "/v1/me", Some(device), None).await.json();
    assert_eq!(me["name"], "Ana", "the owner's own name stays");
    assert_eq!(me["google"], true);
}

#[tokio::test]
async fn a_token_google_did_not_sign_for_us_is_refused() {
    let google = FakeGoogle::new();
    let s = server_google(&google);
    let now = s.now_s();
    let mut other_app = FakeGoogle::claims("g-1", "ana@exemplo.com", now);
    other_app["aud"] = json!("someone-else.apps.googleusercontent.com");
    let mut expired = FakeGoogle::claims("g-1", "ana@exemplo.com", now - 7200);
    expired["exp"] = json!(now - 3600);
    let stranger = FakeGoogle::new();

    let refused = [
        google.token(&other_app),
        google.token(&expired),
        stranger.token(&FakeGoogle::claims("g-1", "ana@exemplo.com", now)),
        google.token_with_kid(&FakeGoogle::claims("g-1", "ana@exemplo.com", now), "other"),
        "not.a.token".to_owned(),
    ];
    for token in refused {
        let reply = s.google_login(&token, "1.1.1.1").await;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED, "{}", reply.body);
        assert_eq!(reply.json()["reason"], "bad_google");
    }

    let mut unconfirmed = FakeGoogle::claims("g-1", "ana@exemplo.com", now);
    unconfirmed["email_verified"] = json!(false);
    let reply = s.google_login(&google.token(&unconfirmed), "1.1.1.1").await;
    assert_eq!(reply.json()["reason"], "email_unverified");
}

#[tokio::test]
async fn google_sign_in_counts_against_the_address_limit() {
    let google = FakeGoogle::new();
    let s = server_google(&google);
    for _ in 0..20 {
        s.google_login("not.a.token", "2.2.2.2").await;
    }
    let token = google.token(&FakeGoogle::claims("g-1", "ana@exemplo.com", s.now_s()));
    let reply = s.google_login(&token, "2.2.2.2").await;
    assert_eq!(reply.status, StatusCode::TOO_MANY_REQUESTS);
    let elsewhere = s.google_login(&token, "3.3.3.3").await;
    assert_eq!(elsewhere.status, StatusCode::OK);
}

#[tokio::test]
async fn without_google_in_the_config_there_is_no_google_sign_in() {
    let s = server();
    let reply = s.google_login("a.b.c", "1.1.1.1").await;
    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    assert_eq!(reply.json()["reason"], "no_google");
}
