//! The main assistant following things for the owner (spec 49.4): a home
//! with a main assistant and another assistant, and helpers to ask for a
//! tracker, answer the request and read what the app shows.

use std::time::Duration;

use botloft_core::protocol::BotState;
use botloftd::runtime::fake::FakeProcess;
use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::mcp::Mcp;
use super::{Client, TestDaemon};

pub struct Home {
    pub t: TestDaemon,
    pub app: Client,
    /// The main assistant.
    pub main: Value,
    pub mcp: Mcp,
    /// Another assistant, not the main one.
    pub other: Value,
    pub other_mcp: Mcp,
}

async fn assistant(t: &TestDaemon, app: &mut Client, name: &str) -> (Value, Mcp) {
    let new = json!({ "name": name, "role": "Helps me", "instructions": "" });
    let bot = app.call("bots.create", new).await.expect("assistant");
    let process = t.process_of(&bot).await;
    t.until_state(&bot, BotState::Idle).await;
    let mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    (bot, mcp)
}

/// How many times `bot` was started.
fn starts(t: &TestDaemon, bot: &Value) -> usize {
    let id = bot["id"].as_str().expect("id");
    let started = t.runtime.processes().into_iter();
    started
        .filter(|process| process.env("BOTLOFT_BOT_ID").as_deref() == Some(id))
        .count()
}

/// Makes `bot` the main assistant and waits for it to start again with its
/// rules.
async fn set_main(t: &TestDaemon, app: &mut Client, bot: &Value) -> Mcp {
    let before = starts(t, bot);
    app.call("assistants.setMain", json!({ "botId": bot["id"] }))
        .await
        .expect("set main");
    for _ in 0..500 {
        if starts(t, bot) > before {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(starts(t, bot) > before, "it starts again with its rules");
    let process = t.process_of(bot).await;
    t.until_state(bot, BotState::Idle).await;
    Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"))
}

pub async fn home() -> Home {
    let t = TestDaemon::start_supervised().await;
    let app = t.session().await;
    home_on(t, app).await
}

/// The same on a daemon already started, such as one with a phone.
pub async fn home_on(t: TestDaemon, mut app: Client) -> Home {
    let (main, _) = assistant(&t, &mut app, "Juno").await;
    let (other, other_mcp) = assistant(&t, &mut app, "Ana").await;
    let mcp = set_main(&t, &mut app, &main).await;
    Home {
        t,
        app,
        main,
        mcp,
        other,
        other_mcp,
    }
}

/// What the main assistant asks to follow.
pub fn parcel() -> Value {
    json!({
        "title": "Parcel from Porto",
        "kind": "watch",
        "check": "Look up the parcel on the carrier's page and say where it is.",
        "schedule": { "kind": "interval", "minutes": 60 },
        "timezone": "UTC",
    })
}

/// Calls `track` in the background: the call waits for the owner.
pub fn track(mcp: &Mcp, arguments: Value) -> JoinHandle<Result<Value, String>> {
    let mut mcp = Mcp::new(mcp.addr, mcp.token.clone());
    tokio::spawn(async move { mcp.tool("track", arguments).await })
}

/// Waits for the request to show up in the assistant's chat.
pub async fn pending_track(app: &mut Client) -> Value {
    loop {
        let changed = app.notification("chat.item").await;
        let body = &changed["item"]["body"];
        if body["kind"] == "approval" && body["status"] == "pending" {
            assert_eq!(body["toolName"], "mcp__botloft__track");
            return body.clone();
        }
    }
}

pub async fn allow(app: &mut Client, asked: &Value) {
    app.call(
        "approvals.answer",
        json!({ "approvalId": asked["approvalId"], "allow": true }),
    )
    .await
    .expect("answer");
}

pub async fn trackers_of(app: &mut Client, bot: &Value) -> Vec<Value> {
    app.call("trackers.list", json!({ "botId": bot["id"] }))
        .await
        .expect("trackers")
        .as_array()
        .expect("list")
        .clone()
}

/// The only tracker of `bot`.
pub async fn the_tracker(app: &mut Client, bot: &Value) -> Value {
    let mut list = trackers_of(app, bot).await;
    assert_eq!(list.len(), 1, "{list:?}");
    list.remove(0)
}

pub async fn updates(app: &mut Client, tracker: &Value) -> Vec<Value> {
    app.call("trackers.updates", json!({ "trackerId": tracker["id"] }))
        .await
        .expect("updates")
        .as_array()
        .expect("list")
        .clone()
}

/// The main assistant asks to follow the parcel and the owner allows it.
pub async fn following(h: &mut Home) -> Value {
    let call = track(&h.mcp, parcel());
    let asked = pending_track(&mut h.app).await;
    allow(&mut h.app, &asked).await;
    let created = call.await.expect("task").expect("created");
    assert_eq!(created["created"], true, "{created}");
    the_tracker(&mut h.app, &h.main).await
}

/// Runs the tracker's routine now and returns the line written for it.
pub async fn run_check(h: &mut Home, tracker: &Value) -> (FakeProcess, Value) {
    let process = h.t.process_of(&h.main).await;
    let before = process.input_lines().len();
    h.app
        .call(
            "routines.runNow",
            json!({ "routineId": tracker["routineId"] }),
        )
        .await
        .expect("run now");
    let line = process.wait_lines(before + 1).await.remove(before);
    (process, line)
}
