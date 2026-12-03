//! The account's name and picture (spec 47.6).

mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use common::{Server, server};
use serde_json::json;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR picture";

async fn put_photo(s: &Server, token: &str, bytes: Vec<u8>) -> common::Reply {
    let request = Request::put("/v1/me/photo")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from(bytes))
        .expect("request");
    s.send(request).await
}

#[tokio::test]
async fn the_owner_sets_and_clears_name_and_picture() {
    let s = server();
    let token = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let me = s.call("GET", "/v1/me", Some(&token), None).await.json();
    assert_eq!(me["name"], serde_json::Value::Null);
    assert_eq!(me["photo_at"], serde_json::Value::Null);

    let named = s
        .call(
            "PUT",
            "/v1/me/profile",
            Some(&token),
            Some(json!({ "name": "  Ana\u{7} Lima " })),
        )
        .await;
    assert_eq!(named.status, StatusCode::NO_CONTENT);
    assert_eq!(
        put_photo(&s, &token, PNG.to_vec()).await.status,
        StatusCode::NO_CONTENT
    );

    let me = s.call("GET", "/v1/me", Some(&token), None).await.json();
    assert_eq!(me["name"], "Ana Lima");
    assert!(me["photo_at"].as_i64().is_some());
    let photo = s.authed("GET", "/v1/me/photo", &token).await;
    assert_eq!(photo.status, StatusCode::OK);
    assert_eq!(photo.headers[header::CONTENT_TYPE], "image/png");
    assert_eq!(photo.headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    assert_eq!(photo.bytes, PNG);

    s.call(
        "PUT",
        "/v1/me/profile",
        Some(&token),
        Some(json!({ "name": "" })),
    )
    .await;
    assert_eq!(
        s.authed("DELETE", "/v1/me/photo", &token).await.status,
        StatusCode::NO_CONTENT
    );
    let me = s.call("GET", "/v1/me", Some(&token), None).await.json();
    assert_eq!(me["name"], serde_json::Value::Null);
    assert_eq!(me["photo_at"], serde_json::Value::Null);
    assert_eq!(
        s.authed("GET", "/v1/me/photo", &token).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn only_small_pictures_of_known_kinds_are_taken() {
    let s = server();
    let token = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let svg = put_photo(&s, &token, b"<svg onload=alert(1)>".to_vec()).await;
    assert_eq!(svg.status, StatusCode::BAD_REQUEST);
    assert_eq!(svg.json()["reason"], "bad_photo");

    let mut big = PNG.to_vec();
    big.resize(600 * 1024, 0);
    let big = put_photo(&s, &token, big).await;
    assert_eq!(big.status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(big.json()["reason"], "too_big");
}

#[tokio::test]
async fn the_profile_is_the_accounts_own() {
    let s = server();
    let ana = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let bia = s.sign_in("bia@exemplo.com", "1.1.1.1").await;
    put_photo(&s, &ana, PNG.to_vec()).await;
    assert_eq!(
        s.authed("GET", "/v1/me/photo", &bia).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        s.authed("GET", "/v1/me/photo", "nobody").await.status,
        StatusCode::UNAUTHORIZED
    );
}
