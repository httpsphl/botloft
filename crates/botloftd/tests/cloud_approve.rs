//! A new computer asks the account's other computers for the copy key, and
//! the owner agrees on one of them (spec 47.4). Two daemons and the real
//! account server run in this process; the server only passes the sealed key.

mod common;

use std::time::Duration;

use common::cloud_server::{CloudServer, cloud_server, sign_in};
use common::{Client, TestDaemon};
use serde_json::{Value, json};

async fn status(app: &mut Client) -> Value {
    app.call("cloud.status", Value::Null).await.expect("status")
}

/// A computer signed in by e-mail, past the server's gap between two e-mails.
async fn computer(cloud: &CloudServer) -> (TestDaemon, Client) {
    cloud.clock.advance(61_000);
    let t = TestDaemon::start_with_cloud(&cloud.url).await;
    let mut app = t.session().await;
    sign_in(cloud, &mut app).await;
    (t, app)
}

/// The requests the old computer hears of, once they include `id`.
async fn heard(app: &mut Client, id: &str) -> Value {
    for _ in 0..50 {
        let note = app.notification("cloud.key_requests").await;
        if let Some(found) = note["requests"]
            .as_array()
            .and_then(|list| list.iter().find(|request| request["id"] == id))
        {
            return found.clone();
        }
    }
    panic!("the request was never heard of");
}

/// Asks until the request is no longer waiting.
async fn settled(app: &mut Client) -> Value {
    for _ in 0..100 {
        let check = app
            .call("cloud.key_ask_check", Value::Null)
            .await
            .expect("check");
        if check["state"] != "waiting" {
            return check;
        }
        tokio::time::sleep(Duration::from_millis(30)).await;
    }
    panic!("still waiting");
}

#[tokio::test]
async fn the_old_computer_sees_the_same_code_and_gives_the_key() {
    let cloud = cloud_server().await;
    let (_old, mut old) = computer(&cloud).await;
    assert_eq!(status(&mut old).await["key"], "ready");
    let copy = old.call("cloud.upload", Value::Null).await.expect("copy");

    let (_new, mut new) = computer(&cloud).await;
    assert_eq!(status(&mut new).await["key"], "missing");
    let asked = new.call("cloud.key_ask", Value::Null).await.expect("ask");
    let (id, code) = (asked["id"].as_str().expect("id"), asked["code"].clone());
    assert_eq!(code.as_str().map(str::len), Some(6));

    // The old computer hears of it through the relay, with the same code.
    let request = heard(&mut old, id).await;
    assert_eq!(request["code"], code);
    assert!(request["device"].as_str().is_some_and(|d| !d.is_empty()));
    let listed = old
        .call("cloud.key_requests", Value::Null)
        .await
        .expect("list");
    assert_eq!(listed["requests"][0]["id"], id);

    assert_eq!(
        new.call("cloud.key_ask_check", Value::Null)
            .await
            .expect("check")["state"],
        "waiting"
    );
    old.call("cloud.key_approve", json!({ "id": id }))
        .await
        .expect("approve");
    assert_eq!(settled(&mut new).await["state"], "ready");
    assert_eq!(status(&mut new).await["key"], "ready");

    // The old computer's copy opens here with no passphrase.
    let down = new
        .call("cloud.download", json!({ "id": copy["id"] }))
        .await
        .expect("download");
    new.call("backup.stage", json!({ "path": down["path"] }))
        .await
        .expect("stage");
    new.call("backup.cancel", Value::Null)
        .await
        .expect("cancel");
}

#[tokio::test]
async fn a_request_the_owner_did_not_make_is_refused_and_the_asker_is_told() {
    let cloud = cloud_server().await;
    let (_old, mut old) = computer(&cloud).await;
    assert_eq!(status(&mut old).await["key"], "ready");
    let (_new, mut new) = computer(&cloud).await;
    let asked = new.call("cloud.key_ask", Value::Null).await.expect("ask");
    let id = asked["id"].as_str().expect("id");
    heard(&mut old, id).await;
    old.call("cloud.key_refuse", json!({ "id": id }))
        .await
        .expect("refuse");
    assert_eq!(settled(&mut new).await["state"], "refused");
    assert_eq!(status(&mut new).await["key"], "missing");
    let after = old
        .call("cloud.key_requests", Value::Null)
        .await
        .expect("list");
    assert_eq!(after["requests"], json!([]));

    // Asking again and giving up leaves nothing for the old computer.
    let again = new.call("cloud.key_ask", Value::Null).await.expect("ask");
    heard(&mut old, again["id"].as_str().expect("id")).await;
    new.call("cloud.key_ask_cancel", Value::Null)
        .await
        .expect("cancel");
    let gone = old
        .call("cloud.key_requests", Value::Null)
        .await
        .expect("list");
    assert_eq!(gone["requests"], json!([]));
    let refused = old
        .call("cloud.key_approve", json!({ "id": again["id"] }))
        .await
        .expect_err("gone");
    assert_eq!(refused.reason, "request_expired");
}
