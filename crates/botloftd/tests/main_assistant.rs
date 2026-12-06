//! The main assistant (spec 49.1): the one assistant the app and the phone
//! open on. The owner chooses it, and it stops being it when it is no
//! longer an active assistant.

mod common;

use botloft_core::protocol::BotState;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

const CHANGED: &str = "assistants.mainChanged";

async fn assistant(app: &mut Client, name: &str) -> Value {
    let new = json!({ "name": name, "role": "Helps me", "instructions": "" });
    app.call("bots.create", new).await.expect("assistant")
}

async fn main_of(app: &mut Client) -> Value {
    let main = app.call("assistants.main", json!(null)).await;
    main.expect("main")["botId"].clone()
}

async fn set_main(app: &mut Client, bot: &Value) {
    app.call("assistants.setMain", json!({ "botId": bot["id"] }))
        .await
        .expect("set main");
}

#[tokio::test]
async fn the_owner_chooses_the_main_assistant_and_every_app_hears() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let mut other = t.session().await;
    let ana = assistant(&mut app, "Ana").await;
    let rui = assistant(&mut app, "Rui").await;
    assert_eq!(main_of(&mut app).await, Value::Null);

    let saved = app
        .call("assistants.setMain", json!({ "botId": ana["id"] }))
        .await
        .expect("set main");
    assert_eq!(saved["botId"], ana["id"]);
    assert_eq!(other.notification(CHANGED).await, saved);
    assert_eq!(main_of(&mut other).await, ana["id"]);

    // Another one takes its place: there is one main assistant.
    set_main(&mut app, &rui).await;
    assert_eq!(other.notification(CHANGED).await["botId"], rui["id"]);
    assert_eq!(main_of(&mut app).await, rui["id"]);

    let none = app
        .call("assistants.setMain", json!({ "botId": null }))
        .await
        .expect("none");
    assert_eq!(none["botId"], Value::Null);
    assert_eq!(other.notification(CHANGED).await["botId"], Value::Null);
    assert_eq!(main_of(&mut app).await, Value::Null);
}

#[tokio::test]
async fn only_an_active_assistant_can_be_the_main_one() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let lead = json!({ "name": "Chief", "role": "Leads", "instructions": "" });
    let crew = app
        .call("crews.create", json!({ "name": "Site", "lead": lead }))
        .await
        .expect("crew");
    let bots = app
        .call("bots.list", json!({ "crewId": crew["id"] }))
        .await
        .expect("bots");

    let refused = app
        .call("assistants.setMain", json!({ "botId": bots[0]["id"] }))
        .await
        .expect_err("an agent of a crew");
    assert!(refused.message.contains("assistant"), "{refused:?}");

    let ana = assistant(&mut app, "Ana").await;
    let id = json!({ "botId": ana["id"] });
    app.call("bots.archive", id.clone()).await.expect("archive");
    app.call("assistants.setMain", id)
        .await
        .expect_err("an archived assistant");
    app.call(
        "assistants.setMain",
        json!({ "botId": "bot_01J0000000000000000000000Z" }),
    )
    .await
    .expect_err("nobody");
    assert_eq!(main_of(&mut app).await, Value::Null);
}

#[tokio::test]
async fn the_main_assistant_is_forgotten_when_it_stops_being_an_assistant() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let mut other = t.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Site" }))
        .await
        .expect("crew");
    let ana = assistant(&mut app, "Ana").await;
    let rui = assistant(&mut app, "Rui").await;
    let leo = assistant(&mut app, "Leo").await;
    for bot in [&ana, &rui, &leo] {
        t.until_state(bot, BotState::Idle).await;
    }

    // Archiving another assistant leaves the main one alone.
    set_main(&mut app, &ana).await;
    other.notification(CHANGED).await;
    app.call("bots.archive", json!({ "botId": rui["id"] }))
        .await
        .expect("archive another");
    assert_eq!(main_of(&mut app).await, ana["id"]);

    // Archived, it is not the main one, and coming back does not make it so.
    app.call("bots.archive", json!({ "botId": ana["id"] }))
        .await
        .expect("archive");
    assert_eq!(other.notification(CHANGED).await["botId"], Value::Null);
    app.call("bots.unarchive", json!({ "botId": ana["id"] }))
        .await
        .expect("back");
    assert_eq!(main_of(&mut app).await, Value::Null);

    // In a crew it is an agent of the crew, not an assistant.
    set_main(&mut app, &leo).await;
    other.notification(CHANGED).await;
    app.call(
        "bots.move",
        json!({ "botId": leo["id"], "crewId": crew["id"] }),
    )
    .await
    .expect("into the crew");
    assert_eq!(other.notification(CHANGED).await["botId"], Value::Null);
    assert_eq!(main_of(&mut app).await, Value::Null);

    // Deleted, it is gone.
    t.until_state(&ana, BotState::Idle).await;
    set_main(&mut app, &ana).await;
    other.notification(CHANGED).await;
    app.call("bots.delete", json!({ "botId": ana["id"] }))
        .await
        .expect("delete");
    assert_eq!(other.notification(CHANGED).await["botId"], Value::Null);
    assert_eq!(main_of(&mut app).await, Value::Null);
}
