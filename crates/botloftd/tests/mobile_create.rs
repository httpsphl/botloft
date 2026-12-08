//! Making an agent and a routine from the phone (spec 28.19): only with the
//! PIN's powers, the same as the app makes them; the new agent's line
//! reaches the phone, and a routine is set in the owner's time zone.

mod common;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    BotShape, ChatLine, FromPhone, PhoneNewAgent, PhoneNewRoutine, Schedule, ToPhone, WaitOn,
};
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, hello};
use serde_json::json;

async fn hello_with_pin(phone: &mut Phone) {
    let caps = CAPS.iter().map(|cap| (*cap).to_owned()).collect();
    phone.send(&FromPhone::Hello { caps, pin: true }).await;
    while !matches!(phone.next().await, ToPhone::Hello { powers: true, .. }) {}
}

type Made = (bool, Option<String>, Option<BotId>);

/// What came of `client_id`, and the agent it made.
async fn made(phone: &mut Phone, client_id: &str) -> Made {
    made_after(phone, client_id).await.0
}

/// The same, with the lines that came before the answer.
async fn made_after(phone: &mut Phone, client_id: &str) -> (Made, Vec<ChatLine>) {
    let mut lines = Vec::new();
    loop {
        match phone.next_any().await {
            ToPhone::ChatActed {
                client_id: answered,
                ok,
                reason,
                bot_id,
                ..
            } if answered == client_id => return ((ok, reason, bot_id), lines),
            ToPhone::Line { bot } => lines.push(bot),
            _ => {}
        }
    }
}

fn agent(client_id: &str, crew_id: Option<CrewId>, name: &str) -> FromPhone {
    FromPhone::AgentCreate(PhoneNewAgent {
        client_id: client_id.into(),
        crew_id,
        name: name.into(),
        role: "Writes the posts".into(),
        instructions: "Keep them short.".into(),
        color: None,
        shape: Some(BotShape::Flower),
    })
}

fn routine(client_id: &str, bot: &BotId, schedule: Schedule) -> FromPhone {
    FromPhone::RoutineCreate(PhoneNewRoutine {
        client_id: client_id.into(),
        bot_id: bot.clone(),
        name: "Morning summary".into(),
        prompt: "Summarize the inbox".into(),
        schedule,
    })
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_and_a_routine_are_made_from_the_phone_only_with_its_powers() {
    let (cloud, _t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let crew_id: CrewId = crew["id"].as_str().expect("id").parse().expect("crew id");

    // The PIN is off: nothing is made.
    phone.send(&agent("a1", Some(crew_id.clone()), "Lia")).await;
    assert_eq!(
        made(&mut phone, "a1").await,
        (false, Some("needs_pin".into()), None)
    );

    hello_with_pin(&mut phone).await;
    phone.send(&agent("a2", Some(crew_id), "Lia")).await;
    let ((ok, reason, bot), lines) = made_after(&mut phone, "a2").await;
    assert!(ok, "{reason:?}");
    let bot = bot.expect("the new agent");
    // Its line comes first, for the phone to open its chat.
    let line = lines
        .iter()
        .find(|line| line.bot_id == bot)
        .expect("its line before the answer");
    assert_eq!(line.name, "Lia");
    let bots = app.call("bots.list", json!({})).await.expect("bots");
    let listed = bots
        .as_array()
        .expect("list")
        .iter()
        .find(|one| one["id"] == bot.to_string())
        .expect("listed")
        .clone();
    assert_eq!(listed["role"], "Writes the posts");
    assert_eq!(listed["shape"], "flower");

    // No crew: an assistant of its own. A name that is not one.
    phone.send(&agent("a3", None, "Ana")).await;
    let (ok, _, assistant) = made(&mut phone, "a3").await;
    assert!(ok && assistant.is_some());
    phone.send(&agent("a4", None, " ")).await;
    assert_eq!(
        made(&mut phone, "a4").await,
        (false, Some("invalid".into()), None)
    );

    // A routine for Lia, in the owner's time zone; not a wait.
    let weekdays = Schedule::Weekly {
        days: vec![1, 2, 3, 4, 5],
        time: "09:00".into(),
    };
    phone.send(&routine("r1", &bot, weekdays)).await;
    assert_eq!(made(&mut phone, "r1").await, (true, None, None));
    let list = app
        .call("routines.list", json!({ "botId": bot }))
        .await
        .expect("routines");
    let made_one = &list.as_array().expect("list")[0];
    assert_eq!(made_one["name"], "Morning summary");
    assert_eq!(made_one["schedule"]["kind"], "weekly");
    assert!(
        made_one["timezone"]
            .as_str()
            .is_some_and(|zone| !zone.is_empty())
    );
    let wait = Schedule::Wait {
        on: WaitOn::Program {
            name: "backup".into(),
        },
        until: 0,
    };
    phone.send(&routine("r2", &bot, wait)).await;
    assert_eq!(
        made(&mut phone, "r2").await,
        (false, Some("wait_by_agent".into()), None)
    );

    // The owner turned the phones' powers off at the computer.
    app.call("mobile.set_powers", json!({ "on": false }))
        .await
        .expect("off");
    let daily = Schedule::Interval { minutes: 60 };
    phone.send(&routine("r3", &bot, daily)).await;
    assert_eq!(
        made(&mut phone, "r3").await,
        (false, Some("needs_pin".into()), None)
    );
}
