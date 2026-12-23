//! The phone's conversations (spec 28.12): the list, the history, writing to
//! a bot and following a reply as it is written.

mod common;

use std::time::Duration;

use botloft_core::protocol::{
    ApprovalStatus, BotState, ChatLine, FromPhone, ITEM_TEXT_MAX, PhoneItem, SEALED_MAX, ToPhone,
};
use common::bots::ready_bot;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_asks::{ask, lead};
use common::{Client, TestDaemon, stream};
use serde_json::{Value, json};

fn bot_id(bot: &Value) -> botloft_core::ids::BotId {
    bot["id"].as_str().expect("id").parse().expect("bot id")
}

/// A crew with one running bot, and a phone.
async fn start() -> (TestDaemon, Client, Phone, Value) {
    let (cloud, t, mut app) = setup().await;
    let phone = connect_phone(&cloud, &mut app).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    drop(process);
    (t, app, phone, bot)
}

/// Asks for a page and puts its parts together.
async fn history(phone: &mut Phone, bot: &Value, req: u32) -> (Vec<PhoneItem>, bool) {
    phone
        .send(&FromPhone::History {
            req,
            bot_id: bot_id(bot),
            before: None,
            until: None,
            conversation_id: None,
        })
        .await;
    let mut all = Vec::new();
    loop {
        if let ToPhone::History {
            req: got,
            items,
            more,
            done,
            ..
        } = phone.next().await
        {
            assert_eq!(got, req);
            all.extend(items);
            if done {
                return (all, more);
            }
        }
    }
}

async fn chats(phone: &mut Phone) -> Vec<ChatLine> {
    phone.send(&FromPhone::Chats).await;
    let mut all = Vec::new();
    loop {
        if let ToPhone::Chats { bots, first } = phone.next().await {
            assert_eq!(first, all.is_empty());
            all.extend(bots);
            return all;
        }
    }
}

async fn send(phone: &mut Phone, bot: &Value, id: &str, text: &str) -> (bool, Option<String>) {
    phone
        .send(&FromPhone::Send {
            client_id: id.into(),
            bot_id: bot_id(bot),
            text: text.into(),
            files: None,
            reply_to: None,
            conversation_id: None,
        })
        .await;
    loop {
        if let ToPhone::Sent {
            client_id,
            ok,
            reason,
        } = phone.next().await
        {
            assert_eq!(client_id, id);
            return (ok, reason);
        }
    }
}

#[tokio::test]
async fn the_list_has_the_active_bots_and_the_history_has_text_without_tool_output() {
    let (t, mut app, mut phone, bot) = start().await;
    let crew_id = app
        .call("crews.list", Value::Null)
        .await
        .expect("crews")
        .as_array()
        .and_then(|crews| crews.first().cloned())
        .expect("a crew")["id"]
        .clone();
    let gone = app
        .call(
            "bots.create",
            json!({ "crewId": crew_id, "name": "Old", "role": "x", "instructions": "" }),
        )
        .await
        .expect("second bot");
    app.call("bots.archive", json!({ "botId": gone["id"] }))
        .await
        .expect("archive");

    let list = chats(&mut phone).await;
    assert_eq!(list.len(), 1, "{list:?}");
    assert_eq!(
        (list[0].name.as_str(), list[0].crew.as_str()),
        ("Lead", "Ops")
    );
    assert_eq!(list[0].state, BotState::Idle);

    // The owner writes from the phone; the bot uses a tool and replies.
    assert_eq!(
        send(&mut phone, &bot, "c1", "Hello from here").await,
        (true, None)
    );
    let process = t.process_of(&bot).await;
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("s1")).await;
    process
        .emit(stream::replay(lines.last().expect("line")))
        .await;
    process
        .emit(stream::tool_use("t1", "Bash", json!({ "command": "ls" })))
        .await;
    process
        .emit(stream::tool_result("t1", "TOP-SECRET-OUTPUT", false))
        .await;
    process.emit(stream::text(&"é".repeat(ITEM_TEXT_MAX))).await;
    process.emit(stream::result(false)).await;

    let mut shown = Vec::new();
    for _ in 0..200 {
        shown = history(&mut phone, &bot, 1).await.0;
        if shown
            .iter()
            .any(|item| matches!(item, PhoneItem::Reply { .. }))
        {
            break;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    let kinds: Vec<&str> = shown
        .iter()
        .map(|item| match item {
            PhoneItem::You { .. } => "you",
            PhoneItem::Tool { .. } => "tool",
            PhoneItem::Reply { .. } => "reply",
            other => panic!("{other:?}"),
        })
        .collect();
    assert_eq!(
        kinds,
        ["you", "tool", "reply"],
        "oldest first, no finished turn"
    );
    let wire = serde_json::to_string(&shown).expect("json");
    assert!(
        !wire.contains("TOP-SECRET-OUTPUT"),
        "a tool's output stays home"
    );
    assert!(
        matches!(&shown[0], PhoneItem::You { text, cut: false, .. } if text == "Hello from here")
    );
    match &shown[2] {
        PhoneItem::Reply { text, cut, .. } => {
            assert!(*cut && text.len() <= ITEM_TEXT_MAX, "{}", text.len());
        }
        other => panic!("{other:?}"),
    }
    // A page is one sealed message at most.
    assert!(wire.len() < SEALED_MAX * 2);
}

#[tokio::test]
async fn writing_goes_the_way_of_the_app_and_has_a_limit() {
    let (_t, mut app, mut phone, bot) = start().await;
    assert_eq!(
        send(&mut phone, &bot, "a", "  ").await.1.as_deref(),
        Some("invalid")
    );
    let nobody = json!({ "id": "bot_01ARZ3NDEKTSV4RRFFQ69G5FAV" });
    assert_eq!(
        send(&mut phone, &nobody, "b", "hi").await.1.as_deref(),
        Some("not_found")
    );

    // A bot that does everything without asking can be written to: the
    // phone has its own lock (spec 28.13).
    let crew_id = app.call("crews.list", Value::Null).await.expect("crews")[0]["id"].clone();
    let wild = app
        .call(
            "bots.create",
            json!({ "crewId": crew_id, "name": "Wild", "role": "x", "instructions": "",
                    "permissionMode": "bypass_permissions" }),
        )
        .await
        .expect("bot");
    assert_eq!(send(&mut phone, &wild, "w", "hi").await, (true, None));

    // 30 a minute, counting the three tries above.
    for n in 0..27 {
        assert!(
            send(&mut phone, &bot, &format!("m{n}"), "again").await.0,
            "{n}"
        );
    }
    let refused = send(&mut phone, &bot, "last", "too many").await;
    assert_eq!(refused, (false, Some("rate_limited".into())));
}

#[tokio::test]
async fn the_open_conversation_follows_the_reply_and_the_list_hears_of_it() {
    let (t, mut app, mut phone, bot) = start().await;
    let id = bot_id(&bot);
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

    app.call("messages.send", json!({ "botId": bot["id"], "body": "Go" }))
        .await
        .expect("send");
    let process = t.process_of(&bot).await;
    let lines = process.wait_lines(1).await;
    process.emit(stream::init("s1")).await;
    process
        .emit(stream::replay(lines.last().expect("line")))
        .await;
    process.emit(stream::delta("Hel")).await;
    process.emit(stream::delta("lo")).await;
    process.emit(stream::text("Hello")).await;
    process.emit(stream::result(false)).await;

    let (mut lives, mut items, mut line) = (Vec::new(), Vec::new(), None);
    let replied = |items: &[PhoneItem]| {
        items
            .iter()
            .any(|item| matches!(item, PhoneItem::Reply { .. }))
    };
    while !(replied(&items) && line.is_some()) {
        match phone.next_any().await {
            ToPhone::Live { text, .. } => lives.push(text),
            ToPhone::Item { item, .. } => items.push(item),
            ToPhone::Line { bot } => line = Some(bot),
            _ => {}
        }
    }
    assert!(
        items
            .iter()
            .any(|item| matches!(item, PhoneItem::You { text, .. } if text == "Go"))
    );
    // The whole text so far, and no more than one a second.
    let written: Vec<&String> = lives.iter().filter(|text| !text.is_empty()).collect();
    assert!(
        written.len() == 1 && "Hello".starts_with(written[0].as_str()),
        "{lives:?}"
    );
    assert!(line.is_some_and(|line| line.last_reply_at.is_some() || line.last.is_some()));

    // Closed, the conversation stays quiet; the list still hears of replies.
    phone
        .send(&FromPhone::Watch {
            bot_id: None,
            conversation_id: None,
        })
        .await;
    // What was still on its way from the first turn is read and dropped.
    t.until_state(&bot, BotState::Idle).await;
    chats(&mut phone).await;
    app.call(
        "messages.send",
        json!({ "botId": bot["id"], "body": "More" }),
    )
    .await
    .expect("send");
    let lines = process.wait_lines(2).await;
    t.clock.advance(Duration::from_secs(5));
    process
        .emit(stream::replay(lines.last().expect("line")))
        .await;
    process.emit(stream::delta("quiet")).await;
    process.emit(stream::text("Done")).await;
    process.emit(stream::result(false)).await;
    loop {
        match phone.next_any().await {
            ToPhone::Line { bot } => {
                assert_eq!(bot.name, "Lead");
                break;
            }
            ToPhone::Live { .. } | ToPhone::Item { .. } | ToPhone::State { .. } => {
                panic!("a closed conversation sent something")
            }
            _ => {}
        }
    }
}

#[tokio::test]
async fn reading_a_chat_on_the_computer_tells_the_phone_and_the_list_remembers() {
    let (t, mut app, mut phone, bot) = start().await;
    app.call("messages.send", json!({ "botId": bot["id"], "body": "Go" }))
        .await
        .expect("send");
    let process = t.process_of(&bot).await;
    let lines = process.wait_lines(1).await;
    stream::answer(&process, lines.last().expect("line"), "Done").await;
    // The reply is in the list.
    let mut reply_at = None;
    while reply_at.is_none() {
        if let ToPhone::Line { bot } = phone.next_any().await {
            reply_at = bot.last_reply_at;
        }
    }

    app.call("chat.read", json!({ "botId": bot["id"] }))
        .await
        .expect("read");
    loop {
        if let ToPhone::Read { bot_id: got, upto } = phone.next_any().await {
            assert_eq!(got, bot_id(&bot));
            assert_eq!(Some(upto), reply_at);
            break;
        }
    }
    // A phone that was away finds it in the list.
    let list = chats(&mut phone).await;
    assert_eq!(list[0].read_at, reply_at);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_failed_routine_reaches_the_phones_line_of_its_bot() {
    let (t, _app, mut phone, bot) = start().await;
    let routine = botloftd::service::routines::create(
        &t.daemon,
        botloft_core::protocol::RoutinesCreateParams {
            bot_id: bot_id(&bot),
            name: "Morning summary".into(),
            prompt: "Summarize.".into(),
            schedule: botloft_core::protocol::Schedule::Interval { minutes: 60 },
            timezone: "UTC".into(),
            overlap: None,
            missed: None,
        },
    )
    .expect("routine");
    botloftd::service::routines::run_now(
        &t.daemon,
        botloft_core::protocol::RoutineIdParams {
            routine_id: routine.id.clone(),
        },
    )
    .expect("run now");

    // The bot takes the routine's message up, and its turn ends in error.
    let process = t.process_of(&bot).await;
    let lines = process.wait_lines(1).await;
    process
        .emit(stream::replay(lines.last().expect("line")))
        .await;
    process.emit(stream::result(true)).await;

    // The phone hears of it on the bot's line, with the routine's name.
    let line = tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let ToPhone::Line { bot } = phone.next_any().await
                && bot.failed.is_some()
            {
                return bot;
            }
        }
    })
    .await
    .expect("a line with the failure");
    assert_eq!(line.failed.expect("failure").routine, "Morning summary");
}

/// The mark of the crew `name`, from what comes next.
async fn mark_of(phone: &mut Phone, name: &str) -> botloft_core::protocol::PhoneCrew {
    tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let ToPhone::CrewMark { crew } = phone.next_any().await
                && crew.name == name
            {
                return crew;
            }
        }
    })
    .await
    .expect("the crew's mark")
}

#[tokio::test]
async fn the_list_comes_with_each_crews_mark_and_a_new_logo_follows() {
    let (_t, mut app, mut phone, bot) = start().await;
    let lines = chats(&mut phone).await;
    let crew_id = lines[0].crew_id.clone().expect("crew id");
    assert_eq!(crew_id.as_str(), bot["crewId"].as_str().expect("crew"));
    let plain = mark_of(&mut phone, "Ops").await;
    assert_eq!((plain.logo, plain.tone), (None, None));

    let picture = image::RgbaImage::from_pixel(300, 300, image::Rgba([30, 90, 200, 255]));
    let mut png = Vec::new();
    image::DynamicImage::ImageRgba8(picture)
        .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
        .expect("png");
    use base64::Engine as _;
    let data = base64::engine::general_purpose::STANDARD.encode(png);
    app.call(
        "crews.setLogo",
        json!({ "crewId": crew_id.as_str(), "image": { "mediaType": "image/png", "data": data } }),
    )
    .await
    .expect("logo");

    // The change reaches the phone that is on, with the small copy.
    let marked = mark_of(&mut phone, "Ops").await;
    let logo = marked.logo.expect("logo");
    assert!(logo.starts_with("data:image/png;base64,"), "{logo}");
    assert!(logo.len() < SEALED_MAX, "{}", logo.len());
    assert_eq!(marked.tone, Some(botloft_core::protocol::LogoTone::Opaque));

    // An icon takes the logo's place, there too (spec 43.8).
    app.call(
        "crews.setIcon",
        json!({ "crewId": crew_id.as_str(), "icon": "clapperboard" }),
    )
    .await
    .expect("icon");
    let iconed = mark_of(&mut phone, "Ops").await;
    assert_eq!(
        iconed.icon,
        Some(botloft_core::protocol::CrewIcon::Clapperboard)
    );
    assert_eq!((iconed.logo, iconed.tone), (None, None));
}

#[tokio::test]
async fn the_list_comes_with_the_owners_crew_order_and_each_bots_place() {
    let (_t, mut app, mut phone, bot) = start().await;
    let other = app
        .call("crews.create", json!({ "name": "Other" }))
        .await
        .expect("crew");
    let ops = bot["crewId"].clone();
    app.call("crews.setOrder", json!({ "crewIds": [other["id"], ops] }))
        .await
        .expect("order");

    phone.send(&FromPhone::Chats).await;
    let order = tokio::time::timeout(Duration::from_secs(10), async {
        loop {
            if let ToPhone::CrewOrder { crew_ids } = phone.next_any().await {
                return crew_ids;
            }
        }
    })
    .await
    .expect("the order");
    let ids: Vec<&str> = order.iter().map(|id| id.as_str()).collect();
    assert_eq!(
        ids,
        [other["id"].as_str().expect("id"), ops.as_str().expect("id")]
    );

    let lines = chats(&mut phone).await;
    let lead = lines.iter().find(|line| line.name == "Lead").expect("lead");
    assert!(lead.created_at.is_some_and(|at| at > 0));
    assert!(!lead.chief, "a bot made on its own does not lead");
}

#[tokio::test]
async fn each_line_carries_the_bots_toy_the_chief_the_crowned_star() {
    let (_t, mut app, mut phone, bot) = start().await;
    let helper = app
        .call(
            "bots.create",
            json!({ "crewId": bot["crewId"], "name": "Helper", "role": "Designer de interfaces", "instructions": "" }),
        )
        .await
        .expect("helper");
    let phones = json!({ "hat": "beanie", "glasses": "none", "headphones": true });
    app.call(
        "bots.setMascot",
        json!({ "botId": helper["id"], "shape": "flower", "wear": phones }),
    )
    .await
    .expect("wear");
    app.call(
        "crews.setLead",
        json!({ "crewId": bot["crewId"], "botId": bot["id"] }),
    )
    .await
    .expect("lead");

    let lines = chats(&mut phone).await;
    let lead = lines.iter().find(|line| line.name == "Lead").expect("lead");
    assert_eq!(lead.shape, Some(botloft_core::protocol::BotShape::Star));
    let crown = lead.wear.as_ref().expect("the crown");
    assert_eq!(crown.hat, botloft_core::protocol::Hat::Crown);
    let helper = lines
        .iter()
        .find(|line| line.name == "Helper")
        .expect("helper");
    assert_eq!(helper.shape, Some(botloft_core::protocol::BotShape::Flower));
    let worn = helper.wear.as_ref().expect("its own");
    assert_eq!(worn.hat, botloft_core::protocol::Hat::Beanie);
    assert!(worn.headphones);
}

#[tokio::test]
async fn a_document_reaches_the_phone_as_one() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, _process, mut mcp) = ready_bot(&t, &mut app, &crew, "Lead").await;
    mcp.tool(
        "show_document",
        json!({
            "kind": "plan",
            "title": "Launch plan",
            "summary": "Three steps.",
            "blocks": [{ "type": "steps", "items": [{ "title": "Photos" }] }],
        }),
    )
    .await
    .expect("shown");

    let (shown, _) = history(&mut phone, &bot, 1).await;
    let document = shown
        .iter()
        .find_map(|item| match item {
            PhoneItem::Reply {
                text,
                document: Some(document),
                ..
            } => Some((text.clone(), document.clone())),
            _ => None,
        })
        .expect("a document");
    assert_eq!(document.1.kind, botloft_core::protocol::DocumentKind::Plan);
    assert_eq!(document.1.title, "Launch plan");
    assert_eq!(document.1.summary, "Three steps.");
    // An older phone still reads it all as markdown.
    assert!(
        document
            .0
            .starts_with("**Launch plan**\n\n_Three steps._\n\n1. **Photos**"),
        "{}",
        document.0
    );
}

#[tokio::test]
async fn an_answered_request_changes_the_bots_line_at_once() {
    let (cloud, t, mut app) = setup().await;
    let (process, at, _) = lead(&t, &mut app).await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    // How the request the bot's line shows stands.
    async fn status(phone: &mut Phone) -> Option<ApprovalStatus> {
        loop {
            if let ToPhone::Line { bot } = phone.next_any().await {
                return bot.last.and_then(|last| last.status);
            }
        }
    }

    let input = json!({ "command": "npm test" });
    let decision = ask(&process, &at, "toolu_1", "Bash", &input).await;
    assert_eq!(status(&mut phone).await, Some(ApprovalStatus::Pending));
    let waiting = app.call("cards.list", json!({})).await.expect("cards");
    let approval = &waiting["approvals"][0]["approvalId"];
    app.call(
        "approvals.answer",
        json!({ "approvalId": approval, "allow": true }),
    )
    .await
    .expect("answer");
    decision.await.expect("task");
    // The clock did not move: it does not wait for the next line's turn.
    assert_eq!(status(&mut phone).await, Some(ApprovalStatus::Allowed));
}
