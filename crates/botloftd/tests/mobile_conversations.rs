//! The phone and an agent's conversations (spec 28.12, 40.7): what happens
//! in one reaches only the phones that have it open, and any of them moves
//! the agent's line in the list. `mobile_conversation_acts.rs` has a page
//! that lists, opens, writes to, names and archives them.

mod common;

use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotState, FromPhone, PhoneItem, ToPhone};
use common::bots::ready_bot;
use common::conversations::{begin, open, send, took};
use common::mobile::{connect_phone, setup};
use common::stream;
use serde_json::json;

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
            conversation_id: None,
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
                ToPhone::Conversation { .. } => panic!("a page that does not list conversations"),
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
