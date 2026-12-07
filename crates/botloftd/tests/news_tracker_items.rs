//! The item a tracker leaves (spec 49.5), in the corners: the same status
//! again, the icon of each kind, text longer than an item holds, and an
//! agent that is no longer the main assistant.

mod common;

use std::time::Duration;

use botloft_core::protocol::{BotState, POST_TEXT_MAX, POST_TITLE_MAX};
use common::mcp::Mcp;
use common::news::{check, follow, posts_of, settled, try_check};
use common::trackers::{Home, following, home, parcel};
use serde_json::json;

const SECOND: Duration = Duration::from_secs(1);

#[tokio::test(flavor = "multi_thread")]
async fn the_same_status_again_changes_nothing() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    check(&mut h, &tracker, json!({ "status": "In transit" })).await;
    let item = h.app.notification("post.changed").await;
    h.app.forget("post.changed");

    // With a note the report is kept, the item is not touched.
    h.t.clock.advance(5 * SECOND);
    let note = json!({ "status": "In transit", "note": "Still at the hub." });
    check(&mut h, &tracker, note).await;
    // Without one the report is refused: nothing new to say.
    h.t.clock.advance(5 * SECOND);
    let same = json!({ "status": "In transit" });
    try_check(&mut h, &tracker, same)
        .await
        .expect_err("refused");

    assert_eq!(settled(&mut h.app, &h.main).await, vec![item.clone()]);
    assert!(h.app.queued("post.changed").is_empty(), "nothing announced");
    let found = posts_of(&mut h.app, &h.main).await;
    assert_eq!(found[0]["updatedAt"], item["updatedAt"]);
    assert_eq!(found[0]["text"], "In transit");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_goal_leaves_a_target_and_a_watch_an_eye() {
    let mut h = home().await;
    let mut goal = parcel();
    goal["kind"] = json!("goal");
    goal["title"] = json!("Run a half marathon");
    let tracker = follow(&mut h, goal).await;
    assert_eq!(tracker["kind"], "goal");
    check(&mut h, &tracker, json!({ "status": "Ran 8 km" })).await;
    let item = h.app.notification("post.changed").await;
    assert_eq!(item["icon"], "target", "{item}");
    assert_eq!(item["source"], "tracker");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_watch_leaves_an_eye() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    check(&mut h, &tracker, json!({ "status": "In transit" })).await;
    let item = h.app.notification("post.changed").await;
    assert_eq!(item["icon"], "eye", "{item}");
}

#[tokio::test(flavor = "multi_thread")]
async fn text_longer_than_an_item_holds_is_cut_without_failing_the_report() {
    let mut h = home().await;
    let mut long = parcel();
    long["title"] = json!("T".repeat(POST_TITLE_MAX));
    let tracker = follow(&mut h, long).await;
    // The longest status plus the longest note do not fit in one item.
    let status = "S".repeat(200);
    let note = "N".repeat(2_000);
    let report = json!({ "status": status, "note": note });
    check(&mut h, &tracker, report).await;

    let item = h.app.notification("post.changed").await;
    assert_eq!(item["title"].as_str().expect("title").len(), POST_TITLE_MAX);
    let text = item["text"].as_str().expect("text");
    assert_eq!(text.chars().count(), POST_TEXT_MAX, "cut to the limit");
    assert!(text.starts_with(&status), "the status comes first");
    let all = posts_of(&mut h.app, &h.main).await;
    assert_eq!(all, vec![item]);
}

#[tokio::test(flavor = "multi_thread")]
async fn an_item_is_still_left_when_the_agent_is_no_longer_the_main_assistant() {
    let mut h = home().await;
    let tracker = following(&mut h).await;
    let id = h.main["id"].as_str().expect("id").to_owned();
    let starts = |h: &Home| {
        let all = h.t.runtime.processes();
        let of = all
            .iter()
            .filter(|p| p.env("BOTLOFT_BOT_ID").as_deref() == Some(&id));
        of.count()
    };
    let before = starts(&h);
    h.app
        .call("assistants.setMain", json!({ "botId": h.other["id"] }))
        .await
        .expect("another one");
    // It starts again with its new rules before it checks anything.
    for _ in 0..500 {
        if starts(&h) > before {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(starts(&h) > before, "it starts again");
    h.t.until_state(&h.main, BotState::Idle).await;
    // The new process has a token of its own.
    let process = h.t.process_of(&h.main).await;
    h.mcp = Mcp::new(h.t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    h.app.forget("post.changed");

    check(&mut h, &tracker, json!({ "status": "In transit" })).await;
    let item = h.app.notification("post.changed").await;
    assert_eq!(item["botId"], h.main["id"]);
    assert_eq!(item["trackerId"], tracker["id"]);
    assert_eq!(posts_of(&mut h.app, &h.main).await, vec![item]);
}
