//! News (spec 49.5): helpers over the home of `common::trackers` (a main
//! assistant and another one) to leave items, read the list, answer an item
//! and run a check or the news routine.

use std::time::Duration;

use botloft_core::ids::{BotId, PostId};
use botloft_core::protocol::{Post, PostSource};
use botloftd::runtime::fake::FakeProcess;
use serde_json::{Value, json};

use super::trackers::{Home, allow, pending_track, run_check, the_tracker, track};
use super::{Client, RpcFailure, stream};

const SETTLE: Duration = Duration::from_millis(100);

/// The smallest item the main assistant can leave.
pub fn news(title: &str) -> Value {
    json!({ "title": title, "text": "Something worth reading." })
}

/// A document the agent can link: `show_document` gives its `card_id`.
pub fn document() -> Value {
    json!({
        "kind": "decision",
        "title": "Store launch",
        "summary": "Two ways to sell.",
        "blocks": [{ "type": "text", "text": "Where to sell" }],
    })
}

/// Something shown with `show_card`, which is not a document.
pub fn card() -> Value {
    json!({ "title": "Report", "blocks": [{ "type": "text", "text": "Done" }] })
}

/// Lets the main assistant leave `arguments` and returns the item the app
/// was told about.
pub async fn leave(h: &mut Home, arguments: Value) -> Value {
    h.app.forget("post.changed");
    h.mcp
        .tool("post_news", arguments)
        .await
        .expect("the item is left");
    h.app.notification("post.changed").await
}

/// What the app lists for `bot`, with `extra` params (`before`, `limit`).
pub async fn posts_with(app: &mut Client, bot: &Value, extra: Value) -> Vec<Value> {
    let mut params = json!({ "botId": bot["id"] });
    for (key, value) in extra.as_object().into_iter().flatten() {
        params[key] = value.clone();
    }
    let list = app.call("posts.list", params).await.expect("posts");
    list.as_array().expect("list").clone()
}

pub async fn posts_of(app: &mut Client, bot: &Value) -> Vec<Value> {
    posts_with(app, bot, json!({})).await
}

/// Lets what the daemon announced reach the app's queue: a wait and one
/// more round trip, so that "nothing announced" can fail.
pub async fn settled(app: &mut Client, bot: &Value) -> Vec<Value> {
    tokio::time::sleep(SETTLE).await;
    posts_of(app, bot).await
}

/// What the owner does with an item: `like`, `unlike` or `dismiss`.
pub async fn act(app: &mut Client, post: &Value, action: &str) -> Result<Value, RpcFailure> {
    let params = json!({ "postId": post["id"], "action": action });
    app.call("posts.act", params).await
}

pub fn titles(posts: &[Value]) -> Vec<&str> {
    let mut found = Vec::new();
    for post in posts {
        found.push(post["title"].as_str().expect("title"));
    }
    found
}

/// Puts an item written by a tracker into the store, as the daemon does.
pub fn tracker_item(h: &Home, title: &str) {
    let bot: BotId = h.main["id"].as_str().expect("id").parse().expect("bot id");
    let now = h.t.daemon.clock.now_ms();
    let post = Post {
        id: PostId::generate(),
        bot_id: bot,
        title: title.to_owned(),
        text: "Moved.".to_owned(),
        icon: "eye".to_owned(),
        action: None,
        card_id: None,
        tracker_id: None,
        source: PostSource::Tracker,
        liked: false,
        read_at: None,
        dismissed_at: None,
        created_at: now,
        updated_at: now,
    };
    h.t.daemon.store().insert_post(&post).expect("insert");
}

/// The main assistant asks for a feed with the owner's request.
pub fn feed_request(bot: &Value) -> Value {
    json!({
        "botId": bot["id"],
        "name": "My news",
        "prompt": "Tell me what is new about gardening.",
        "schedule": { "kind": "interval", "minutes": 1440 },
        "timezone": "UTC",
    })
}

/// Runs a check of `tracker` that says `report` and returns the answer, or
/// the reason the report was refused. The check ends either way.
pub async fn try_check(h: &mut Home, tracker: &Value, report: Value) -> Result<Value, String> {
    let (process, line) = run_check(h, tracker).await;
    process.emit(stream::replay(&line)).await;
    tokio::time::sleep(SETTLE).await;
    let saved = h.mcp.tool("tracker_update", report).await;
    process.emit(stream::result(false)).await;
    tokio::time::sleep(SETTLE).await;
    saved
}

/// Runs a check of `tracker` that says `report` and returns the answer.
pub async fn check(h: &mut Home, tracker: &Value, report: Value) -> Value {
    try_check(h, tracker, report).await.expect("saved")
}

/// The main assistant follows what `arguments` ask for (a `track` call) and
/// the owner allows it.
pub async fn follow(h: &mut Home, arguments: Value) -> Value {
    let call = track(&h.mcp, arguments);
    let asked = pending_track(&mut h.app).await;
    allow(&mut h.app, &asked).await;
    let created = call.await.expect("task").expect("created");
    assert_eq!(created["created"], true, "{created}");
    the_tracker(&mut h.app, &h.main).await
}

/// Waits until the app is told that routine `routine` is switched off.
pub async fn switched_off(app: &mut Client, routine: &Value) {
    loop {
        let changed = app.notification("routine.changed").await;
        if changed["id"] == *routine && changed["enabled"] == false {
            return;
        }
    }
}

/// Runs the routine `routine` of the main assistant now.
pub async fn run_routine(h: &mut Home, routine: &Value) -> (FakeProcess, Value) {
    let process = h.t.process_of(&h.main).await;
    let before = process.input_lines().len();
    h.app
        .call("routines.runNow", json!({ "routineId": routine }))
        .await
        .expect("run now");
    let line = process.wait_lines(before + 1).await.remove(before);
    (process, line)
}

/// The run that wrote `line` is over.
pub async fn finish_run(process: &FakeProcess, line: &Value) {
    process.emit(stream::replay(line)).await;
    tokio::time::sleep(SETTLE).await;
    process.emit(stream::result(false)).await;
    tokio::time::sleep(SETTLE).await;
}
