//! The work of a turn on the phone (spec 28.12): a tool's line says how it
//! went and its input and output come when asked, the agent's list of
//! steps reaches a phone that can show it (45.2), and Stop (9.2).

mod common;

use botloft_core::ids::{BotId, ChatItemId};
use botloft_core::protocol::{ChatBody, FromPhone, PhoneItem, ToPhone, TodoState, ToolStatus};
use common::bots::ready_bot;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello, page, wait_for};
use common::stream;
use serde_json::json;

async fn detail(phone: &mut Phone, req: u32, item_id: ChatItemId) -> ToPhone {
    phone.send(&FromPhone::ToolDetail { req, item_id }).await;
    loop {
        let message = phone.next().await;
        if matches!(&message, ToPhone::ToolDetail { req: answered, .. } if *answered == req) {
            return message;
        }
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_tool_line_says_how_it_went_and_its_detail_comes_when_asked() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;

    let ask = json!({ "botId": bot["id"], "body": "What is there?" });
    app.call("messages.send", ask).await.expect("send");
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("session-1")).await;
    process.emit(stream::replay(&lines[0])).await;
    let call = json!({ "command": "ls -la", "description": "See the files" });
    process
        .emit(stream::tool_use("toolu_1", "Bash", call))
        .await;
    process
        .emit(stream::tool_result("toolu_1", "a.txt\nb.txt", false))
        .await;
    process.emit(stream::text("Two files.")).await;
    process.emit(stream::result(false)).await;

    let (id, name, status) = wait_for(&mut phone, &bot, 10, |item| match item {
        PhoneItem::Tool {
            id,
            name,
            status: Some(status),
            ..
        } if status != ToolStatus::Running => Some((id, name, status)),
        _ => None,
    })
    .await;
    assert_eq!(name.as_deref(), Some("Bash"));
    assert_eq!(status, ToolStatus::Done);

    let ToPhone::ToolDetail {
        ok, input, output, ..
    } = detail(&mut phone, 300, id).await
    else {
        unreachable!();
    };
    assert!(ok);
    assert!(input.expect("input").contains("ls -la"));
    assert_eq!(output.as_deref(), Some("a.txt\nb.txt"));

    // Not a tool call: nothing.
    let ToPhone::ToolDetail { ok, input, .. } =
        detail(&mut phone, 301, ChatItemId::generate()).await
    else {
        unreachable!();
    };
    assert!(!ok && input.is_none());
}

#[tokio::test(flavor = "multi_thread")]
async fn the_list_of_steps_reaches_only_a_phone_that_can_show_it() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;
    phone
        .send(&FromPhone::Watch {
            bot_id: Some(bot_id(&bot)),
            conversation_id: None,
        })
        .await;

    let ask = json!({ "botId": bot["id"], "body": "Plan it" });
    app.call("messages.send", ask).await.expect("send");
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("session-1")).await;
    process.emit(stream::replay(&lines[0])).await;
    let list = json!({ "todos": [
        { "content": "Read the brief", "status": "completed", "activeForm": "Reading the brief" },
        { "content": "Write the post", "status": "in_progress", "activeForm": "Writing the post" },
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

    // Live, to the phone that has the chat open.
    let todos = loop {
        if let ToPhone::Todos { todos, .. } = phone.next().await {
            break todos;
        }
    };
    let states: Vec<TodoState> = todos.iter().map(|todo| todo.state).collect();
    assert_eq!(states, [TodoState::Completed, TodoState::InProgress]);
    assert_eq!(todos[1].active_form.as_deref(), Some("Writing the post"));

    process.emit(stream::text("Planned.")).await;
    process.emit(stream::result(false)).await;
    let kept = wait_for(&mut phone, &bot, 10, |item| match item {
        PhoneItem::Turn { todos, stopped, .. } => Some((todos, stopped)),
        _ => None,
    })
    .await;
    assert_eq!(kept.0.map(|todos| todos.len()), Some(2));
    assert!(!kept.1);

    // A page that does not know lists of steps never gets the turn's end.
    hello(&mut phone, &["files"]).await;
    let items = page(&mut phone, &bot, 500).await;
    assert!(
        items
            .iter()
            .any(|item| matches!(item, PhoneItem::Reply { .. }))
    );
    assert!(
        !items
            .iter()
            .any(|item| matches!(item, PhoneItem::Turn { .. }))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_turn_that_emptied_the_list_has_no_line_on_the_phone() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;

    let ask = json!({ "botId": bot["id"], "body": "Plan it" });
    app.call("messages.send", ask).await.expect("send");
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("session-1")).await;
    process.emit(stream::replay(&lines[0])).await;
    let step = json!({ "content": "Read", "status": "pending", "activeForm": "Reading" });
    for (call, todos) in [("toolu_1", json!([step])), ("toolu_2", json!([]))] {
        let list = json!({ "todos": todos });
        process
            .emit(stream::tool_use(call, "TodoWrite", list))
            .await;
        process
            .emit(stream::tool_result(call, "Todos have been modified", false))
            .await;
    }
    process.emit(stream::text("Nothing left.")).await;
    process.emit(stream::result(false)).await;
    // The turn's line is saved, with its list emptied.
    let mut saved = None;
    for _ in 0..200 {
        saved = t
            .daemon
            .store()
            .chat_history(&bot_id(&bot), None, 50)
            .expect("history")
            .into_iter()
            .find_map(|item| match item.body {
                ChatBody::Turn(turn) => Some(turn.todos),
                _ => None,
            });
        if saved.is_some() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    assert_eq!(saved, Some(Some(Vec::new())));

    let items = page(&mut phone, &bot, 500).await;
    assert!(
        items
            .iter()
            .any(|item| matches!(item, PhoneItem::Reply { .. }))
    );
    assert!(
        !items
            .iter()
            .any(|item| matches!(item, PhoneItem::Turn { .. }))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn stop_answers_whether_it_could() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, _process, _mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;

    // An agent at rest has nothing to stop: that is fine.
    phone
        .send(&FromPhone::Stop {
            client_id: "c1".into(),
            bot_id: bot_id(&bot),
            conversation_id: None,
        })
        .await;
    assert_eq!(acted(&mut phone, "c1").await, (true, None));

    phone
        .send(&FromPhone::Stop {
            client_id: "c2".into(),
            bot_id: BotId::generate(),
            conversation_id: None,
        })
        .await;
    assert_eq!(
        acted(&mut phone, "c2").await,
        (false, Some("not_found".into()))
    );
}
