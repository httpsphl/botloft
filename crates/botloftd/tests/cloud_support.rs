//! Reporting a problem and writing to support (spec 52.5), against the real
//! account server running in this process.

mod common;

use common::cloud_server::{CloudServer, cloud_server, cloud_server_support, signed_in};
use common::{Client, RpcFailure, TestDaemon};
use serde_json::{Value, json};

/// The e-mails support got, not the ones that signed the owner in.
fn relayed(cloud: &CloudServer) -> Vec<botloft_cloud::Mail> {
    let mut mails = cloud.outbox.sent();
    mails.retain(|mail| mail.subject.starts_with("[Botloft]"));
    mails
}

async fn fails(app: &mut Client, params: Value) -> RpcFailure {
    app.call("cloud.support", params)
        .await
        .expect_err("the call is refused")
}

#[tokio::test]
async fn a_report_goes_to_support_with_the_note_and_the_details() {
    let cloud = cloud_server_support().await;
    let (_t, mut app) = signed_in(&cloud).await;

    let done = app
        .call(
            "cloud.support",
            json!({
                "kind": "problem",
                "text": "I was opening the chat",
                "details": "Botloft 1.2.3\nTypeError: x is undefined",
            }),
        )
        .await
        .expect("support");
    assert!(done.is_null());

    let mails = relayed(&cloud);
    assert_eq!(mails.len(), 1);
    let mail = &mails[0];
    assert_eq!(mail.to, "support@example.org");
    assert_eq!(mail.reply_to.as_deref(), Some("ana@exemplo.com"));
    assert!(mail.subject.contains("Problem report"));
    assert!(mail.body.contains("I was opening the chat"));
    assert!(mail.body.contains("TypeError: x is undefined"));
}

#[tokio::test]
async fn a_message_goes_to_support_with_a_language() {
    let cloud = cloud_server_support().await;
    let (_t, mut app) = signed_in(&cloud).await;
    app.call("session.setLocale", json!({ "locale": "pt-BR" }))
        .await
        .expect("locale");
    app.call(
        "cloud.support",
        json!({ "kind": "message", "text": "How do I move an agent?" }),
    )
    .await
    .expect("support");
    let mails = relayed(&cloud);
    assert_eq!(mails.len(), 1);
    assert!(mails[0].subject.contains("Message"));
    assert!(mails[0].body.contains("How do I move an agent?"));
    assert!(mails[0].body.contains("Language: pt-BR"));
}

#[tokio::test]
async fn what_is_empty_or_too_long_is_refused_before_the_network() {
    // A server with no support address answers `no_support` to anything that
    // reaches it, so `bad_report` and `too_big` can only come from this side.
    let cloud = cloud_server().await;
    let (_t, mut app) = signed_in(&cloud).await;
    for params in [
        json!({ "kind": "message", "text": "   ", "details": "some details" }),
        json!({ "kind": "problem", "text": "", "details": "" }),
    ] {
        let out = fails(&mut app, params).await;
        assert_eq!(out.reason, "bad_report");
    }
    let long = "x".repeat(4_001);
    let out = fails(&mut app, json!({ "kind": "message", "text": long })).await;
    assert_eq!(out.reason, "too_big");
    let long = "x".repeat(12_001);
    let out = fails(&mut app, json!({ "kind": "problem", "details": long })).await;
    assert_eq!(out.reason, "too_big");
    assert!(relayed(&cloud).is_empty(), "nothing reached the server");
}

#[tokio::test]
async fn without_an_account_nothing_is_sent() {
    let cloud = cloud_server_support().await;
    let t = TestDaemon::start_with_cloud(&cloud.url).await;
    let mut app = t.session().await;
    let out = fails(&mut app, json!({ "kind": "message", "text": "hello" })).await;
    assert_eq!(out.reason, "not_signed_in");
    assert!(relayed(&cloud).is_empty());
}

#[tokio::test]
async fn a_server_without_a_support_address_says_so() {
    let cloud = cloud_server().await;
    let (_t, mut app) = signed_in(&cloud).await;
    let out = fails(&mut app, json!({ "kind": "message", "text": "hello" })).await;
    assert_eq!(out.reason, "no_support");
}

#[tokio::test]
async fn a_computer_the_server_no_longer_knows_is_signed_out_and_nothing_is_sent() {
    let cloud = cloud_server_support().await;
    let (t, mut app) = signed_in(&cloud).await;
    // Another computer removed this one: its token no longer works.
    let path = t.paths.secrets().join("cloud.json");
    let mut kept: Value =
        serde_json::from_str(&std::fs::read_to_string(&path).expect("read")).expect("json");
    kept["token"] = json!("a-token-the-server-does-not-know");
    std::fs::write(&path, kept.to_string()).expect("write");

    let out = fails(&mut app, json!({ "kind": "message", "text": "hello" })).await;
    assert_eq!(out.reason, "signed_out");
    app.notification("cloud.signed_out").await;
    assert!(!path.exists());
    assert!(relayed(&cloud).is_empty(), "nothing was relayed");
}

#[tokio::test]
async fn the_servers_brake_reaches_the_app() {
    let cloud = cloud_server_support().await;
    let (_t, mut app) = signed_in(&cloud).await;
    // Ten an hour for each account (spec 52.6).
    for n in 0..10 {
        app.call(
            "cloud.support",
            json!({ "kind": "message", "text": format!("message {n}") }),
        )
        .await
        .expect("support");
    }
    let out = fails(&mut app, json!({ "kind": "message", "text": "one more" })).await;
    assert_eq!(out.reason, "rate_limited");
    assert_eq!(relayed(&cloud).len(), 10);
}
