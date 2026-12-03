//! The account's copy key on a second computer (spec 47.2, 47.4): found in
//! the owner's Drive after a Google sign-in, given by the recovery code, or
//! made anew. The real account server and a stand-in Google run in this
//! process; the server never holds the key.

mod common;

use common::cloud_server::{CloudServer, cloud_server, cloud_server_google, sign_in};
use common::google::FakeGoogle;
use common::{Client, TestDaemon};
use reqwest::Url;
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

/// A computer signed in with Google as `g-1`.
async fn google_computer(cloud: &CloudServer, google: &FakeGoogle) -> (TestDaemon, Client) {
    let t = TestDaemon::start_with_google(&cloud.url, &google.base).await;
    let mut app = t.session().await;
    let started = app
        .call("cloud.signin_google", json!({}))
        .await
        .expect("google");
    let page = Url::parse(started["url"].as_str().expect("url")).expect("parse");
    let get = |name: &str| {
        page.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .unwrap_or_default()
    };
    google.approve(
        "code-1",
        &get("code_challenge"),
        &get("redirect_uri"),
        google.id_token("g-1", "ana@exemplo.com"),
    );
    let back = format!(
        "{}/google/done?state={}&code=code-1",
        t.http(),
        get("state")
    );
    reqwest::get(back).await.expect("back");
    app.notification("cloud.signed_in").await;
    (t, app)
}

#[tokio::test]
async fn a_second_computer_opens_the_copies_with_the_recovery_code() {
    let cloud = cloud_server().await;
    let (_first, mut one) = computer(&cloud).await;
    assert_eq!(status(&mut one).await["key"], "ready");
    let made = one
        .call("cloud.recovery_create", Value::Null)
        .await
        .expect("code");
    let code = made["code"].as_str().expect("code").to_owned();
    assert_eq!(status(&mut one).await["recovery"], true);
    let copy = one.call("cloud.upload", Value::Null).await.expect("copy");

    let (_second, mut two) = computer(&cloud).await;
    let here = status(&mut two).await;
    assert_eq!(here["key"], "missing");
    assert_eq!(here["recovery"], true);
    let refused = two
        .call("cloud.upload", Value::Null)
        .await
        .expect_err("no key");
    assert_eq!(refused.reason, "no_key");

    let wrong = two
        .call(
            "cloud.recovery_use",
            json!({ "code": "0000-0000-0000-0000-0000-0000-0000-0000" }),
        )
        .await
        .expect_err("wrong code");
    assert_eq!(wrong.reason, "wrong_code");
    two.call("cloud.recovery_use", json!({ "code": code.to_lowercase() }))
        .await
        .expect("the code");
    assert_eq!(status(&mut two).await["key"], "ready");

    // The first computer's copy opens here with no passphrase.
    let down = two
        .call("cloud.download", json!({ "id": copy["id"] }))
        .await
        .expect("download");
    let staged = two
        .call("backup.stage", json!({ "path": down["path"] }))
        .await
        .expect("stage");
    assert_eq!(staged["scope"], "light");
    two.call("backup.cancel", Value::Null)
        .await
        .expect("cancel");
}

#[tokio::test]
async fn google_keeps_the_key_in_the_owners_drive_for_the_next_computer() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (_first, mut one) = google_computer(&cloud, &google).await;
    assert_eq!(status(&mut one).await["key"], "ready");
    let kept: Value = serde_json::from_str(&google.drive().expect("in the Drive")).expect("json");
    assert_eq!(kept["v"], 1);
    let key_id = kept["key_id"].as_str().expect("id").to_owned();

    // The next computer only signs in.
    let (_second, mut two) = google_computer(&cloud, &google).await;
    assert_eq!(status(&mut two).await["key"], "ready");
    let copy = two.call("cloud.upload", Value::Null).await.expect("copy");
    let listed = two.call("cloud.copies", Value::Null).await.expect("copies");
    assert_eq!(listed["copies"][0]["id"], copy["id"]);
    assert_eq!(listed["copies"][0]["keyId"], key_id);

    // Gone from the Drive: the next Google computer has to bring it another
    // way, and puts it back there once it has it.
    google.empty_drive();
    let (_third, mut three) = google_computer(&cloud, &google).await;
    assert_eq!(status(&mut three).await["key"], "missing");
}

#[tokio::test]
async fn starting_over_makes_a_new_key_and_the_old_computer_needs_it_too() {
    let cloud = cloud_server().await;
    let (_first, mut one) = computer(&cloud).await;
    assert_eq!(status(&mut one).await["key"], "ready");
    one.call("cloud.upload", Value::Null).await.expect("copy");

    let (_second, mut two) = computer(&cloud).await;
    assert_eq!(status(&mut two).await["key"], "missing");
    two.call("cloud.key_reset", Value::Null)
        .await
        .expect("start over");
    assert_eq!(status(&mut two).await["key"], "ready");
    assert_eq!(status(&mut one).await["key"], "missing");

    // The old copy is sealed with the old key: this computer cannot open it.
    let copies = two.call("cloud.copies", Value::Null).await.expect("copies");
    let old = copies["copies"][0]["id"].clone();
    let down = two
        .call("cloud.download", json!({ "id": old }))
        .await
        .expect("download");
    let refused = two
        .call("backup.stage", json!({ "path": down["path"] }))
        .await
        .expect_err("another key");
    assert_eq!(refused.reason, "wrong_key");
}

#[tokio::test]
async fn signing_in_again_to_the_same_account_keeps_the_key() {
    // Seen with the real Google: a second sign-in on a computer that held
    // the key wrote the new sign-in without it, and the key was gone.
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (_t, mut app) = computer(&cloud).await;
    assert_eq!(status(&mut app).await["key"], "ready");
    cloud.clock.advance(61_000);
    sign_in(&cloud, &mut app).await;
    assert_eq!(status(&mut app).await["key"], "ready", "by e-mail");

    // With Google, on an account of its own, and the Drive emptied meanwhile:
    // the computer still has the key and puts it back there.
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (second, mut with_google) = google_computer(&cloud, &google).await;
    assert_eq!(status(&mut with_google).await["key"], "ready");
    google.empty_drive();
    let started = with_google
        .call("cloud.signin_google", json!({}))
        .await
        .expect("google again");
    let page = Url::parse(started["url"].as_str().expect("url")).expect("parse");
    let get = |name: &str| {
        page.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .unwrap_or_default()
    };
    google.approve(
        "code-2",
        &get("code_challenge"),
        &get("redirect_uri"),
        google.id_token("g-1", "ana@exemplo.com"),
    );
    let back = format!(
        "{}/google/done?state={}&code=code-2",
        second.http(),
        get("state")
    );
    reqwest::get(back).await.expect("back");
    with_google.notification("cloud.signed_in").await;
    assert_eq!(
        status(&mut with_google).await["key"],
        "ready",
        "with Google"
    );
    assert!(google.drive().is_some(), "and the Drive has it back");
}

#[tokio::test]
async fn without_the_drive_the_status_says_the_key_is_not_there() {
    // Google's page lets the owner untick the Drive folder: the key then
    // lives only on this computer, and the app asks for a recovery code.
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    google.untick_drive();
    let (_t, mut app) = google_computer(&cloud, &google).await;
    let here = status(&mut app).await;
    assert_eq!(here["key"], "ready");
    assert_eq!(here["withGoogle"], true);
    assert_eq!(here["keyInDrive"], false);
    assert!(google.drive().is_none(), "nothing was written there");

    // With the Drive, the status says it keeps the key.
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (_t, mut app) = google_computer(&cloud, &google).await;
    assert_eq!(status(&mut app).await["keyInDrive"], true);
}
