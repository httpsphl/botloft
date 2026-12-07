//! The files a computer sends one of its phones (spec 28.14): sealed on the
//! computer, kept here until that phone takes them, 30 minutes at most.

mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use common::{Reply, Server, server, sha};

fn bytes(n: usize, seed: u8) -> Vec<u8> {
    (0..n)
        .map(|i| (i as u8).wrapping_mul(5).wrapping_add(seed))
        .collect()
}

async fn send_to(s: &Server, token: &str, to: &str, data: &[u8]) -> Reply {
    let request = Request::put("/v1/files")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .header("x-botloft-sha256", sha(data))
        .header("x-botloft-to", to)
        .header(header::CONTENT_LENGTH, data.len() as u64);
    s.send(request.body(Body::from(data.to_vec())).expect("request"))
        .await
}

fn id_of(reply: &Reply) -> String {
    reply.json()["id"].as_str().expect("id").to_owned()
}

#[tokio::test]
async fn a_file_from_the_computer_reaches_its_phone_once() {
    let s = server();
    let computer = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let phone = s.pair(&computer, 1).await;
    let data = bytes(4000, 2);

    let before = s.clock.now();
    let put = send_to(&s, &computer, &phone.device, &data).await;
    assert_eq!(put.status, StatusCode::CREATED, "{}", put.body);
    let expires = put.json()["expires"].as_i64().expect("expires");
    assert!((before..=s.clock.now()).contains(&(expires - 30 * 60_000)));
    let path = format!("/v1/files/{}", id_of(&put));

    // The computer that sent it does not get it back.
    let (by_computer, _, _) = s.fetch(&path, &computer, None).await;
    assert_eq!(by_computer, StatusCode::NOT_FOUND);
    let (status, headers, body) = s.fetch(&path, &phone.token, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, data);
    assert_eq!(headers["x-botloft-sha256"], sha(&data).as_str());

    let taken = s.authed("DELETE", &path, &phone.token).await;
    assert_eq!(taken.status, StatusCode::NO_CONTENT);
    let (again, _, _) = s.fetch(&path, &phone.token, None).await;
    assert_eq!(again, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_computer_sends_only_to_a_phone_of_its_own() {
    let s = server();
    let computer = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let phone = s.pair(&computer, 1).await;
    s.clock.advance(61_000);
    let other = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let strangers = s.sign_in("bia@exemplo.com", "2.2.2.2").await;
    let their_phone = s.pair(&strangers, 2).await;
    let data = bytes(100, 9);

    for (token, to) in [
        // Another computer of the same account.
        (&other, phone.device.as_str()),
        // A phone of another account.
        (&computer, their_phone.device.as_str()),
        // Nobody, or not a phone.
        (&computer, "dev_nobody"),
    ] {
        let put = send_to(&s, token, to, &data).await;
        assert_eq!(put.status, StatusCode::FORBIDDEN, "{}", put.body);
        assert_eq!(put.json()["reason"], "wrong_device");
    }
    // A phone names no one: it sends to its own computer only.
    let up = send_to(&s, &phone.token, &their_phone.device, &data).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);
    let path = format!("/v1/files/{}", id_of(&up));
    let (status, _, _) = s.fetch(&path, &computer, None).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = s.fetch(&path, &their_phone.token, None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_file_the_phone_never_takes_runs_out_in_half_an_hour() {
    let s = server();
    let computer = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let phone = s.pair(&computer, 1).await;
    let id = id_of(&send_to(&s, &computer, &phone.device, &bytes(50, 1)).await);
    s.clock.advance(30 * 60_000);
    let (status, _, _) = s
        .fetch(&format!("/v1/files/{id}"), &phone.token, None)
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let next = send_to(&s, &computer, &phone.device, &bytes(10, 2)).await;
    assert_eq!(next.status, StatusCode::CREATED, "{}", next.body);
    assert!(
        s.store.read(&format!("1/files/{id}"), None).await.is_err(),
        "the sweep took the bytes"
    );
}

#[tokio::test]
async fn thirty_files_wait_for_a_phone_at_most() {
    let s = server();
    let computer = s.sign_in("ana@exemplo.com", "1.1.1.1").await;
    let phone = s.pair(&computer, 1).await;
    let mut first = None;
    for n in 0..30u8 {
        let put = send_to(&s, &computer, &phone.device, &bytes(10, n)).await;
        assert_eq!(put.status, StatusCode::CREATED, "{}", put.body);
        first.get_or_insert_with(|| id_of(&put));
    }
    let full = send_to(&s, &computer, &phone.device, &bytes(10, 99)).await;
    assert_eq!(full.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(full.json()["reason"], "queue_full");
    // What the phone sends its computer does not count here.
    let up = send_to(&s, &phone.token, "", &bytes(10, 98)).await;
    assert_eq!(up.status, StatusCode::CREATED, "{}", up.body);

    let path = format!("/v1/files/{}", first.expect("a file"));
    let taken = s.authed("DELETE", &path, &phone.token).await;
    assert_eq!(taken.status, StatusCode::NO_CONTENT);
    let room = send_to(&s, &computer, &phone.device, &bytes(10, 97)).await;
    assert_eq!(room.status, StatusCode::CREATED, "{}", room.body);
}
