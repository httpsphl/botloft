//! The copy key (spec 47.2, 47.4): the server keeps its id, the key sealed
//! with the recovery code, and passes it from one computer to another, but
//! never holds it.

mod common;

use axum::http::StatusCode;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use common::mobile::Sock;
use common::{server, sha};
use serde_json::{Value, json};

const KEY_A: &str = "00112233445566aa";
const KEY_B: &str = "00112233445566bb";

fn public_key(seed: u8) -> String {
    let secret = p256::SecretKey::from_slice(&[seed; 32]).expect("secret");
    URL_SAFE_NO_PAD.encode(secret.public_key().to_sec1_bytes())
}

#[tokio::test]
async fn the_first_key_wins_and_another_needs_the_current_one() {
    let s = server();
    let pc1 = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let pc2 = s.sign_in_again("ana@exemplo.com", "1.1.1.1").await;
    let set = |token: String, body: Value| {
        let s = &s;
        async move { s.call("PUT", "/v1/keys", Some(&token), Some(body)).await }
    };

    let first = set(pc1.clone(), json!({ "key_id": KEY_A })).await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    let same = set(pc2.clone(), json!({ "key_id": KEY_A })).await;
    assert_eq!(same.status, StatusCode::OK);
    let other = set(pc2.clone(), json!({ "key_id": KEY_B })).await;
    assert_eq!(other.status, StatusCode::CONFLICT);
    assert_eq!(other.json()["reason"], "key_exists");
    let wrong = set(pc2.clone(), json!({ "key_id": KEY_B, "replace": KEY_B })).await;
    assert_eq!(wrong.status, StatusCode::CONFLICT);
    let bad = set(pc2.clone(), json!({ "key_id": "not hex" })).await;
    assert_eq!(bad.json()["reason"], "bad_key");

    let me = s.call("GET", "/v1/me", Some(&pc1), None).await.json();
    assert_eq!(me["key_id"], KEY_A);

    // Starting over replaces the key and drops the recovery code of the old.
    let sealed = URL_SAFE_NO_PAD.encode([9u8; 72]);
    let saved = s
        .call(
            "PUT",
            "/v1/keys/recovery",
            Some(&pc1),
            Some(json!({ "key_id": KEY_A, "sealed": sealed })),
        )
        .await;
    assert_eq!(saved.status, StatusCode::NO_CONTENT);
    let over = set(pc2.clone(), json!({ "key_id": KEY_B, "replace": KEY_A })).await;
    assert_eq!(over.status, StatusCode::OK);
    let me = s.call("GET", "/v1/me", Some(&pc1), None).await.json();
    assert_eq!(me["key_id"], KEY_B);
    assert_eq!(me["recovery"], false);
}

#[tokio::test]
async fn the_recovery_seal_is_kept_for_the_current_key_only() {
    let s = server();
    let pc = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let sealed = URL_SAFE_NO_PAD.encode([7u8; 72]);
    let early = s
        .call(
            "PUT",
            "/v1/keys/recovery",
            Some(&pc),
            Some(json!({ "key_id": KEY_A, "sealed": sealed })),
        )
        .await;
    assert_eq!(early.status, StatusCode::CONFLICT, "no key yet");
    assert_eq!(early.json()["reason"], "key_changed");

    s.call(
        "PUT",
        "/v1/keys",
        Some(&pc),
        Some(json!({ "key_id": KEY_A })),
    )
    .await;
    let saved = s
        .call(
            "PUT",
            "/v1/keys/recovery",
            Some(&pc),
            Some(json!({ "key_id": KEY_A, "sealed": sealed })),
        )
        .await;
    assert_eq!(saved.status, StatusCode::NO_CONTENT);

    let new_pc = s.sign_in_again("ana@exemplo.com", "1.1.1.1").await;
    let got = s
        .call("GET", "/v1/keys/recovery", Some(&new_pc), None)
        .await;
    assert_eq!(got.status, StatusCode::OK);
    assert_eq!(got.json()["key_id"], KEY_A);
    assert_eq!(got.json()["sealed"], sealed);

    s.call("DELETE", "/v1/keys/recovery", Some(&pc), None).await;
    let gone = s
        .call("GET", "/v1/keys/recovery", Some(&new_pc), None)
        .await;
    assert_eq!(gone.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_new_computer_gets_the_key_through_another_and_the_server_only_passes_it() {
    let s = server();
    let address = s.listen().await;
    let old = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let (mut old_sock, _) = Sock::ready(address, &old).await;
    let new = s.sign_in_again("ana@exemplo.com", "1.1.1.1").await;

    let asked = s
        .call(
            "POST",
            "/v1/keys/requests",
            Some(&new),
            Some(json!({ "public_key": public_key(3) })),
        )
        .await;
    assert_eq!(asked.status, StatusCode::CREATED, "{}", asked.body);
    let id = asked.json()["id"].as_str().expect("id").to_owned();
    let heard = old_sock.next().await;
    assert_eq!(heard, json!({ "t": "key_request", "id": id }));

    // The asker does not see its own request; the other computer does.
    let own = s
        .call("GET", "/v1/keys/requests", Some(&new), None)
        .await
        .json();
    assert_eq!(own["requests"], json!([]));
    let open = s
        .call("GET", "/v1/keys/requests", Some(&old), None)
        .await
        .json();
    assert_eq!(open["requests"][0]["id"], id.as_str());
    assert_eq!(open["requests"][0]["public_key"], public_key(3));
    assert_eq!(open["requests"][0]["device_name"], "PC da Ana");

    let waiting = s
        .call("GET", &format!("/v1/keys/requests/{id}"), Some(&new), None)
        .await
        .json();
    assert_eq!(waiting["status"], "pending");
    // The asker cannot answer itself.
    let sealed = URL_SAFE_NO_PAD.encode([5u8; 120]);
    let selfish = s
        .call(
            "POST",
            &format!("/v1/keys/requests/{id}/answer"),
            Some(&new),
            Some(json!({ "sealed": sealed })),
        )
        .await;
    assert_eq!(selfish.status, StatusCode::GONE);

    let answered = s
        .call(
            "POST",
            &format!("/v1/keys/requests/{id}/answer"),
            Some(&old),
            Some(json!({ "sealed": sealed })),
        )
        .await;
    assert_eq!(answered.status, StatusCode::NO_CONTENT);
    let got = s
        .call("GET", &format!("/v1/keys/requests/{id}"), Some(&new), None)
        .await
        .json();
    assert_eq!(got, json!({ "status": "answered", "sealed": sealed }));
    let again = s
        .call("GET", &format!("/v1/keys/requests/{id}"), Some(&new), None)
        .await
        .json();
    assert_eq!(again["status"], "expired", "handed out once");
}

#[tokio::test]
async fn a_request_can_be_refused_and_runs_out() {
    let s = server();
    let old = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let new = s.sign_in_again("ana@exemplo.com", "1.1.1.1").await;
    let stranger = s.sign_in("bia@exemplo.com", "1.1.1.1").await;
    let ask = || async {
        let reply = s
            .call(
                "POST",
                "/v1/keys/requests",
                Some(&new),
                Some(json!({ "public_key": public_key(4) })),
            )
            .await;
        reply.json()["id"].as_str().expect("id").to_owned()
    };

    let id = ask().await;
    let path = format!("/v1/keys/requests/{id}");
    let foreign = s.call("DELETE", &path, Some(&stranger), None).await;
    assert_eq!(
        foreign.status,
        StatusCode::GONE,
        "another account's request"
    );
    assert_eq!(
        s.call("DELETE", &path, Some(&old), None).await.status,
        StatusCode::NO_CONTENT
    );
    let refused = s.call("GET", &path, Some(&new), None).await.json();
    assert_eq!(refused["status"], "refused");

    let id = ask().await;
    s.clock.advance(601_000);
    let late = s
        .call("GET", &format!("/v1/keys/requests/{id}"), Some(&new), None)
        .await
        .json();
    assert_eq!(late["status"], "expired");
    let open = s
        .call("GET", "/v1/keys/requests", Some(&old), None)
        .await
        .json();
    assert_eq!(open["requests"], json!([]));

    let bad = s
        .call(
            "POST",
            "/v1/keys/requests",
            Some(&new),
            Some(json!({ "public_key": "AAAA" })),
        )
        .await;
    assert_eq!(bad.json()["reason"], "bad_key");
}

#[tokio::test]
async fn a_copy_says_which_computer_sent_it_and_which_key_sealed_it() {
    let s = server();
    let pc = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let data = b"sealed bytes";
    let request = axum::http::Request::put("/v1/copies")
        .header("authorization", format!("Bearer {pc}"))
        .header("x-botloft-sha256", sha(data))
        .header("x-botloft-key", KEY_A)
        .header("content-length", data.len())
        .body(axum::body::Body::from(data.to_vec()))
        .expect("request");
    assert_eq!(s.send(request).await.status, StatusCode::CREATED);
    s.put_copy(&pc, b"an old copy with a passphrase").await;

    let list = s.call("GET", "/v1/copies", Some(&pc), None).await.json();
    assert_eq!(list["copies"][1]["device"], "PC da Ana");
    assert_eq!(list["copies"][1]["key_id"], KEY_A);
    assert_eq!(list["copies"][0]["key_id"], Value::Null);

    let request = axum::http::Request::put("/v1/copies")
        .header("authorization", format!("Bearer {pc}"))
        .header("x-botloft-sha256", sha(data))
        .header("x-botloft-key", "nope")
        .header("content-length", data.len())
        .body(axum::body::Body::from(data.to_vec()))
        .expect("request");
    assert_eq!(s.send(request).await.json()["reason"], "bad_key");
}
