//! The feed stops with the main assistant (spec 49.5), however it stops
//! being one: another is chosen, it moves into a crew, it is archived. It
//! is switched off, never archived by that, and it is off when it returns.

mod common;

use std::time::Duration;

use botloft_core::ids::RoutineId;
use botloft_core::protocol::BotState;
use common::bots::text_of;
use common::news::{feed_request, finish_run, run_routine, switched_off};
use common::trackers::{Home, home};
use serde_json::{Value, json};

async fn start(h: &mut Home) -> Value {
    let request = feed_request(&h.main);
    let feed = h.app.call("posts.startFeed", request).await.expect("feed");
    feed["routineId"].clone()
}

async fn routine_of(h: &mut Home, bot: &Value) -> Value {
    let list = h
        .app
        .call("routines.list", json!({ "botId": bot["id"] }))
        .await
        .expect("routines");
    let list = list.as_array().expect("list");
    assert_eq!(list.len(), 1, "{list:?}");
    list[0].clone()
}

async fn feed_routine(h: &mut Home, bot: &Value) -> Value {
    let feed = h
        .app
        .call("posts.feed", json!({ "botId": bot["id"] }))
        .await
        .expect("feed");
    feed["routineId"].clone()
}

#[tokio::test(flavor = "multi_thread")]
async fn choosing_another_main_assistant_switches_the_old_feed_off() {
    let mut h = home().await;
    let routine = start(&mut h).await;
    h.app.forget("routine.changed");
    h.app
        .call("assistants.setMain", json!({ "botId": h.other["id"] }))
        .await
        .expect("another one");
    switched_off(&mut h.app, &routine).await;

    let main = h.main.clone();
    let found = routine_of(&mut h, &main).await;
    assert_eq!(found["enabled"], false, "{found}");
    assert!(found["nextRunAt"].is_null(), "{found}");
    assert!(found["archivedAt"].is_null(), "{found}");
    assert_eq!(feed_routine(&mut h, &main).await, routine);
}

#[tokio::test(flavor = "multi_thread")]
async fn moving_the_main_assistant_into_a_crew_switches_its_feed_off() {
    let mut h = home().await;
    let routine = start(&mut h).await;
    let lead = json!({ "name": "Chief", "role": "Leads", "instructions": "Build" });
    let crew = h
        .app
        .call("crews.create", json!({ "name": "Site", "lead": lead }))
        .await
        .expect("crew");
    h.app.forget("routine.changed");

    let moved = json!({ "botId": h.main["id"], "crewId": crew["id"] });
    h.app.call("bots.move", moved).await.expect("into the crew");
    switched_off(&mut h.app, &routine).await;

    let main = h.main.clone();
    let found = routine_of(&mut h, &main).await;
    assert_eq!(found["enabled"], false, "{found}");
    assert!(found["nextRunAt"].is_null(), "{found}");
    assert!(found["archivedAt"].is_null(), "not archived: {found}");
    assert_eq!(feed_routine(&mut h, &main).await, routine);
    let main = h
        .app
        .call("assistants.main", json!({}))
        .await
        .expect("main");
    assert!(main["botId"].is_null(), "nobody is the main one: {main}");
}

#[tokio::test(flavor = "multi_thread")]
async fn archiving_the_main_assistant_leaves_its_feed_off_when_it_comes_back() {
    let mut h = home().await;
    let routine = start(&mut h).await;
    h.app.forget("routine.changed");

    let main = h.main.clone();
    h.app
        .call("bots.archive", json!({ "botId": main["id"] }))
        .await
        .expect("archive");
    switched_off(&mut h.app, &routine).await;
    // The list leaves archived routines out: read it from the store.
    let id: RoutineId = routine.as_str().expect("id").parse().expect("routine id");
    let found = h.t.daemon.store().routine(&id).expect("routine");
    let found = found.expect("it is kept");
    assert!(!found.enabled && found.next_run_at.is_none(), "{found:?}");
    assert!(found.archived_at.is_some(), "archived with it: {found:?}");
    // An archived routine is no feed.
    assert!(feed_routine(&mut h, &main).await.is_null());

    h.app
        .call("bots.unarchive", json!({ "botId": main["id"] }))
        .await
        .expect("unarchive");
    let found = routine_of(&mut h, &main).await;
    assert!(found["archivedAt"].is_null(), "it comes back: {found}");
    assert_eq!(found["enabled"], false, "still off: {found}");
    assert!(found["nextRunAt"].is_null(), "{found}");
    assert_eq!(feed_routine(&mut h, &main).await, routine);
}

#[tokio::test(flavor = "multi_thread")]
async fn archiving_the_crew_of_the_main_assistant_stops_its_feed_too() {
    let mut h = home().await;
    let routine = start(&mut h).await;
    h.app.forget("routine.changed");
    h.app.forget("assistants.mainChanged");

    let main = h.main.clone();
    let crew = json!({ "crewId": main["crewId"] });
    h.app
        .call("crews.archive", crew.clone())
        .await
        .expect("archive");
    switched_off(&mut h.app, &routine).await;
    let told = h.app.notification("assistants.mainChanged").await;
    assert!(told["botId"].is_null(), "nobody is the main one: {told}");

    h.app.call("crews.unarchive", crew).await.expect("back");
    let found = routine_of(&mut h, &main).await;
    assert!(found["archivedAt"].is_null(), "it comes back: {found}");
    assert_eq!(found["enabled"], false, "still off: {found}");
    assert!(found["nextRunAt"].is_null(), "{found}");
    let now = h
        .app
        .call("assistants.main", json!({}))
        .await
        .expect("main");
    assert!(now["botId"].is_null(), "not chosen again by itself: {now}");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_feed_switched_on_again_for_a_former_main_assistant_is_an_ordinary_routine() {
    let mut h = home().await;
    let routine = start(&mut h).await;
    let id = h.main["id"].as_str().expect("id").to_owned();
    let starts = |h: &Home| {
        let all = h.t.runtime.processes();
        let of = all
            .iter()
            .filter(|p| p.env("BOTLOFT_BOT_ID").as_deref() == Some(&id));
        of.count()
    };
    let before = starts(&h);
    h.app.forget("routine.changed");
    h.app
        .call("assistants.setMain", json!({ "botId": null }))
        .await
        .expect("none");
    switched_off(&mut h.app, &routine).await;
    // It starts again with its new rules before it runs anything.
    for _ in 0..500 {
        if starts(&h) > before {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(starts(&h) > before, "it starts again");
    h.t.until_state(&h.main, BotState::Idle).await;

    let on = json!({ "routineId": routine, "enabled": true });
    h.app.call("routines.setEnabled", on).await.expect("on");
    let (process, line) = run_routine(&mut h, &routine).await;
    let said = text_of(&line);
    assert!(
        said.contains("Tell me what is new about gardening."),
        "{said}"
    );
    assert!(!said.contains("writes the owner's news"), "{said}");
    assert!(!said.contains("post_news"), "{said}");
    finish_run(&process, &line).await;
}
