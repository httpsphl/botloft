//! Deleting an archived conversation for good (spec 40.3): what goes, what
//! stays (the files sent in it among them) and what is refused.

mod common;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use botloft_core::ids::ConversationId;
use botloft_core::protocol::BotState;
use botloft_core::protocol::error_code::{CONFLICT, NOT_FOUND, VALIDATION};
use common::conversations::{begin, holding, open, sleeping_bot, turn};
use common::mcp::Mcp;
use common::{Client, TestDaemon, stream};
use serde_json::{Value, json};

/// A daemon whose agents sleep after ten idle minutes, with the loop that
/// tells the app about conversations.
async fn start() -> TestDaemon {
    let t = TestDaemon::start_supervised().await;
    t.daemon
        .settings
        .set_sleep_after(Some(Duration::from_secs(600)));
    tokio::spawn(botloftd::service::conversations::follow(Arc::clone(
        &t.daemon,
    )));
    t
}

/// Archives `id` and waits until the supervisor let go of it.
async fn archive(t: &TestDaemon, app: &mut Client, id: &ConversationId) {
    app.call("conversations.archive", json!({ "conversationId": id }))
        .await
        .expect("archive");
    until_closed(t, id).await;
}

async fn until_closed(t: &TestDaemon, id: &ConversationId) {
    for _ in 0..500 {
        if t.daemon.supervisor.status_of(id).is_none() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the supervisor kept {id}");
}

fn delete(id: &ConversationId) -> Value {
    json!({ "conversationId": id })
}

/// The owner writes `body` in `conversation`, with one file, `name`.
async fn send_file(
    app: &mut Client,
    bot: &Value,
    body: &str,
    name: &str,
    conversation: Option<&ConversationId>,
) -> PathBuf {
    let mut params = json!({ "botId": bot["id"], "body": body, "attachments": [
        { "name": name, "mediaType": "application/pdf", "data": BASE64.encode(b"pdf") },
    ] });
    if let Some(conversation) = conversation {
        params["conversationId"] = json!(conversation);
    }
    let sent = app.call("messages.send", params).await.expect("send");
    let workspace = PathBuf::from(bot["workspace"].as_str().expect("workspace"));
    let path = sent["attachments"][0]["path"].as_str().expect("path");
    workspace.join(path)
}

#[tokio::test(flavor = "multi_thread")]
async fn the_owner_deletes_an_archived_conversation() {
    let t = start().await;
    let mut app = t.session().await;
    let (bot, id) = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &id).await;
    let file = send_file(&mut app, &bot, "Plan the trip", "trip.pdf", Some(&other)).await;
    let (process, line) = holding(&t, 1, "Plan the trip").await;
    turn(&process, &line, "session-other", "Planned").await;
    archive(&t, &mut app, &other).await;
    assert!(file.is_file());

    let gone = app
        .call("conversations.delete", delete(&other))
        .await
        .expect("delete");
    assert_eq!(gone, json!({ "conversationId": other, "botId": id }));
    let heard = app.notification("conversation.deleted").await;
    assert_eq!(heard, gone);
    let archived = app
        .call("conversations.archived", json!({ "botId": id }))
        .await
        .expect("archived");
    assert_eq!(archived, json!([]));
    let history = json!({ "botId": id, "conversationId": other });
    let refused = app.call("chat.history", history).await;
    assert_eq!(refused.expect_err("gone").code, i64::from(NOT_FOUND));
    // The rows of its file went; the file stays in the agent's folder.
    assert!(file.is_file(), "the file sent in it stays");
}

#[tokio::test(flavor = "multi_thread")]
async fn deleting_the_main_one_an_open_one_or_an_unknown_one_is_refused() {
    let t = start().await;
    let mut app = t.session().await;
    let (_bot, id) = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &id).await;
    let main = ConversationId::main_of(&id);
    for (asked, code) in [
        (main, VALIDATION),
        (other.clone(), VALIDATION),
        (ConversationId::generate(), NOT_FOUND),
    ] {
        let refused = app.call("conversations.delete", delete(&asked)).await;
        assert_eq!(refused.expect_err("refused").code, i64::from(code));
    }
    let listed = app
        .call("conversations.list", json!({ "botId": id }))
        .await
        .expect("list");
    assert_eq!(listed.as_array().expect("list").len(), 2);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_conversation_still_stopping_is_not_deleted_yet() {
    let t = start().await;
    let mut app = t.session().await;
    let (_bot, id) = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &id).await;
    t.until_conversation_state(&other, BotState::Sleeping).await;
    // Archived, but the supervisor has not let go of it yet.
    t.daemon
        .store()
        .set_conversation_archived(&other, Some(1))
        .expect("archived");
    let refused = app.call("conversations.delete", delete(&other)).await;
    assert_eq!(refused.expect_err("stopping").code, i64::from(CONFLICT));

    t.daemon.supervisor.wake();
    until_closed(&t, &other).await;
    app.call("conversations.delete", delete(&other))
        .await
        .expect("delete");
}

#[tokio::test(flavor = "multi_thread")]
async fn its_open_questions_close_for_the_apps() {
    let t = start().await;
    let mut app = t.session().await;
    let (bot, id) = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &id).await;
    let params = json!({ "botId": bot["id"], "body": "Plan the trip", "conversationId": other });
    app.call("messages.send", params).await.expect("send");
    let (process, line) = holding(&t, 1, "Plan the trip").await;
    begin(&process, &line, "session-other").await;
    let token = process.env("BOTLOFT_BOT_TOKEN").expect("token");
    let asked = Mcp::new(t.addr, token)
        .tool("ask_owner", json!({ "question": "Which city?" }))
        .await
        .expect("asked");
    process.emit(stream::result(false)).await;
    archive(&t, &mut app, &other).await;
    let cards = app.call("cards.list", json!({})).await.expect("cards");
    assert_eq!(cards["questions"][0]["questionId"], asked["question_id"]);

    app.call("conversations.delete", delete(&other))
        .await
        .expect("delete");
    loop {
        let changed = app.notification("question.changed").await;
        if changed["status"] == "dismissed" {
            assert_eq!(changed["id"], asked["question_id"]);
            break;
        }
    }
    let cards = app.call("cards.list", json!({})).await.expect("cards");
    assert_eq!(cards["questions"], json!([]));
}

#[tokio::test(flavor = "multi_thread")]
async fn its_steps_are_forgotten() {
    let t = start().await;
    let mut app = t.session().await;
    let (bot, id) = sleeping_bot(&t, &mut app).await;
    let other = open(&mut app, &id).await;
    let params = json!({ "botId": bot["id"], "body": "Plan it", "conversationId": other });
    app.call("messages.send", params).await.expect("send");
    let (process, line) = holding(&t, 1, "Plan it").await;
    begin(&process, &line, "session-other").await;
    let list = json!({ "todos": [
        { "content": "Read the brief", "status": "in_progress", "activeForm": "Reading the brief" },
    ] });
    process
        .emit(stream::tool_use("toolu_1", "TodoWrite", list))
        .await;
    process
        .emit(stream::tool_result(
            "toolu_1",
            "Todos have been modified",
            false,
        ))
        .await;
    process.emit(stream::result(false)).await;
    for _ in 0..500 {
        if !t.daemon.todos.get_in(&other).is_empty() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    archive(&t, &mut app, &other).await;
    // The list outlives the process, for when the conversation comes back.
    assert_eq!(t.daemon.todos.get_in(&other).len(), 1);

    app.call("conversations.delete", delete(&other))
        .await
        .expect("delete");
    assert!(t.daemon.todos.get_in(&other).is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_task_asked_there_answers_in_the_main_conversation() {
    let t = start().await;
    let mut app = t.session().await;
    let (lead, lead_id) = sleeping_bot(&t, &mut app).await;
    let writer =
        json!({ "crewId": lead["crewId"], "name": "Writer", "role": "", "instructions": "" });
    let writer = app.call("bots.create", writer).await.expect("writer");
    t.until_state(&writer, BotState::Sleeping).await;
    let other = open(&mut app, &lead_id).await;
    let params = json!({ "botId": lead["id"], "body": "Delegate", "conversationId": other });
    app.call("messages.send", params).await.expect("send");
    let (lead_process, line) = holding(&t, 1, "Delegate").await;
    turn(&lead_process, &line, "session-other", "On it").await;
    let token = lead_process.env("BOTLOFT_BOT_TOKEN").expect("token");
    let task = json!({ "to": "writer", "body": "Write the intro", "kind": "task" });
    let sent = Mcp::new(t.addr, token)
        .tool("send_message", task)
        .await
        .expect("sent");
    let task_id = sent["task_id"].as_str().expect("task").to_owned();
    archive(&t, &mut app, &other).await;
    app.call("conversations.delete", delete(&other))
        .await
        .expect("delete");

    let (writer_process, line) = holding(&t, 2, "Write the intro").await;
    turn(&writer_process, &line, "session-writer", "Writing").await;
    let token = writer_process.env("BOTLOFT_BOT_TOKEN").expect("token");
    let done = json!({ "task_id": task_id, "result": "The intro is done" });
    Mcp::new(t.addr, token)
        .tool("complete_task", done)
        .await
        .expect("done");
    // The lead's main conversation wakes for the result.
    holding(&t, 3, "The intro is done").await;
    assert_eq!(t.runtime.processes().len(), 3);
}
