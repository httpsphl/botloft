//! Checks that share a turn, and what cannot be taken up again (spec 49.4).

mod common;

use std::time::Duration;

use common::stream;
use common::trackers::*;
use serde_json::{Value, json};

/// The main assistant follows one more thing, under `title`.
async fn also_following(h: &mut Home, title: &str) -> Value {
    let mut wanted = parcel();
    wanted["title"] = json!(title);
    let call = track(&h.mcp, wanted);
    let asked = pending_track(&mut h.app).await;
    allow(&mut h.app, &asked).await;
    call.await.expect("task").expect("created");
    let list = trackers_of(&mut h.app, &h.main).await;
    let found = list.into_iter().find(|tracker| tracker["title"] == title);
    found.expect("the new tracker")
}

async fn latest_run(h: &mut Home, tracker: &Value) -> Value {
    let runs = h
        .app
        .call(
            "routines.runs",
            json!({ "routineId": tracker["routineId"] }),
        )
        .await
        .expect("runs");
    runs[0].clone()
}

#[tokio::test(flavor = "multi_thread")]
async fn two_checks_in_one_turn_say_which_one_changed() {
    let mut h = home().await;
    let parcel = following(&mut h).await;
    let flight = also_following(&mut h, "Flight to Lisbon").await;

    // The second check arrives while the first one's turn is open.
    let (process, first) = run_check(&mut h, &parcel).await;
    process.emit(stream::replay(&first)).await;
    let (_, second) = run_check(&mut h, &flight).await;
    let id = flight["id"].as_str().expect("id");
    assert!(
        second.to_string().contains(id),
        "each message names its own"
    );
    process.emit(stream::replay(&second)).await;
    tokio::time::sleep(Duration::from_millis(100)).await;

    let unclear = h
        .mcp
        .tool("tracker_update", json!({ "status": "R$ 900" }))
        .await
        .expect_err("which one");
    assert!(unclear.contains("tracker_id"), "{unclear}");
    h.mcp
        .tool(
            "tracker_update",
            json!({ "status": "R$ 900", "tracker_id": id }),
        )
        .await
        .expect("saved");
    // Nothing new is for the other check only.
    h.mcp.tool("nothing_new", json!({})).await.expect("quiet");
    process.emit(stream::result(false)).await;
    tokio::time::sleep(Duration::from_millis(100)).await;

    let list = trackers_of(&mut h.app, &h.main).await;
    let status = |title: &str| {
        let found = list.iter().find(|tracker| tracker["title"] == title);
        found.expect("tracker")["status"].clone()
    };
    assert_eq!(status("Flight to Lisbon"), "R$ 900");
    assert_eq!(status("Parcel from Porto"), "");
    assert_eq!(latest_run(&mut h, &flight).await["nothingNew"], false);
    assert_eq!(latest_run(&mut h, &parcel).await["nothingNew"], true);
}

#[tokio::test(flavor = "multi_thread")]
async fn what_left_the_list_cannot_be_taken_up_again() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    let id = json!({ "trackerId": tracker["id"] });
    h.app
        .call("trackers.archive", id.clone())
        .await
        .expect("archive");

    let again = json!({ "trackerId": tracker["id"], "state": "active" });
    let refused = h.app.call("trackers.setState", again).await;
    let refused = refused.expect_err("it left the list");
    assert!(
        refused.message.contains("taken off the list"),
        "{refused:?}"
    );
    // Its routine stays stopped.
    let routines = h
        .app
        .call("routines.list", json!({ "botId": h.main["id"] }))
        .await
        .expect("routines");
    assert_eq!(routines.as_array().map(Vec::len), Some(0), "{routines}");
}

#[tokio::test(flavor = "multi_thread")]
async fn ended_while_its_agent_was_archived_it_stays_stopped() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    let bot = json!({ "botId": h.main["id"] });
    h.app
        .call("bots.archive", bot.clone())
        .await
        .expect("archive");
    let done = json!({ "trackerId": tracker["id"], "state": "done" });
    let ended = h.app.call("trackers.setState", done).await.expect("done");
    assert_eq!(ended["state"], "done");

    // Back with its agent come the routines archived with it, not this one.
    h.app
        .call("bots.unarchive", bot.clone())
        .await
        .expect("back");
    let routines = h.app.call("routines.list", bot).await.expect("routines");
    assert_eq!(routines.as_array().map(Vec::len), Some(0), "{routines}");
}
