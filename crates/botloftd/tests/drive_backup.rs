//! The full backup in the owner's Google Drive (spec 47.11): sent in pieces
//! to the app's hidden folder, sealed with the account's key, brought back on
//! another computer of the account and opened with `backup.stage`. The Drive
//! is the Google account the owner picks on Google's page, which need not be
//! the account's own. A stand-in plays Google; the real account server runs
//! in this process.

mod common;

use common::cloud_server::{CloudServer, cloud_server_google, sign_in};
use common::google::FakeGoogle;
use common::{Client, TestDaemon};
use reqwest::Url;
use serde_json::{Value, json};

fn param(url: &Url, name: &str) -> String {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
        .unwrap_or_default()
}

/// A computer signed in with Google as `g-1`: the sign-in leaves the Drive's
/// access for its hour.
async fn google_computer(cloud: &CloudServer, google: &FakeGoogle) -> (TestDaemon, Client) {
    let t = TestDaemon::start_with_google(&cloud.url, &google.base).await;
    let mut app = t.session().await;
    let started = app
        .call("cloud.signin_google", json!({}))
        .await
        .expect("google");
    let page = Url::parse(started["url"].as_str().expect("url")).expect("parse");
    google.approve(
        "code-1",
        &param(&page, "code_challenge"),
        &param(&page, "redirect_uri"),
        google.id_token("g-1", "ana@exemplo.com"),
    );
    let back = format!(
        "{}/google/done?state={}&code=code-1",
        t.http(),
        param(&page, "state")
    );
    reqwest::get(back).await.expect("back");
    app.notification("cloud.signed_in").await;
    (t, app)
}

/// Google's page for the Drive (its account chooser with `choose`), coming
/// back with `email`'s Google account: the page, and how it ended.
async fn connect(
    t: &TestDaemon,
    app: &mut Client,
    google: &FakeGoogle,
    choose: bool,
    email: &str,
) -> (Url, Value) {
    let started = app
        .call("drive.connect", json!({ "choose": choose }))
        .await
        .expect("connect");
    let page = Url::parse(started["url"].as_str().expect("url")).expect("parse");
    assert!(param(&page, "scope").contains("drive.appdata"), "{page}");
    google.approve(
        "code-2",
        &param(&page, "code_challenge"),
        &param(&page, "redirect_uri"),
        google.id_token("g-2", email),
    );
    let back = format!(
        "{}/google/done?state={}&code=code-2",
        t.http(),
        param(&page, "state")
    );
    let shown = reqwest::get(back)
        .await
        .expect("back")
        .text()
        .await
        .expect("text");
    let connected = app.notification("drive.connected").await;
    if connected["ok"] == true {
        assert!(shown.contains("Google Drive"), "{shown}");
    }
    (page, connected)
}

async fn drive_account(app: &mut Client) -> Value {
    let status = app
        .call("cloud.status_quick", Value::Null)
        .await
        .expect("status");
    status.get("driveAccount").cloned().unwrap_or(Value::Null)
}

#[tokio::test]
async fn a_full_backup_goes_to_the_drive_and_opens_on_another_computer() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (_first, mut one) = google_computer(&cloud, &google).await;
    // Signed in with Google: its own Drive keeps the backups.
    assert_eq!(drive_account(&mut one).await, "ana@exemplo.com");

    let sent = one.call("drive.backup", Value::Null).await.expect("backup");
    assert_eq!(sent["fromHere"], true);
    let full = google.full();
    assert_eq!(full.files.len(), 1);
    assert_eq!(sent["id"], full.files[0].id.as_str());
    assert_eq!(sent["size"], full.files[0].content.len() as u64);
    assert!(full.pieces >= 1);
    let props = &full.files[0].props;
    assert_eq!(props["kind"], "botloft-full");
    assert_eq!(props["sha256"].as_str().map(str::len), Some(64));

    // The second computer finds the key in the Drive, then the backup.
    let (_second, mut two) = google_computer(&cloud, &google).await;
    let listed = two.call("drive.backups", Value::Null).await.expect("list");
    let backups = listed["backups"].as_array().expect("backups");
    assert_eq!(backups.len(), 1);
    assert_eq!(backups[0]["id"], sent["id"]);
    let down = two
        .call("drive.download", json!({ "id": sent["id"] }))
        .await
        .expect("download");
    let path = down["path"].as_str().expect("path").replace('\\', "/");
    assert!(path.ends_with("cloud-download/copy.botloft"), "{path}");
    let staged = two
        .call("backup.stage", json!({ "path": down["path"] }))
        .await
        .expect("stage");
    assert_eq!(staged["scope"], "full");
    two.call("backup.cancel", Value::Null)
        .await
        .expect("cancel");

    two.call("drive.delete", json!({ "id": sent["id"] }))
        .await
        .expect("delete");
    assert!(google.full().files.is_empty());
    // One already gone is fine.
    two.call("drive.delete", json!({ "id": sent["id"] }))
        .await
        .expect("delete again");
}

#[tokio::test]
async fn the_drive_keeps_the_newest_three() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let oldest = google.add_full("Notebook", 1_000);
    google.add_full("Notebook", 2_000);
    google.add_full("Notebook", 3_000);
    let (_t, mut app) = google_computer(&cloud, &google).await;

    let sent = app.call("drive.backup", Value::Null).await.expect("backup");
    let ids: Vec<String> = google
        .full()
        .files
        .into_iter()
        .map(|file| file.id)
        .collect();
    assert_eq!(ids.len(), 3, "{ids:?}");
    assert!(!ids.contains(&oldest), "{ids:?}");
    assert!(ids.iter().any(|id| *id == sent["id"]), "{ids:?}");

    let listed = app.call("drive.backups", Value::Null).await.expect("list");
    let backups = listed["backups"].as_array().expect("backups");
    assert_eq!(backups[0]["id"], sent["id"], "newest first");
    assert_eq!(backups[2]["created"], 2_000);
    assert_eq!(backups[2]["device"], "Notebook");
}

#[tokio::test]
async fn the_backups_go_to_the_google_account_the_owner_picks() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let t = TestDaemon::start_with_google(&cloud.url, &google.base).await;
    let mut app = t.session().await;
    // An account made with an e-mail, which may have no Google account.
    sign_in(&cloud, &mut app).await;
    assert_eq!(drive_account(&mut app).await, Value::Null);

    let refused = app
        .call("drive.backups", Value::Null)
        .await
        .expect_err("no access yet");
    assert_eq!(refused.reason, "needs_google");

    // Nobody picked yet: Google's chooser, and any Google account will do.
    let picked = "ana.backup@gmail.example";
    let (page, first) = connect(&t, &mut app, &google, false, picked).await;
    assert_eq!(param(&page, "prompt"), "select_account");
    assert_eq!(param(&page, "login_hint"), "");
    assert_eq!(first["ok"], true);
    assert_eq!(drive_account(&mut app).await, picked);
    let listed = app.call("drive.backups", Value::Null).await.expect("list");
    assert_eq!(listed["backups"], json!([]));

    // From then on the page goes straight to it...
    let (page, _) = connect(&t, &mut app, &google, false, picked).await;
    assert_eq!(param(&page, "login_hint"), picked);
    assert_eq!(param(&page, "prompt"), "");

    // ...until the owner switches to another one.
    let other = "ana.outra@gmail.example";
    let (page, switched) = connect(&t, &mut app, &google, true, other).await;
    assert_eq!(param(&page, "prompt"), "select_account");
    assert_eq!(param(&page, "login_hint"), "");
    assert_eq!(switched["ok"], true);
    assert_eq!(drive_account(&mut app).await, other);
    app.call("drive.backups", Value::Null)
        .await
        .expect("the other Drive is open");
}

#[tokio::test]
async fn a_full_backup_needs_the_accounts_key() {
    let google = FakeGoogle::start().await;
    let cloud = cloud_server_google(&google.jwks()).await;
    let (_first, _one) = google_computer(&cloud, &google).await;
    // The second computer finds no key in the Drive.
    google.empty_drive();
    let (_second, mut two) = google_computer(&cloud, &google).await;
    let refused = two
        .call("drive.backup", Value::Null)
        .await
        .expect_err("no key");
    assert_eq!(refused.reason, "no_key");
    assert!(google.full().files.is_empty());
}
