use botloft_core::ids::ApprovalId;
use botloft_core::protocol::{Approval, ApprovalItem, ChatBody, ToolItem, ToolStatus};

use super::*;
use crate::approvals::ApprovalRecord;
use crate::tests::{Fixture, message_to};

fn call(fx: &Fixture, bot: usize, id: &str, name: &str, status: ToolStatus, at: i64) -> ChatItem {
    let bot = fx.bots[bot].id.clone();
    let item = ChatItem {
        id: ChatItemId::generate(),
        conversation_id: ConversationId::main_of(&bot),
        bot_id: bot,
        body: ChatBody::Tool(ToolItem {
            tool_use_id: id.into(),
            name: name.into(),
            summary: String::new(),
            explanation: None,
            input: "{}".into(),
            status,
            output: None,
            file: None,
            lines: None,
            wait_ms: None,
        }),
        created_at: at,
        updated_at: at,
    };
    fx.store.insert_chat_item(&item).expect("insert");
    item
}

fn ids(items: &[ChatItem]) -> Vec<&str> {
    items
        .iter()
        .map(|item| match &item.body {
            ChatBody::Tool(tool) => tool.tool_use_id.as_str(),
            _ => "",
        })
        .collect()
}

#[test]
fn the_finished_calls_of_the_named_tools_and_of_mcp_tools_come_newest_first() {
    let fx = Fixture::new();
    call(&fx, 0, "bash", "Bash", ToolStatus::Done, 1);
    call(&fx, 0, "read", "Read", ToolStatus::Done, 2);
    call(
        &fx,
        0,
        "mail",
        "mcp__claude_ai_Gmail__send",
        ToolStatus::Failed,
        3,
    );
    call(&fx, 0, "running", "Bash", ToolStatus::Running, 4);
    call(&fx, 0, "almost", "mcpx__send", ToolStatus::Done, 5);
    call(&fx, 1, "other", "Bash", ToolStatus::Done, 6);

    let found = fx
        .store
        .finished_tool_calls(&fx.bots[0].id, &["Bash", "Write"], 10)
        .expect("calls");
    assert_eq!(ids(&found), ["mail", "bash"]);
    let newest = fx
        .store
        .finished_tool_calls(&fx.bots[0].id, &["Bash"], 1)
        .expect("calls");
    assert_eq!(ids(&newest), ["mail"]);
}

#[test]
fn a_call_knows_the_request_it_had() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    let asked = ChatItem {
        id: ChatItemId::generate(),
        conversation_id: ConversationId::main_of(&bot),
        bot_id: bot.clone(),
        body: ChatBody::Approval(ApprovalItem {
            approval_id: ApprovalId::generate(),
            tool_name: "Bash".into(),
            summary: "git push".into(),
            explanation: None,
            input: "{}".into(),
            status: ApprovalStatus::Allowed,
            note: None,
            always: None,
            once: None,
            origin: None,
        }),
        created_at: 10,
        updated_at: 10,
    };
    fx.store.insert_chat_item(&asked).expect("item");
    let record = ApprovalRecord {
        approval: Approval {
            id: ApprovalId::generate(),
            bot_id: bot.clone(),
            tool_name: "Bash".into(),
            summary: "git push".into(),
            input: "{}".into(),
            status: ApprovalStatus::Allowed,
            note: None,
            created_at: 10,
            answered_at: Some(11),
        },
        chat_item_id: asked.id.clone(),
        tool_use_id: "toolu_1".into(),
    };
    fx.store.insert_approval(&record).expect("approval");

    let request = fx.store.request_of_call(&bot, "toolu_1").expect("request");
    assert_eq!(request, Some((ApprovalStatus::Allowed, asked.id)));
    assert_eq!(
        fx.store.request_of_call(&bot, "toolu_2").expect("none"),
        None
    );
    let other = &fx.bots[1].id;
    assert_eq!(
        fx.store.request_of_call(other, "toolu_1").expect("none"),
        None
    );
}

#[test]
fn a_moment_knows_the_message_its_conversation_had_taken_up() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    let main = ConversationId::main_of(bot);
    let read = |body: &str, uuid: &str, at: i64| {
        let (message, delivery) = message_to(&fx.crew.id, bot, body);
        fx.store
            .insert_message(&message, &delivery, None)
            .expect("insert");
        fx.store
            .claim_delivery(&delivery.id, 1, 1_000)
            .expect("claim");
        fx.store
            .finish_delivery(
                &delivery.id,
                crate::deliveries::DeliveryOutcome::Sent {
                    generation: 1,
                    turn_uuid: uuid,
                },
                2,
            )
            .expect("sent");
        fx.store.mark_read(uuid, at).expect("read");
        delivery.message_id
    };
    let first = read("first", "u1", 30);
    let second = read("second", "u2", 50);

    let at = |when| fx.store.read_message_at(bot, &main, when).expect("read");
    assert_eq!(at(20), None, "nothing taken up yet");
    assert_eq!(at(30), Some(first.clone()));
    assert_eq!(at(49), Some(first));
    assert_eq!(at(60), Some(second));
    let elsewhere = ConversationId::generate();
    assert_eq!(
        fx.store.read_message_at(bot, &elsewhere, 60).expect("read"),
        None
    );
}
