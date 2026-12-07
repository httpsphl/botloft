//! What the main assistant follows for the owner (spec 49.4): `track` waits
//! for the owner, who may change it first; only the main assistant may ask;
//! pausing, ending and archiving follow its routine; and there is a cap.

mod common;

use botloft_core::ids::{BotId, RoutineId};
use botloft_core::protocol::{RoutinesCreateParams, Schedule, TRACKERS_PER_BOT, TrackerKind};
use botloftd::service::trackers::{self, NewTracker};
use common::trackers::{
    Home, allow, following, home, parcel, pending_track, the_tracker, track, trackers_of, updates,
};
use serde_json::{Value, json};

fn routine_of(h: &Home, tracker: &Value) -> botloft_core::protocol::Routine {
    let id: RoutineId = tracker["routineId"]
        .as_str()
        .expect("routine id")
        .parse()
        .expect("routine id");
    h.t.daemon
        .store()
        .routine(&id)
        .expect("read")
        .expect("routine")
}

fn bot_id(bot: &Value) -> BotId {
    bot["id"].as_str().expect("bot id").parse().expect("bot id")
}

/// Makes a tracker for `bot` with no request, as the daemon would.
fn made(h: &Home, bot: &Value, title: &str) {
    let new = NewTracker {
        kind: TrackerKind::Watch,
        category: None,
        routine: RoutinesCreateParams {
            bot_id: bot_id(bot),
            name: title.to_owned(),
            prompt: "Look at the page.".to_owned(),
            schedule: Schedule::Interval { minutes: 60 },
            timezone: "UTC".to_owned(),
            overlap: None,
            missed: None,
        },
    };
    trackers::create(&h.t.daemon, new).expect("tracker");
}

async fn set_state(h: &mut Home, tracker: &Value, state: &str) -> Value {
    h.app
        .call(
            "trackers.setState",
            json!({ "trackerId": tracker["id"], "state": state }),
        )
        .await
        .expect("set state")
}

#[tokio::test(flavor = "multi_thread")]
async fn the_owner_approves_and_the_main_assistant_follows_it() {
    let mut h = home().await;
    let call = track(&h.mcp, parcel());
    let asked = pending_track(&mut h.app).await;
    assert_eq!(asked["summary"], "Parcel from Porto");
    assert!(trackers_of(&mut h.app, &h.main).await.is_empty());

    allow(&mut h.app, &asked).await;
    let created = call.await.expect("task").expect("created");
    assert_eq!(created["created"], true, "{created}");

    let tracker = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(tracker["id"], created["tracker_id"]);
    assert_eq!(tracker["title"], "Parcel from Porto");
    assert_eq!(tracker["kind"], "watch");
    assert_eq!(tracker["state"], "active");
    assert_eq!(tracker["status"], "");
    assert_eq!(tracker["attention"], false);
    assert!(tracker["nextCheckAt"].is_i64(), "{tracker}");

    let routines = h
        .app
        .call("routines.list", json!({ "botId": h.main["id"] }))
        .await
        .expect("routines");
    let routines = routines.as_array().expect("list");
    assert!(
        routines
            .iter()
            .any(|routine| routine["id"] == tracker["routineId"]
                && routine["name"] == "Parcel from Porto"),
        "{routines:?}"
    );

    let mine = h.mcp.tool("my_trackers", json!({})).await.expect("mine");
    let mine = mine["trackers"].as_array().expect("trackers");
    assert_eq!(mine.len(), 1);
    assert_eq!(mine[0]["tracker_id"], tracker["id"]);
    assert_eq!(mine[0]["state"], "active");
}

#[tokio::test(flavor = "multi_thread")]
async fn the_owner_can_change_it_before_approving_it() {
    let mut h = home().await;
    let call = track(&h.mcp, parcel());
    let asked = pending_track(&mut h.app).await;

    // Too often: refused, and the request stays open.
    let mut changed = parcel();
    changed["schedule"] = json!({ "kind": "interval", "minutes": 2 });
    let answer = json!({
        "approvalId": asked["approvalId"], "allow": true, "input": changed.to_string(),
    });
    let refused = h
        .app
        .call("approvals.answer", answer)
        .await
        .expect_err("too often");
    assert!(refused.message.contains("5 minutes"), "{}", refused.message);

    changed["title"] = json!("Parcel from Lisbon");
    changed["schedule"] = json!({ "kind": "weekly", "days": [1, 3], "time": "09:00" });
    let answer = json!({
        "approvalId": asked["approvalId"], "allow": true, "input": changed.to_string(),
    });
    h.app
        .call("approvals.answer", answer)
        .await
        .expect("answer");
    let created = call.await.expect("task").expect("created");
    assert_eq!(created["created"], true, "{created}");
    assert!(created["note"].as_str().expect("note").contains("changed"));

    let tracker = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(tracker["title"], "Parcel from Lisbon");
    let routine = routine_of(&h, &tracker);
    assert_eq!(routine.name, "Parcel from Lisbon");
    assert_eq!(
        serde_json::to_value(&routine.schedule).expect("schedule")["days"],
        json!([1, 3])
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn only_the_main_assistant_follows_things() {
    let mut h = home().await;
    let refused = h
        .other_mcp
        .tool("track", parcel())
        .await
        .expect_err("not the main assistant");
    assert!(refused.contains("main assistant"), "{refused}");
    assert!(trackers_of(&mut h.app, &h.other).await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn pausing_ending_and_archiving_follow_its_routine() {
    let mut h = home().await;
    let tracker = following(&mut h).await;

    let paused = set_state(&mut h, &tracker, "paused").await;
    assert_eq!(paused["state"], "paused");
    assert!(paused["nextCheckAt"].is_null(), "{paused}");
    assert!(!routine_of(&h, &tracker).enabled);

    let active = set_state(&mut h, &tracker, "active").await;
    assert_eq!(active["state"], "active");
    assert!(active["nextCheckAt"].is_i64(), "{active}");
    assert!(routine_of(&h, &tracker).enabled);

    let finish = json!({ "tracker_id": tracker["id"], "reason": "It arrived" });
    let done = h.mcp.tool("finish_tracker", finish).await.expect("finish");
    assert_eq!(done["done"], true, "{done}");
    let now = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(now["state"], "done");
    assert!(now["nextCheckAt"].is_null());
    assert!(routine_of(&h, &tracker).archived_at.is_some());
    let timeline = updates(&mut h.app, &tracker).await;
    assert_eq!(timeline.len(), 1, "{timeline:?}");
    assert_eq!(timeline[0]["level"], "done");
    assert_eq!(timeline[0]["text"], "It arrived");

    // Taken up again, its routine comes back.
    let again = set_state(&mut h, &tracker, "active").await;
    assert_eq!(again["state"], "active");
    assert!(routine_of(&h, &tracker).archived_at.is_none());

    // Renaming its routine renames it.
    let rename = json!({ "routineId": tracker["routineId"], "name": "Parcel from Lisbon" });
    h.app.call("routines.update", rename).await.expect("rename");
    let renamed = the_tracker(&mut h.app, &h.main).await;
    assert_eq!(renamed["title"], "Parcel from Lisbon");

    h.app
        .call("trackers.archive", json!({ "trackerId": tracker["id"] }))
        .await
        .expect("archive");
    assert!(trackers_of(&mut h.app, &h.main).await.is_empty());
    assert!(routine_of(&h, &tracker).archived_at.is_some());
}

#[tokio::test(flavor = "multi_thread")]
async fn one_more_than_the_cap_is_refused_before_the_owner_is_asked() {
    let mut h = home().await;
    for n in 0..TRACKERS_PER_BOT {
        made(&h, &h.main, &format!("Thing {n}"));
    }
    assert_eq!(
        trackers_of(&mut h.app, &h.main).await.len(),
        TRACKERS_PER_BOT as usize
    );
    let refused = h.mcp.tool("track", parcel()).await.expect_err("too many");
    assert!(
        refused.contains(&format!("{TRACKERS_PER_BOT} things are followed already")),
        "{refused}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_deleted_assistant_takes_its_trackers_with_it() {
    let mut h = home().await;
    made(&h, &h.other, "Gym goal");
    assert_eq!(trackers_of(&mut h.app, &h.other).await.len(), 1);
    h.app
        .call("bots.delete", json!({ "botId": h.other["id"] }))
        .await
        .expect("delete");
    let all = h
        .app
        .call("trackers.list", json!({}))
        .await
        .expect("trackers");
    assert_eq!(all, json!([]));
}
