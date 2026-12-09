//! A card an agent showed, answered from the phone (spec 8.11, 28.12): the
//! reply carries its buttons, options and form; `card.act` answers the
//! version the phone shows, the same as the app's `chat.act`; and the card
//! comes back answered.

mod common;

use std::collections::BTreeMap;

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{FromPhone, PhoneCardAct, PhoneItem};
use common::bots::{ready_bot, text_of};
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello, page};
use serde_json::{Value, json};

fn act(
    client_id: &str,
    bot: &Value,
    item: &ChatItemId,
    version: u32,
    button: Option<&str>,
    form: Option<&[(&str, &str)]>,
) -> FromPhone {
    FromPhone::CardAct {
        client_id: client_id.into(),
        bot_id: bot_id(bot),
        item_id: item.clone(),
        version,
        button: button.map(str::to_owned),
        form: form.map(|values| {
            values
                .iter()
                .map(|(id, value)| ((*id).to_owned(), (*value).to_owned()))
                .collect::<BTreeMap<_, _>>()
        }),
    }
}

/// The card `id` as the phone's history shows it: its text and what can be
/// answered.
async fn on_phone(
    phone: &mut Phone,
    bot: &Value,
    req: u32,
    id: &ChatItemId,
) -> (String, Option<PhoneCardAct>) {
    page(phone, bot, req)
        .await
        .into_iter()
        .find_map(|item| match item {
            PhoneItem::Reply {
                id: shown,
                text,
                card,
                ..
            } if shown == *id => Some((text, card)),
            _ => None,
        })
        .expect("the card")
}

fn card_id(shown: &Value) -> ChatItemId {
    serde_json::from_value(shown["card_id"].clone()).expect("card id")
}

#[tokio::test(flavor = "multi_thread")]
async fn a_card_is_answered_from_the_phone_once_per_version() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, mut mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let card = json!({
        "title": "Publish?",
        "blocks": [
            { "type": "text", "text": "The post is ready." },
            { "type": "buttons", "buttons": [
                { "id": "publish", "label": "Publish" },
                { "id": "wait", "label": "Wait a day" },
            ] },
        ],
    });
    let shown = mcp.tool("show_card", card.clone()).await.expect("shown");
    let id = card_id(&shown);

    let (text, act_on) = on_phone(&mut phone, &bot, 1, &id).await;
    assert!(text.contains("The post is ready."), "{text}");
    let act_on = act_on.expect("its buttons");
    assert_eq!(act_on.version, 1);
    let labels: Vec<&str> = act_on
        .buttons
        .iter()
        .map(|one| one.label.as_str())
        .collect();
    assert_eq!(labels, ["Publish", "Wait a day"]);
    assert!(act_on.form.is_none() && act_on.answered.is_none());

    // A version the phone did not see, a button the card does not have, a
    // card of another agent.
    phone
        .send(&act("c1", &bot, &id, 2, Some("publish"), None))
        .await;
    assert_eq!(
        acted(&mut phone, "c1").await,
        (false, Some("changed".into()))
    );
    phone
        .send(&act("c2", &bot, &id, 1, Some("nope"), None))
        .await;
    assert_eq!(
        acted(&mut phone, "c2").await,
        (false, Some("invalid".into()))
    );
    let other = json!({ "id": botloft_core::ids::BotId::generate() });
    phone
        .send(&act("c3", &other, &id, 1, Some("publish"), None))
        .await;
    assert_eq!(
        acted(&mut phone, "c3").await,
        (false, Some("not_found".into()))
    );

    phone
        .send(&act("c4", &bot, &id, 1, Some("publish"), None))
        .await;
    assert_eq!(acted(&mut phone, "c4").await, (true, None));
    let lines = process.wait_lines(1).await;
    assert_eq!(
        text_of(&lines[0]),
        format!("Answer on your card {id} \"Publish?\":\n\nPublish")
    );
    let (_, answered) = on_phone(&mut phone, &bot, 2, &id).await;
    let answered = answered.expect("still its buttons").answered;
    assert_eq!(
        answered.expect("answered").button.as_deref(),
        Some("Publish")
    );

    // One answer per version.
    phone
        .send(&act("c5", &bot, &id, 1, Some("wait"), None))
        .await;
    assert_eq!(
        acted(&mut phone, "c5").await,
        (false, Some("changed".into()))
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_form_and_options_are_answered_from_the_phone() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, mut mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let form = json!({
        "title": "The trip",
        "blocks": [{ "type": "form", "submit": "Book", "fields": [
            { "id": "city", "label": "City", "kind": "text", "required": true },
            { "id": "nights", "label": "Nights", "kind": "number" },
            { "id": "hotel", "label": "Hotel", "kind": "check" },
        ] }],
    });
    let id = card_id(&mcp.tool("show_card", form).await.expect("shown"));
    let (_, act_on) = on_phone(&mut phone, &bot, 1, &id).await;
    let form = act_on.expect("its form").form.expect("a form");
    assert_eq!(form.submit.as_deref(), Some("Book"));
    assert_eq!(form.fields.len(), 3);

    // A required field left empty.
    let empty = [("city", " "), ("nights", "2"), ("hotel", "true")];
    phone
        .send(&act("f1", &bot, &id, 1, None, Some(&empty)))
        .await;
    assert_eq!(
        acted(&mut phone, "f1").await,
        (false, Some("invalid".into()))
    );
    let filled = [("city", "Lisbon"), ("nights", "2,5"), ("hotel", "true")];
    phone
        .send(&act("f2", &bot, &id, 1, None, Some(&filled)))
        .await;
    assert_eq!(acted(&mut phone, "f2").await, (true, None));
    let lines = process.wait_lines(1).await;
    assert!(text_of(&lines[0]).ends_with("City: Lisbon\nNights: 2,5\nHotel: ✓"));
    let (_, answered) = on_phone(&mut phone, &bot, 2, &id).await;
    let answered = answered.expect("its form").answered.expect("answered");
    assert_eq!(answered.button, None);

    // An option to choose comes as a button with its title; one without an
    // id is only read.
    let options = json!({
        "title": "Which venue?",
        "blocks": [{ "type": "options", "items": [
            { "id": "hall", "title": "The hall" },
            { "title": "The garden" },
        ] }],
    });
    let id = card_id(&mcp.tool("show_card", options).await.expect("shown"));
    let (_, act_on) = on_phone(&mut phone, &bot, 3, &id).await;
    let buttons = act_on.expect("its option").buttons;
    assert_eq!(buttons.len(), 1);
    assert_eq!(
        (buttons[0].id.as_str(), buttons[0].label.as_str()),
        ("hall", "The hall")
    );

    // A card with nothing to press is only read.
    let plain = json!({ "title": "Done", "blocks": [{ "type": "text", "text": "All set." }] });
    let id = card_id(&mcp.tool("show_card", plain).await.expect("shown"));
    let (_, act_on) = on_phone(&mut phone, &bot, 4, &id).await;
    assert!(act_on.is_none());
}
