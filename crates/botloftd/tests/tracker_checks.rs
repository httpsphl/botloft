//! A check of something the main assistant follows (spec 49.4): the run's
//! message says where it stands, `tracker_update` saves what changed into
//! the timeline, and what needs the owner leaves them a note.

mod common;

use std::time::Duration;

use common::stream;
use common::trackers::{following, home, run_check, the_tracker, updates};
use serde_json::json;

const SETTLE: Duration = Duration::from_millis(100);

#[tokio::test(flavor = "multi_thread")]
async fn a_check_says_what_changed_and_the_timeline_keeps_it() {
    let mut h = home().await;
    let tracker = following(&mut h).await;

    let early = h
        .mcp
        .tool("tracker_update", json!({ "status": "In transit" }))
        .await
        .expect_err("no run is open");
    assert!(early.contains("works only in a run"), "{early}");

    // The first check.
    let (process, line) = run_check(&mut h, &tracker).await;
    let said = line.to_string();
    assert!(said.contains("tracker_update"), "{said}");
    assert!(said.contains("first check"), "{said}");
    process.emit(stream::replay(&line)).await;
    tokio::time::sleep(SETTLE).await;
    let saved = h
        .mcp
        .tool("tracker_update", json!({ "status": "In transit" }))
        .await
        .expect("saved");
    assert_eq!(saved["saved"], true, "{saved}");
    process.emit(stream::result(false)).await;
    tokio::time::sleep(SETTLE).await;

    let now = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(now["status"], "In transit");
    assert!(now["changedAt"].is_i64(), "{now}");
    assert_eq!(now["attention"], false);
    let timeline = updates(&mut h.app, &tracker).await;
    assert_eq!(timeline.len(), 1, "{timeline:?}");
    assert_eq!(timeline[0]["level"], "change");
    assert_eq!(timeline[0]["text"], "In transit");
    assert!(timeline[0]["runId"].is_string(), "{timeline:?}");

    // The second check knows where it stands.
    let (process, line) = run_check(&mut h, &tracker).await;
    let said = line.to_string();
    assert!(said.contains("Where it stands"), "{said}");
    assert!(said.contains("In transit"), "{said}");
    process.emit(stream::replay(&line)).await;
    tokio::time::sleep(SETTLE).await;
    let same = h
        .mcp
        .tool("tracker_update", json!({ "status": "In transit" }))
        .await
        .expect_err("nothing changed");
    assert!(same.contains("nothing_new"), "{same}");

    let look = json!({ "status": "Held at customs", "attention": true });
    let saved = h.mcp.tool("tracker_update", look).await.expect("saved");
    assert_eq!(saved["saved"], true, "{saved}");
    process.emit(stream::result(false)).await;
    tokio::time::sleep(SETTLE).await;

    let now = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(now["status"], "Held at customs");
    assert_eq!(now["attention"], true);
    let timeline = updates(&mut h.app, &tracker).await;
    assert_eq!(timeline.len(), 2, "{timeline:?}");
    assert_eq!(timeline[0]["level"], "attention");
    assert_eq!(timeline[0]["text"], "Held at customs");

    // The owner was left a note, with what it is and where it stands.
    let open = h
        .app
        .call("questions.list", json!({}))
        .await
        .expect("questions");
    let open = open.as_array().expect("list");
    assert!(
        open.iter().any(|question| {
            let text = question["text"].as_str().unwrap_or_default();
            question["kind"] == "note"
                && text.contains("Parcel from Porto")
                && text.contains("Held at customs")
        }),
        "{open:?}"
    );

    let seen = h
        .app
        .call("trackers.seen", json!({ "trackerId": tracker["id"] }))
        .await
        .expect("seen");
    assert_eq!(seen["attention"], false);
    assert_eq!(the_tracker(&mut h.app, &h.main).await["attention"], false);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_check_with_nothing_new_leaves_the_status_alone() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    let (process, line) = run_check(&mut h, &tracker).await;
    process.emit(stream::replay(&line)).await;
    tokio::time::sleep(SETTLE).await;
    h.mcp
        .tool("nothing_new", json!({}))
        .await
        .expect("nothing new");
    process.emit(stream::result(false)).await;
    tokio::time::sleep(SETTLE).await;

    let now = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(now["status"], "");
    assert!(now["changedAt"].is_null(), "{now}");
    assert!(now["checkedAt"].is_i64(), "{now}");
    assert!(updates(&mut h.app, &tracker).await.is_empty());
}
