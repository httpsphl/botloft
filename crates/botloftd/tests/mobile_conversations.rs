//! The phone and an agent's other conversations (spec 28.12, 40.7): the
//! open chat on the phone is the main conversation, and what happens in
//! the others moves only the agent's line in the list.

mod common;

use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotState, FromPhone, PhoneItem, ToPhone};
use botloftd::runtime::fake::FakeProcess;
use common::bots::ready_bot;
use common::conversations::{begin, open, send};
use common::mobile::{connect_phone, setup};
use common::{TestDaemon, stream};
use serde_json::{Value, json};

/// The process of `bot` that was handed `body`, and that line.
async fn took(t: &TestDaemon, bot: &BotId, body: &str) -> (FakeProcess, Value) {
    for _ in 0..500 {
        for process in t.runtime.processes() {
            if process.env("BOTLOFT_BOT_ID").as_deref() != Some(bot.as_str()) {
                continue;
            }
            if let Some(line) = process
                .input_lines()
                .into_iter()
                .find(|line| line.to_string().contains(body))
            {
                return (process, line);
            }
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("no process got {body}");
}

#[tokio::test]
async fn another_conversation_stays_off_the_open_chat_and_moves_the_list() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, main, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let id: BotId = bot["id"].as_str().expect("id").parse().expect("bot id");
    phone
        .send(&FromPhone::Watch {
            bot_id: Some(id.clone()),
        })
        .await;
    assert!(matches!(
        phone.next().await,
        ToPhone::State {
            state: BotState::Idle,
            ..
        }
    ));

    // The owner talks to the agent in another conversation, on the computer,
    // and it writes a reply there.
    let other = open(&mut app, &id).await;
    send(&mut app, &bot, "Elsewhere", Some(&other)).await;
    let (elsewhere, line) = took(&t, &id, "Elsewhere").await;
    begin(&elsewhere, &line, "s-other").await;
    elsewhere.emit(stream::delta("secret draft")).await;
    elsewhere.emit(stream::text("Other reply")).await;
    elsewhere.emit(stream::result(false)).await;

    // The list hears of it; the open chat does not.
    let heard = tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            match phone.next_any().await {
                ToPhone::Line { bot } => return bot,
                ToPhone::Item { item, .. } => panic!("another conversation's item: {item:?}"),
                ToPhone::Live { text, .. } => panic!("another conversation's reply: {text}"),
                ToPhone::State { state, .. } => panic!("another conversation's state: {state:?}"),
                _ => {}
            }
        }
    })
    .await
    .expect("the agent's line");
    assert_eq!(heard.name, "Lead");

    // The main conversation still reaches the open chat, and nothing of the
    // other one came before it.
    send(&mut app, &bot, "Here", None).await;
    let (_, here) = took(&t, &id, "Here").await;
    stream::answer(&main, &here, "Main reply").await;
    let mut replies = Vec::new();
    while replies.is_empty() {
        match phone.next_any().await {
            ToPhone::Item {
                item: PhoneItem::Reply { text, .. },
                ..
            } => replies.push(text),
            ToPhone::Item {
                item: PhoneItem::You { text, .. },
                ..
            } => assert_eq!(text, "Here"),
            ToPhone::Item { item, .. } => {
                assert!(
                    !matches!(item, PhoneItem::Tool { .. }),
                    "unexpected item: {item:?}"
                );
            }
            ToPhone::Live { text, .. } => {
                assert!(!text.contains("secret"), "{text}");
            }
            _ => {}
        }
    }
    assert_eq!(replies, ["Main reply"]);
}
