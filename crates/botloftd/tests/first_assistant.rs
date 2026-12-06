//! The main assistant is there from the start (spec 49.1): Botloft makes it
//! once, in the app's language, and never a second one.

mod common;

use botloftd::service::first_assistant;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

async fn main_of(app: &mut Client) -> Value {
    app.call("assistants.main", json!({})).await.expect("main")["botId"].clone()
}

async fn bots(app: &mut Client) -> Vec<Value> {
    let list = app.call("bots.list", json!({})).await.expect("bots");
    list.as_array().expect("array").clone()
}

async fn named(app: &mut Client, id: &Value) -> Value {
    bots(app)
        .await
        .into_iter()
        .find(|bot| &bot["id"] == id)
        .expect("the bot")
}

#[tokio::test]
async fn botloft_makes_the_main_assistant_once_with_its_welcome() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    assert_eq!(main_of(&mut app).await, Value::Null);

    let made = first_assistant::ensure(&t.daemon)
        .expect("ensure")
        .expect("made");
    let main = main_of(&mut app).await;
    assert_eq!(main, json!(made.as_str()));
    let bot = named(&mut app, &main).await;
    assert_eq!(bot["name"], "Juno");
    assert_eq!(bot["role"], "Helps me with my day");
    // It opens on its welcome, where the owner names it (spec 49.2).
    let chat = app
        .call("chat.history", json!({ "botId": main }))
        .await
        .expect("history");
    assert_eq!(chat[0]["body"]["code"], "welcome");

    // A second start makes no other, and neither does letting it go.
    assert_eq!(first_assistant::ensure(&t.daemon).expect("again"), None);
    app.call("assistants.setMain", json!({ "botId": null }))
        .await
        .expect("none");
    assert_eq!(first_assistant::ensure(&t.daemon).expect("let go"), None);
    assert_eq!(main_of(&mut app).await, Value::Null);
    assert_eq!(bots(&mut app).await.len(), 1);
}

#[tokio::test]
async fn an_owner_who_chose_theirs_gets_no_other() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let new = json!({ "name": "Ana", "role": "Helps me", "instructions": "" });
    let ana = app.call("bots.create", new).await.expect("assistant");
    app.call("assistants.setMain", json!({ "botId": ana["id"] }))
        .await
        .expect("set main");

    assert_eq!(first_assistant::ensure(&t.daemon).expect("ensure"), None);
    assert_eq!(main_of(&mut app).await, ana["id"]);
    assert_eq!(bots(&mut app).await.len(), 1);
}

#[tokio::test]
async fn it_takes_the_apps_language_until_the_owner_answers_its_welcome() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    first_assistant::ensure(&t.daemon).expect("ensure");
    let main = main_of(&mut app).await;

    first_assistant::localize(&t.daemon, "pt-BR");
    let bot = named(&mut app, &main).await;
    assert_eq!(bot["name"], "Lia");
    assert_eq!(bot["role"], "Me ajuda no dia a dia");

    // Named by the owner, it is theirs: another language changes nothing.
    app.call(
        "assistants.meet",
        json!({ "botId": main, "name": "Bia", "language": "pt-BR" }),
    )
    .await
    .expect("meet");
    first_assistant::localize(&t.daemon, "es");
    let bot = named(&mut app, &main).await;
    assert_eq!(bot["name"], "Bia");
    assert_eq!(bot["role"], "Me ajuda no dia a dia");
}
