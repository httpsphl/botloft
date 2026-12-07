//! Reactions and replies on the phone (spec 28.12, 8.9, 9.3): the owner's
//! emoji on a reply goes the way of the app's and comes back to the open
//! conversation from either side, and a message can answer something in
//! the chat.

mod common;

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{FromPhone, PhoneItem, ToPhone};
use common::bots::ready_bot;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello, page, wait_for};
use common::stream;
use serde_json::{Value, json};

fn react(client_id: &str, bot: &Value, item: &ChatItemId, emoji: Option<&str>) -> FromPhone {
    FromPhone::React {
        client_id: client_id.into(),
        bot_id: bot_id(bot),
        item_id: item.clone(),
        emoji: emoji.map(str::to_owned),
    }
}

/// The next change of a reaction that reaches the phone.
async fn reaction(phone: &mut Phone) -> (ChatItemId, Option<String>) {
    loop {
        if let ToPhone::Reaction { item_id, emoji, .. } = phone.next().await {
            return (item_id, emoji);
        }
    }
}

async fn sent(phone: &mut Phone, id: &str) -> (bool, Option<String>) {
    loop {
        if let ToPhone::Sent {
            client_id,
            ok,
            reason,
        } = phone.next().await
            && client_id == id
        {
            return (ok, reason);
        }
    }
}

/// A bot that replied once, open on a phone that can use everything.
async fn replied() -> (
    common::cloud_server::CloudServer,
    common::TestDaemon,
    common::Client,
    Phone,
    Value,
    ChatItemId,
) {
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
    let ask = json!({ "botId": bot["id"], "body": "Plan the launch" });
    app.call("messages.send", ask).await.expect("send");
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("session-1")).await;
    process.emit(stream::replay(&lines[0])).await;
    process.emit(stream::text("Here is the plan.")).await;
    process.emit(stream::result(false)).await;
    let reply = wait_for(&mut phone, &bot, 10, |item| match item {
        PhoneItem::Reply { id, .. } => Some(id),
        _ => None,
    })
    .await;
    (cloud, t, app, phone, bot, reply)
}

#[tokio::test(flavor = "multi_thread")]
async fn a_reaction_from_the_phone_or_the_computer_shows_on_the_reply() {
    let (_cloud, _t, mut app, mut phone, bot, reply) = replied().await;

    phone.send(&react("r1", &bot, &reply, Some("❤️"))).await;
    assert_eq!(acted(&mut phone, "r1").await, (true, None));
    assert_eq!(
        reaction(&mut phone).await,
        (reply.clone(), Some("❤️".into()))
    );
    let items = page(&mut phone, &bot, 500).await;
    assert!(items.iter().any(|item| matches!(
        item,
        PhoneItem::Reply { id, reaction: Some(emoji), .. } if *id == reply && emoji == "❤️"
    )));

    // At the computer: the phone hears of it.
    let off = json!({ "botId": bot["id"], "itemId": reply, "emoji": null });
    app.call("reactions.set", off).await.expect("take it off");
    assert_eq!(reaction(&mut phone).await, (reply.clone(), None));

    // An emoji that is not one of the owner's, or something that is not a reply.
    phone.send(&react("r2", &bot, &reply, Some("🦄"))).await;
    assert_eq!(
        acted(&mut phone, "r2").await,
        (false, Some("invalid".into()))
    );
    let elsewhere = react("r3", &bot, &ChatItemId::generate(), Some("👍"));
    phone.send(&elsewhere).await;
    assert_eq!(
        acted(&mut phone, "r3").await,
        (false, Some("not_found".into()))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_page_without_reactions_hears_nothing_of_them() {
    let (_cloud, _t, mut app, mut phone, bot, reply) = replied().await;
    hello(&mut phone, &["files"]).await;
    let on = json!({ "botId": bot["id"], "itemId": reply, "emoji": "👀" });
    app.call("reactions.set", on).await.expect("react");
    // The turn's own news may still come; a reaction may not.
    while let Ok(message) =
        tokio::time::timeout(std::time::Duration::from_millis(500), phone.next()).await
    {
        assert!(
            !matches!(message, ToPhone::Reaction { .. }),
            "a reaction reached a page that cannot show it"
        );
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_message_from_the_phone_can_answer_a_reply() {
    let (_cloud, _t, _app, mut phone, bot, reply) = replied().await;
    let answer = |id: &str, to: ChatItemId| FromPhone::Send {
        client_id: id.into(),
        bot_id: bot_id(&bot),
        text: "Yes, that one".into(),
        files: None,
        reply_to: Some(to),
        conversation_id: None,
    };

    phone.send(&answer("s1", reply.clone())).await;
    assert_eq!(sent(&mut phone, "s1").await, (true, None));
    let quoted = wait_for(&mut phone, &bot, 600, |item| match item {
        PhoneItem::You {
            reply_to: Some(quote),
            ..
        } => Some(quote),
        _ => None,
    })
    .await;
    assert_eq!(quoted.item_id, reply);
    assert_eq!(quoted.text, "Here is the plan.");

    phone.send(&answer("s2", ChatItemId::generate())).await;
    assert_eq!(
        sent(&mut phone, "s2").await,
        (false, Some("not_found".into()))
    );
}
