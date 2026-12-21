//! A request says what the bot was working on when it asked (spec 10.7):
//! the owner's message, another bot's task, the message of the very
//! conversation that asks, and the line stays once the owner answers.

mod common;

use std::time::Duration;

use botloft_core::ids::{BotId, ConversationId, MessageId};
use common::bots::{Crew, two_bots};
use common::conversations::{begin, holding, open, send, sleeping_bot};
use common::mcp::Mcp;
use common::{Client, TestDaemon, stream};
use serde_json::{Value, json};

/// The next request of `status` in the chat.
async fn next_request(app: &mut Client, status: &str) -> Value {
    loop {
        let changed = app.notification("chat.item").await;
        let body = &changed["item"]["body"];
        if body["kind"] == "approval" && body["status"] == status {
            return body.clone();
        }
    }
}

/// The bot of `process` calls a command and Claude Code asks for permission.
async fn ask(
    process: &botloftd::runtime::fake::FakeProcess,
    mcp: &Mcp,
    id: &str,
) -> tokio::task::JoinHandle<Value> {
    let input = json!({ "command": "git push" });
    process
        .emit(stream::tool_use(id, "Bash", input.clone()))
        .await;
    let mut asking = Mcp::new(mcp.addr, mcp.token.clone());
    let args = json!({ "tool_name": "Bash", "input": input, "tool_use_id": id });
    tokio::spawn(async move {
        asking
            .tool("permission_prompt", args)
            .await
            .expect("decision")
    })
}

/// The message `conversation` of `bot` took up last, once there is one.
async fn until_read(t: &TestDaemon, bot: &BotId, conversation: &ConversationId) -> MessageId {
    for _ in 0..500 {
        let read = t.daemon.store().last_read_message_in(bot, conversation);
        if let Some(id) = read.expect("read") {
            return id;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("{conversation} never took up a message");
}

/// @lead takes up its first message, whoever sent it.
async fn lead_takes_up(c: &Crew) {
    let lines = c.lead_process.wait_lines(1).await;
    c.lead_process.emit(stream::replay(&lines[0])).await;
}

#[tokio::test]
async fn the_owners_message_goes_with_the_request_and_stays_once_answered() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    let sent = json!({ "botId": lead["id"], "body": "Send the report\nto Pedro" });
    c.app.call("messages.send", sent).await.expect("send");
    lead_takes_up(&c).await;

    let decision = ask(&c.lead_process, &c.lead, "toolu_1").await;
    let asked = next_request(&mut c.app, "pending").await;
    let origin = &asked["origin"];
    assert_eq!(origin["from"], "owner");
    assert_eq!(origin["text"], "Send the report to Pedro", "on one line");
    assert!(origin.get("name").is_none(), "{origin}");
    assert!(
        origin["messageId"]
            .as_str()
            .is_some_and(|id| id.starts_with("msg_"))
    );

    let deny = json!({ "approvalId": asked["approvalId"], "allow": false, "note": "Not yet" });
    c.app.call("approvals.answer", deny).await.expect("answer");
    assert_eq!(decision.await.expect("task")["behavior"], "deny");
    let answered = next_request(&mut c.app, "denied").await;
    assert_eq!(answered["origin"], *origin, "kept with the answer");
}

#[tokio::test]
async fn a_task_from_another_bot_is_named_with_its_words() {
    let mut c = two_bots().await;
    let task = json!({ "to": "lead", "body": "Publish the post.", "kind": "task" });
    c.writer.tool("send_message", task).await.expect("task");
    lead_takes_up(&c).await;

    let _decision = ask(&c.lead_process, &c.lead, "toolu_1").await;
    let asked = next_request(&mut c.app, "pending").await;
    assert_eq!(asked["origin"]["from"], "task", "{}", asked["origin"]);
    assert_eq!(asked["origin"]["name"], "Writer");
    assert_eq!(asked["origin"]["text"], "Publish the post.");
}

#[tokio::test]
async fn a_routine_is_named_with_what_it_asks() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    let routine = json!({ "botId": lead["id"], "name": "Daily report",
        "prompt": "Collect the numbers.", "timezone": "UTC",
        "schedule": { "kind": "interval", "minutes": 60 } });
    let routine = c
        .app
        .call("routines.create", routine)
        .await
        .expect("routine");
    let run = json!({ "routineId": routine["id"] });
    c.app.call("routines.runNow", run).await.expect("run now");
    lead_takes_up(&c).await;

    let _decision = ask(&c.lead_process, &c.lead, "toolu_1").await;
    let asked = next_request(&mut c.app, "pending").await;
    assert_eq!(asked["origin"]["from"], "routine", "{}", asked["origin"]);
    assert_eq!(asked["origin"]["name"], "Daily report");
    assert_eq!(asked["origin"]["text"], "Collect the numbers.");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_conversation_shows_its_own_message_not_the_newest_of_the_bot() {
    let t = TestDaemon::start_supervised().await;
    t.daemon
        .settings
        .set_sleep_after(Some(Duration::from_secs(600)));
    let mut app = t.session().await;
    let scout = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &scout.1).await;
    send(&mut app, &scout.0, "Delete the old build", Some(&other)).await;
    let (process, line) = holding(&t, 1, "Delete the old build").await;
    begin(&process, &line, "session-other").await;
    until_read(&t, &scout.1, &other).await;

    // The main conversation takes up a message after it: the newest the
    // bot took up.
    send(&mut app, &scout.0, "Water the plants", None).await;
    let (main, main_line) = holding(&t, 2, "Water the plants").await;
    begin(&main, &main_line, "session-main").await;
    let watering = until_read(&t, &scout.1, &ConversationId::main_of(&scout.1)).await;
    let newest = t.daemon.store().last_read_message(&scout.1).expect("read");
    assert_eq!(newest, Some(watering));

    let token = process.env("BOTLOFT_BOT_TOKEN").expect("token");
    let _decision = ask(&process, &Mcp::new(t.addr, token), "toolu_1").await;
    let asked = next_request(&mut app, "pending").await;
    assert_eq!(asked["origin"]["text"], "Delete the old build");
}
