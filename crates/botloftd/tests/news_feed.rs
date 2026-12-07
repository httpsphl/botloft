//! The feed (spec 49.5): the routine that writes the main assistant's news.
//! Only the main assistant has one, it is an ordinary routine afterwards,
//! its run is told what it is for, and it stops with the main assistant.

mod common;

use std::time::Duration;

use common::bots::text_of;
use common::news::{act, feed_request, finish_run, leave, news, run_routine};
use common::trackers::{Home, home};
use serde_json::{Value, json};

const SECOND: Duration = Duration::from_secs(1);

async fn start(h: &mut Home) -> Value {
    let request = feed_request(&h.main);
    h.app.call("posts.startFeed", request).await.expect("feed")
}

async fn feed_of(h: &mut Home, bot: &Value) -> Value {
    let found = h
        .app
        .call("posts.feed", json!({ "botId": bot["id"] }))
        .await;
    found.expect("feed")
}

async fn routines_of(h: &mut Home, bot: &Value) -> Vec<Value> {
    let list = h
        .app
        .call("routines.list", json!({ "botId": bot["id"] }))
        .await;
    list.expect("routines").as_array().expect("list").clone()
}

#[tokio::test(flavor = "multi_thread")]
async fn only_the_main_assistant_starts_a_feed() {
    let mut h = home().await;
    let request = feed_request(&h.other);
    let err = h
        .app
        .call("posts.startFeed", request)
        .await
        .expect_err("not main");
    assert!(err.message.contains("main assistant"), "{err:?}");
    let other = h.other.clone();
    assert!(routines_of(&mut h, &other).await.is_empty());
    assert_eq!(feed_of(&mut h, &other).await["routineId"], Value::Null);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_feed_is_an_enabled_routine_and_a_second_start_is_refused() {
    let mut h = home().await;
    let main = h.main.clone();
    assert_eq!(feed_of(&mut h, &main).await["routineId"], Value::Null);

    let feed = start(&mut h).await;
    assert_eq!(feed["botId"], main["id"]);
    let routine = feed["routineId"].clone();
    assert!(routine.is_string(), "{feed}");
    assert_eq!(feed_of(&mut h, &main).await, feed);
    let routines = routines_of(&mut h, &main).await;
    assert_eq!(routines.len(), 1, "{routines:?}");
    assert_eq!(routines[0]["id"], routine);
    assert_eq!(routines[0]["enabled"], true);
    assert_eq!(routines[0]["name"], "My news");
    assert_eq!(
        routines[0]["prompt"],
        "Tell me what is new about gardening."
    );
    assert_eq!(routines[0]["schedule"]["minutes"], 1440);

    let request = feed_request(&main);
    let err = h
        .app
        .call("posts.startFeed", request)
        .await
        .expect_err("second");
    assert!(err.message.contains("already"), "{err:?}");
    assert_eq!(
        routines_of(&mut h, &main).await.len(),
        1,
        "no second routine"
    );

    // Archived, it is no feed: the owner can start another.
    h.app
        .call("routines.archive", json!({ "routineId": routine }))
        .await
        .expect("archive");
    assert_eq!(feed_of(&mut h, &main).await["routineId"], Value::Null);
    let again = start(&mut h).await;
    assert_ne!(again["routineId"], routine);
    assert_eq!(feed_of(&mut h, &main).await, again);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_feed_needs_a_time_of_its_own_and_a_valid_one() {
    let mut h = home().await;
    let main = h.main.clone();
    let refused = [
        json!({ "kind": "manual" }),
        json!({ "kind": "once", "at": "2099-01-01T08:00" }),
        json!({ "kind": "signal", "name": "go" }),
        json!({ "kind": "wait", "until": 4_102_444_800_000_i64,
                "on": { "what": "file", "path": "C:\\Temp\\x.txt" } }),
    ];
    for schedule in refused {
        let mut request = feed_request(&main);
        request["schedule"] = schedule.clone();
        let err = h
            .app
            .call("posts.startFeed", request)
            .await
            .expect_err("refused");
        assert!(
            err.message.contains("time of its own"),
            "{schedule}: {err:?}"
        );
    }
    // What a routine would refuse, a feed refuses, and no routine stays.
    for (field, value) in [
        ("name", json!("")),
        ("prompt", json!("  ")),
        ("timezone", json!("Mars/Base")),
        ("schedule", json!({ "kind": "cron", "expr": "not a cron" })),
    ] {
        let mut request = feed_request(&main);
        request[field] = value;
        h.app
            .call("posts.startFeed", request)
            .await
            .expect_err(field);
    }
    assert!(routines_of(&mut h, &main).await.is_empty());
    assert_eq!(feed_of(&mut h, &main).await["routineId"], Value::Null);

    let mut weekly = feed_request(&main);
    weekly["schedule"] = json!({ "kind": "weekly", "days": [1, 3], "time": "08:00" });
    h.app.call("posts.startFeed", weekly).await.expect("weekly");
}

#[tokio::test(flavor = "multi_thread")]
async fn the_run_is_told_what_it_is_for_and_what_the_owner_liked() {
    let mut h = home().await;
    let routine = start(&mut h).await["routineId"].clone();

    let (process, line) = run_routine(&mut h, &routine).await;
    let said = text_of(&line);
    assert!(said.contains("This run writes the owner's news"), "{said}");
    assert!(
        said.contains("post_news") && said.contains("nothing_new"),
        "{said}"
    );
    assert!(
        said.contains("Tell me what is new about gardening."),
        "{said}"
    );
    assert!(!said.contains("Lately they liked"), "{said}");
    // It may leave news in this very run.
    process.emit(common::stream::replay(&line)).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    h.mcp
        .tool("post_news", news("From the run"))
        .await
        .expect("in the run");
    h.app.notification("post.changed").await;
    process.emit(common::stream::result(false)).await;
    tokio::time::sleep(Duration::from_millis(100)).await;

    // Six items, each liked a second after the one before; the last is
    // taken off the list and still counts.
    let mut items = Vec::new();
    for n in 1..=6 {
        h.t.clock.advance(SECOND);
        items.push(leave(&mut h, news(&format!("T{n}"))).await);
    }
    for item in &items {
        h.t.clock.advance(SECOND);
        act(&mut h.app, item, "like").await.expect("like");
    }
    act(&mut h.app, &items[5], "dismiss")
        .await
        .expect("dismiss");

    let (process, line) = run_routine(&mut h, &routine).await;
    let said = text_of(&line);
    let liked = "Lately they liked: \"T6\"; \"T5\"; \"T4\"; \"T3\"; \"T2\".";
    assert!(said.contains(liked), "{said}");
    assert!(!said.contains("\"T1\""), "five at most: {said}");
    finish_run(&process, &line).await;

    // Unliking takes one out and the sixth comes back in.
    act(&mut h.app, &items[4], "unlike").await.expect("unlike");
    let (process, line) = run_routine(&mut h, &routine).await;
    let said = text_of(&line);
    let liked = "Lately they liked: \"T6\"; \"T4\"; \"T3\"; \"T2\"; \"T1\".";
    assert!(said.contains(liked), "{said}");
    finish_run(&process, &line).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn another_routine_is_not_told_about_the_news() {
    let mut h = home().await;
    start(&mut h).await;
    let mut other = feed_request(&h.main);
    other["name"] = json!("Something else");
    let made = h.app.call("routines.create", other).await.expect("routine");
    let (_, line) = run_routine(&mut h, &made["id"]).await;
    assert!(!text_of(&line).contains("writes the owner's news"));
}

#[tokio::test(flavor = "multi_thread")]
async fn the_feed_stops_when_the_agent_stops_being_the_main_assistant() {
    let mut h = home().await;
    let main = h.main.clone();
    let routine = start(&mut h).await["routineId"].clone();
    let enabled = |routines: &[Value]| routines[0]["enabled"] == true;
    assert!(enabled(&routines_of(&mut h, &main).await));

    h.app
        .call("assistants.setMain", json!({ "botId": h.other["id"] }))
        .await
        .expect("another one");
    let routines = routines_of(&mut h, &main).await;
    assert_eq!(routines.len(), 1);
    assert!(!enabled(&routines), "switched off: {routines:?}");
    assert!(routines[0]["archivedAt"].is_null(), "not archived");
    assert_eq!(feed_of(&mut h, &main).await["routineId"], routine);

    // Coming back does not switch it on; the owner does.
    h.app
        .call("assistants.setMain", json!({ "botId": main["id"] }))
        .await
        .expect("back");
    assert!(!enabled(&routines_of(&mut h, &main).await));
    h.app
        .call(
            "routines.setEnabled",
            json!({ "routineId": routine, "enabled": true }),
        )
        .await
        .expect("on");
    assert!(enabled(&routines_of(&mut h, &main).await));

    // With none chosen it stops too.
    h.app
        .call("assistants.setMain", json!({ "botId": null }))
        .await
        .expect("none");
    assert!(!enabled(&routines_of(&mut h, &main).await));
}

#[tokio::test(flavor = "multi_thread")]
async fn deleting_the_agent_takes_its_news_and_its_feed() {
    let mut h = home().await;
    let main = h.main.clone();
    start(&mut h).await;
    leave(&mut h, news("One")).await;
    let id: botloft_core::ids::BotId = main["id"].as_str().expect("id").parse().expect("bot id");
    {
        let store = h.t.daemon.store();
        assert_eq!(store.posts(&id, None, 10).expect("posts").len(), 1);
        assert!(store.news_feed(&id).expect("feed").is_some());
    }
    h.app
        .call("bots.delete", json!({ "botId": main["id"] }))
        .await
        .expect("delete");
    let store = h.t.daemon.store();
    assert!(store.posts(&id, None, 10).expect("posts").is_empty());
    assert!(store.news_feed(&id).expect("feed").is_none());
}
