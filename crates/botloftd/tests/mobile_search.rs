//! Searching the chats from the phone (spec 28.18): hits as the phone shows
//! them, a page at a time, the queries it refuses, and a chat opened at a
//! hit.

mod common;

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{FromPhone, PhoneFound, PhoneItem, SenderKind, ToPhone};
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, bot_id, hello};
use serde_json::{Value, json};

/// The answer to one `search`; the test's pages fit one part.
async fn search(
    phone: &mut Phone,
    req: u32,
    query: &str,
    before: Option<ChatItemId>,
) -> PhoneFound {
    let query = query.to_owned();
    phone.send(&FromPhone::Search { req, query, before }).await;
    loop {
        if let ToPhone::Found(found) = phone.next().await
            && found.req == req
        {
            assert!(found.done);
            return found;
        }
    }
}

/// The chat as the phone opens it at `until`, and whether older items are left.
async fn opened_at(
    phone: &mut Phone,
    bot: &Value,
    req: u32,
    until: ChatItemId,
) -> (Vec<String>, bool) {
    let page = FromPhone::History {
        req,
        bot_id: bot_id(bot),
        before: None,
        until: Some(until),
        conversation_id: None,
    };
    phone.send(&page).await;
    loop {
        if let ToPhone::History {
            req: got,
            items,
            more,
            done,
            ..
        } = phone.next().await
            && got == req
        {
            assert!(done);
            let ids = items.iter().map(id_of).collect();
            return (ids, more);
        }
    }
}

fn id_of(item: &PhoneItem) -> String {
    let item = serde_json::to_value(item).expect("json");
    item["id"].as_str().expect("id").to_owned()
}

#[tokio::test(flavor = "multi_thread")]
async fn the_phone_searches_the_chats_and_opens_one_at_a_hit() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let bot = json!({ "crewId": crew["id"], "name": "Scout", "role": "", "instructions": "" });
    let bot = app.call("bots.create", bot).await.expect("bot");
    for n in 1..=25 {
        let body = format!("Weather report number {n}");
        app.call("messages.send", json!({ "botId": bot["id"], "body": body }))
            .await
            .expect("sent");
    }
    app.call(
        "messages.send",
        json!({ "botId": bot["id"], "body": "Thanks!" }),
    )
    .await
    .expect("sent");

    // Newest first, a page at a time.
    let first = search(&mut phone, 1, "previsao WEATH", None).await;
    assert_eq!(
        (first.hits.len(), first.more, first.reason),
        (0, false, None)
    );
    let first = search(&mut phone, 2, "weather", None).await;
    assert_eq!((first.hits.len(), first.more), (20, true));
    let newest = &first.hits[0];
    assert_eq!(newest.bot_id, bot_id(&bot));
    assert_eq!(newest.from, Some(SenderKind::Owner));
    assert_eq!(newest.from_name, None);
    assert_eq!(
        newest.conversation_id, None,
        "the main conversation goes unnamed"
    );
    assert!(
        newest.snippet.contains("\u{2}Weather\u{3}") && newest.snippet.contains("25"),
        "{:?}",
        newest.snippet
    );
    let before = first.hits.last().map(|hit| hit.item_id.clone());
    let rest = search(&mut phone, 3, "weather", before).await;
    assert_eq!((rest.hits.len(), rest.more), (5, false));

    // Too short to search: nothing, and why.
    let refused = search(&mut phone, 4, "a", None).await;
    assert_eq!(refused.reason.as_deref(), Some("invalid"));

    // At a hit: from it to the newest, with older items left.
    let third = first.hits[2].item_id.clone();
    let (ids, more) = opened_at(&mut phone, &bot, 5, third.clone()).await;
    assert_eq!(ids.first().map(String::as_str), Some(third.as_str()));
    assert!(
        ids.len() >= 4,
        "the hit, two newer reports and the thanks: {ids:?}"
    );
    assert!(more);

    // A hit that is not in the chat opens it at the newest.
    let (ids, _) = opened_at(&mut phone, &bot, 6, ChatItemId::generate()).await;
    assert_eq!(ids.len(), 20);
    drop(t);
}
