//! What the other bots hear when a bot is deleted (spec 7.6): notices
//! about the tasks it leaves, and its messages that still waited. And a
//! message the database still holds for a crew, which stops its delete.

mod common;

use botloft_core::ids::{BotId, ConversationId, DeliveryId, MessageId};
use botloft_core::protocol::{Delivery, DeliveryState, Message, MessageKind, SenderKind};
use common::bots::{text_of, two_bots};
use common::{Client, TestDaemon};
use serde_json::{Value, json};

async fn bot_named(app: &mut Client, name: &str) -> Value {
    let bots = app.call("bots.list", json!({})).await.expect("bots");
    bots.as_array()
        .expect("list")
        .iter()
        .find(|bot| bot["name"] == name)
        .cloned()
        .unwrap_or_else(|| panic!("no bot named {name}"))
}

#[tokio::test]
async fn the_other_bots_hear_about_the_tasks_a_deleted_bot_leaves() {
    let mut c = two_bots().await;
    let ask = |to: &str| json!({ "to": to, "body": "Please help.", "kind": "task" });
    let owed = c
        .writer
        .tool("send_message", ask("lead"))
        .await
        .expect("task for the lead");
    let asked = c
        .lead
        .tool("send_message", ask("writer"))
        .await
        .expect("task for the writer");
    let (owed, asked) = (
        owed["task_id"].as_str().expect("id").to_owned(),
        asked["task_id"].as_str().expect("id").to_owned(),
    );
    c.lead
        .tool(
            "send_message",
            json!({ "to": "writer", "body": "The draft is in shared/." }),
        )
        .await
        .expect("note");
    c.writer_process.wait_lines(2).await;

    let lead = bot_named(&mut c.app, "Lead").await;
    c.app
        .call("bots.delete", json!({ "botId": lead["id"] }))
        .await
        .expect("delete");

    let lines = c.writer_process.wait_lines(4).await;
    assert_eq!(
        text_of(&lines[2]),
        format!(
            "[botloft] from Botloft · crew Ops\n\nTask {owed} for @lead will not be done: the \
             owner deleted @lead. Get it done another way, or tell the owner what is missing."
        )
    );
    assert_eq!(
        text_of(&lines[3]),
        format!(
            "[botloft] from Botloft · crew Ops\n\nTask {asked} from @lead no longer needs a \
             result: the owner deleted @lead. Stop working on it."
        )
    );
    assert_eq!(
        c.app.call("tasks.list", json!({})).await.expect("tasks"),
        json!([])
    );
    let gone = c
        .writer
        .tool(
            "complete_task",
            json!({ "task_id": asked, "result": "Done anyway." }),
        )
        .await
        .expect_err("the task went with the bot");
    assert!(gone.contains("does not exist"), "{gone}");

    // What the lead wrote stays in the writer's chat, without a sender.
    let writer = bot_named(&mut c.app, "Writer").await;
    let kept = c
        .app
        .call("messages.list", json!({ "botId": writer["id"] }))
        .await
        .expect("messages");
    let kept: Vec<_> = kept.as_array().expect("list").iter().rev().collect();
    assert_eq!(kept.len(), 4);
    for message in &kept[..2] {
        assert_eq!(message["fromKind"], "bot");
        assert_eq!(message["fromBotId"], Value::Null);
        assert_eq!(message["taskId"], Value::Null);
    }
    assert_eq!(kept[1]["body"], "The draft is in shared/.");
    assert_eq!(kept[2]["fromKind"], "system");
}

#[tokio::test]
async fn a_message_still_waiting_arrives_from_a_deleted_bot() {
    let mut c = two_bots().await;
    let writer = bot_named(&mut c.app, "Writer").await;
    c.app
        .call(
            "bots.setPaused",
            json!({ "botId": writer["id"], "paused": true }),
        )
        .await
        .expect("pause");
    c.lead
        .tool(
            "send_message",
            json!({ "to": "writer", "body": "The draft is in shared/." }),
        )
        .await
        .expect("note");
    let lead = bot_named(&mut c.app, "Lead").await;
    c.app
        .call("bots.delete", json!({ "botId": lead["id"] }))
        .await
        .expect("delete");

    c.app
        .call(
            "bots.setPaused",
            json!({ "botId": writer["id"], "paused": false }),
        )
        .await
        .expect("resume");
    // The lead's, the writer's first and the one the writer resumes in.
    let process = c.t.runtime.process(3).await;
    let lines = process.wait_lines(1).await;
    assert_eq!(
        text_of(&lines[0]),
        "[botloft] from a deleted bot · crew Ops\n\nThe draft is in shared/."
    );
}

#[tokio::test]
async fn a_delete_the_database_refuses_says_why() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let ops = app.call("crews.create", json!({ "name": "Ops" })).await;
    let blog = app.call("crews.create", json!({ "name": "Blog" })).await;
    let (ops, blog) = (ops.expect("crew"), blog.expect("crew"));
    let bot = json!({ "crewId": blog["id"], "name": "Writer", "role": "", "instructions": "" });
    let writer = app.call("bots.create", bot).await.expect("bot");
    let to: BotId = writer["id"].as_str().expect("id").parse().expect("bot id");
    // A row of Ops for a bot of another crew, which nothing makes any more.
    let message = Message {
        id: MessageId::generate(),
        crew_id: ops["id"].as_str().expect("id").parse().expect("crew id"),
        from_kind: SenderKind::Owner,
        from_bot_id: None,
        to_bot_id: to.clone(),
        kind: MessageKind::Note,
        body: "left behind".to_owned(),
        task_id: None,
        routine_id: None,
        question_id: None,
        reply_to: None,
        attachments: Vec::new(),
        created_at: 0,
    };
    let delivery = Delivery {
        id: DeliveryId::generate(),
        message_id: message.id.clone(),
        bot_id: to.clone(),
        conversation_id: ConversationId::main_of(&to),
        state: DeliveryState::Dead,
        attempts: 0,
        next_attempt_at: 0,
        last_error: None,
        read_at: None,
        updated_at: 0,
    };
    t.daemon
        .store()
        .insert_message(&message, &delivery, None)
        .expect("stray");

    let refused = app
        .call("crews.delete", json!({ "crewId": ops["id"] }))
        .await
        .expect_err("refused");
    assert_eq!(refused.code, -32603);
    assert!(
        refused
            .message
            .starts_with("could not delete the crew: database error: FOREIGN KEY"),
        "{}",
        refused.message
    );
    let crews = app.call("crews.list", json!(null)).await.expect("crews");
    assert_eq!(crews.as_array().expect("list").len(), 2, "nothing changed");
}
