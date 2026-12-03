//! The automatic copies (spec 47.5), against the real account server running
//! in this process. The daemon's clock is moved by hand; `tick` is one pass
//! of the loop that runs in the real daemon.

mod common;

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::BackupScope;
use botloftd::autobackup::{MemorySecrets, SecretStore, tick};
use botloftd::backup::copy_key::CopyKey;
use botloftd::backup::restore;
use botloftd::backup::seal::Lock;
use botloftd::clock::Clock;
use botloftd::paths::Paths;
use common::cloud_server::{cloud_server, sign_in, signed_in};
use common::{Client, TestDaemon};
use serde_json::{Value, json};

const QUARTER: Duration = Duration::from_secs(15 * 60);
const HOUR: Duration = Duration::from_secs(3600);

/// One pass of the loop, on the blocking pool as in the daemon.
async fn look(t: &TestDaemon) {
    let daemon = Arc::clone(&t.daemon);
    tokio::task::spawn_blocking(move || tick(&daemon))
        .await
        .expect("a pass");
}

async fn copies(app: &mut Client) -> Vec<Value> {
    app.call("cloud.copies", Value::Null).await.expect("copies")["copies"]
        .as_array()
        .expect("a list")
        .clone()
}

async fn status(app: &mut Client) -> Value {
    app.call("autobackup.status", Value::Null)
        .await
        .expect("status")
}

/// A crew with a bot whose memory the copy carries; returns the memory file.
async fn a_bot_with_memory(t: &TestDaemon, app: &mut Client) -> PathBuf {
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let bot = json!({ "crewId": crew["id"], "name": "Scout", "role": "Finds", "instructions": "" });
    app.call("bots.create", bot).await.expect("bot");
    let memory = t.paths.crew_dir("ops").join("scout").join("CLAUDE.md");
    fs::write(&memory, "The client likes short reports.").expect("memory");
    memory
}

/// The account's key as this computer keeps it.
fn key_of(t: &TestDaemon) -> CopyKey {
    let saved: Value =
        serde_json::from_slice(&fs::read(t.paths.secrets().join("cloud.json")).expect("sign-in"))
            .expect("json");
    CopyKey::from_text(saved["key"].as_str().expect("a key")).expect("key")
}

fn ms(by: Duration) -> i64 {
    i64::try_from(by.as_millis()).expect("fits")
}

#[tokio::test]
async fn copies_go_up_by_themselves_when_something_changed_at_most_once_an_hour() {
    let cloud = cloud_server().await;
    let (t, mut app) = signed_in(&cloud).await;
    let memory = a_bot_with_memory(&t, &mut app).await;

    // Signed in: nothing to turn on; the first pass makes the key and sends.
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);
    let sent_at = t.clock.now_ms();
    let after = status(&mut app).await;
    assert_eq!(after["enabled"], true);
    assert_eq!(after["lastOkAt"], sent_at);
    assert_eq!(after["nextAt"], sent_at + ms(HOUR));

    // Something changed, but the hour is not over.
    fs::write(&memory, "The client likes long reports.").expect("changed");
    t.clock.advance(QUARTER * 2);
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);

    // The hour is over, and what changed goes up.
    t.clock.advance(QUARTER * 3);
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 2);

    // Its time again and nothing changed: it looks and sends nothing, and
    // looks again in a quarter of an hour.
    t.clock.advance(HOUR + QUARTER);
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 2);
    assert_eq!(
        status(&mut app).await["nextAt"],
        t.clock.now_ms() + ms(QUARTER)
    );

    // The copy is sealed with the account's key, says which, and is light.
    let newest = copies(&mut app).await[0].clone();
    assert_eq!(newest["keyId"], key_of(&t).id());
    assert!(newest["device"].as_str().is_some_and(|d| !d.is_empty()));
    let downloaded = app
        .call("cloud.download", json!({ "id": newest["id"] }))
        .await
        .expect("download");
    let file = PathBuf::from(downloaded["path"].as_str().expect("path"));
    let elsewhere = tempfile::tempdir().expect("dir");
    let paths = Paths::new(elsewhere.path().join("home"), elsewhere.path().join("work"));
    let stranger = CopyKey::generate().expect("other");
    assert!(restore::stage(&paths, &file, Lock::Key(&stranger)).is_err());
    let manifest = restore::stage(&paths, &file, Lock::Key(&key_of(&t))).expect("stage");
    assert_eq!(manifest.scope, BackupScope::Light);
}

#[tokio::test]
async fn what_changes_by_itself_does_not_make_a_copy() {
    let cloud = cloud_server().await;
    let (t, mut app) = signed_in(&cloud).await;
    a_bot_with_memory(&t, &mut app).await;
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);
    // The bot ran a turn: its model and next run moved, nothing the owner made.
    t.clock.advance(HOUR * 2);
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);
}

#[tokio::test]
async fn a_copy_sent_by_hand_counts_for_the_automatic_one() {
    let cloud = cloud_server().await;
    let (t, mut app) = signed_in(&cloud).await;
    a_bot_with_memory(&t, &mut app).await;
    app.call("cloud.upload", Value::Null)
        .await
        .expect("by hand");
    assert_eq!(
        status(&mut app).await["nextAt"],
        t.clock.now_ms() + ms(HOUR)
    );
    t.clock.advance(HOUR * 2);
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1, "nothing new to send");
}

#[tokio::test]
async fn without_the_account_nothing_goes_and_leaving_it_starts_afresh() {
    let cloud = cloud_server().await;
    let t = TestDaemon::start_with_cloud(&cloud.url).await;
    let mut app = t.session().await;
    a_bot_with_memory(&t, &mut app).await;
    look(&t).await;
    let off = status(&mut app).await;
    assert_eq!(off, json!({ "enabled": false }));

    sign_in(&cloud, &mut app).await;
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);
    app.forget("autobackup.changed");
    app.call("cloud.signout", Value::Null)
        .await
        .expect("sign out");
    let left = app.notification("autobackup.changed").await;
    assert_eq!(left["enabled"], false);
    assert!(left["lastOkAt"].is_null());
}

#[tokio::test]
async fn the_old_passphrase_leaves_the_credential_store_once_the_keys_copies_go_up() {
    let cloud = cloud_server().await;
    let secrets = Arc::new(MemorySecrets::new());
    secrets
        .save("correct horse battery")
        .expect("old passphrase");
    let t = TestDaemon::start_with_secrets(&cloud.url, secrets.clone()).await;
    let mut app = t.session().await;
    sign_in(&cloud, &mut app).await;
    a_bot_with_memory(&t, &mut app).await;
    look(&t).await;
    assert_eq!(copies(&mut app).await.len(), 1);
    assert_eq!(secrets.load().expect("load"), None);
    let saved = fs::read_to_string(t.paths.home.join("autobackup.json")).expect("saved");
    assert!(!saved.contains("correct horse"));
}

#[tokio::test]
async fn a_try_without_a_connection_is_made_again_in_a_quarter_of_an_hour() {
    // Signed in to a server that is not there: nothing listens on port 1.
    let url = "http://127.0.0.1:1";
    let t = TestDaemon::start_with_cloud(url).await;
    let mut app = t.session().await;
    fs::create_dir_all(t.paths.secrets()).expect("secrets");
    let key = CopyKey::generate().expect("key");
    let account = json!({
        "url": url, "token": "t", "email": "ana@exemplo.com", "device": "d", "key": key.to_text(),
    });
    fs::write(t.paths.secrets().join("cloud.json"), account.to_string()).expect("account");
    a_bot_with_memory(&t, &mut app).await;

    look(&t).await;
    let failed = status(&mut app).await;
    assert_eq!(failed["enabled"], true);
    assert_eq!(failed["lastError"], "offline");
    assert!(failed["lastOkAt"].is_null());
    assert_eq!(failed["nextAt"], t.clock.now_ms() + ms(QUARTER));

    // It does not try before then.
    t.clock.advance(Duration::from_secs(10 * 60));
    look(&t).await;
    assert_eq!(status(&mut app).await["nextAt"], failed["nextAt"]);
}

#[tokio::test]
async fn a_computer_with_nothing_of_the_owners_sends_no_copy() {
    // Seen in the first real test: a new computer sent its empty copy as soon
    // as it had the key, and it became the account's newest.
    let cloud = cloud_server().await;
    let (t, mut app) = signed_in(&cloud).await;
    look(&t).await;
    assert!(
        copies(&mut app).await.is_empty(),
        "only Botloft's own Maker here"
    );
    assert_eq!(status(&mut app).await["enabled"], true);

    a_bot_with_memory(&t, &mut app).await;
    t.clock.advance(Duration::from_secs(16 * 60));
    look(&t).await;
    let sent = copies(&mut app).await;
    assert_eq!(sent.len(), 1);
    assert_eq!(
        sent[0]["fromHere"], true,
        "the gate never offers it back here"
    );
}
