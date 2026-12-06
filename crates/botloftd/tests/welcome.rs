//! The main assistant's first contact (spec 49.2): a welcome in a chat that
//! has nothing yet, the name the owner chooses there, and the message that
//! asks the assistant for its first words.

mod common;

use common::{Client, TestDaemon};
use serde_json::{Value, json};

async fn assistant(app: &mut Client, name: &str) -> Value {
    let new = json!({ "name": name, "role": "Helps me", "instructions": "" });
    app.call("bots.create", new).await.expect("assistant")
}

async fn set_main(app: &mut Client, bot: &Value) {
    app.call("assistants.setMain", json!({ "botId": bot["id"] }))
        .await
        .expect("set main");
}

async fn chat(app: &mut Client, bot: &Value) -> Vec<Value> {
    let history = app
        .call("chat.history", json!({ "botId": bot["id"] }))
        .await
        .expect("history");
    history.as_array().expect("array").clone()
}

fn welcomes(items: &[Value]) -> usize {
    items
        .iter()
        .filter(|item| item["body"]["kind"] == "notice" && item["body"]["code"] == "welcome")
        .count()
}

#[tokio::test]
async fn a_main_assistant_that_never_talked_is_welcomed_once() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let ana = assistant(&mut app, "Ana").await;
    assert!(chat(&mut app, &ana).await.is_empty());

    set_main(&mut app, &ana).await;
    let item = app.notification("chat.item").await;
    assert_eq!(item["item"]["body"]["code"], "welcome");
    assert_eq!(welcomes(&chat(&mut app, &ana).await), 1);

    // Chosen again, its chat has the welcome already.
    app.call("assistants.setMain", json!({ "botId": null }))
        .await
        .expect("none");
    set_main(&mut app, &ana).await;
    assert_eq!(chat(&mut app, &ana).await.len(), 1);
}

#[tokio::test]
async fn an_assistant_with_a_history_gets_no_welcome() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let rui = assistant(&mut app, "Rui").await;
    app.call(
        "messages.send",
        json!({ "botId": rui["id"], "body": "Hello" }),
    )
    .await
    .expect("send");

    set_main(&mut app, &rui).await;
    assert_eq!(welcomes(&chat(&mut app, &rui).await), 0);
    // With no welcome there is no name to choose in it.
    app.call(
        "assistants.meet",
        json!({ "botId": rui["id"], "name": "Lia" }),
    )
    .await
    .expect_err("no welcome");
}

#[tokio::test]
async fn the_name_chosen_in_the_welcome_renames_it_and_asks_for_its_first_words() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let ana = assistant(&mut app, "Ana").await;
    let leo = assistant(&mut app, "Leo").await;
    set_main(&mut app, &ana).await;

    // Only the main assistant has a welcome.
    let refused = app
        .call(
            "assistants.meet",
            json!({ "botId": leo["id"], "name": "Lia" }),
        )
        .await
        .expect_err("not the main one");
    assert!(refused.message.contains("main assistant"), "{refused:?}");

    let met = app
        .call(
            "assistants.meet",
            json!({ "botId": ana["id"], "name": "Lia", "language": "pt-BR" }),
        )
        .await
        .expect("meet");
    assert_eq!(met["name"], "Lia");
    assert_eq!(met["handle"], "lia");

    let items = chat(&mut app, &ana).await;
    let asked = items
        .iter()
        .find(|item| item["body"]["kind"] == "inbound")
        .expect("the request for its first words");
    let message = &asked["body"]["message"];
    assert_eq!(message["fromKind"], "system");
    let body = message["body"].as_str().expect("body");
    assert!(body.contains("call you Lia"), "{body}");
    assert!(body.contains("Brazilian Portuguese"), "{body}");
    assert!(body.contains("ask_owner"), "{body}");

    // The welcome is answered: it takes no second name.
    app.call(
        "assistants.meet",
        json!({ "botId": ana["id"], "name": "Nico" }),
    )
    .await
    .expect_err("answered already");
    let bots = app.call("bots.list", json!({})).await.expect("bots");
    let names: Vec<&str> = bots
        .as_array()
        .expect("array")
        .iter()
        .filter_map(|bot| bot["name"].as_str())
        .collect();
    assert!(
        names.contains(&"Lia") && !names.contains(&"Nico"),
        "{names:?}"
    );
}
