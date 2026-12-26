//! An agent's settings from the phone (spec 28.16): it reads them, pauses
//! and resumes the agent, and changes its model and effort, the same as
//! the app does; its permission mode only with the PIN's powers (28.5).

mod common;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, ChatLine, FromPhone, PermissionMode, PhoneAgent, ToPhone,
};
use common::bots::ready_bot;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello};
use serde_json::json;

/// What the computer answers to `agent`.
async fn settings(phone: &mut Phone, req: u32, bot: &BotId) -> Option<PhoneAgent> {
    let ask = FromPhone::Agent {
        req,
        bot_id: bot.clone(),
    };
    phone.send(&ask).await;
    loop {
        if let ToPhone::Agent {
            req: answered,
            agent,
        } = phone.next().await
            && answered == req
        {
            return agent;
        }
    }
}

fn set(client_id: &str, bot: &BotId) -> FromPhone {
    FromPhone::AgentSet {
        client_id: client_id.into(),
        bot_id: bot.clone(),
        paused: None,
        model: None,
        effort: None,
        mode: None,
        runs_on: None,
    }
}

fn set_mode(client_id: &str, bot: &BotId, to: PermissionMode) -> FromPhone {
    let mut asked = set(client_id, bot);
    if let FromPhone::AgentSet { mode, .. } = &mut asked {
        *mode = Some(to);
    }
    asked
}

/// Says hello with the PIN on.
async fn hello_with_pin(phone: &mut Phone) {
    let caps = CAPS.iter().map(|cap| (*cap).to_owned()).collect();
    phone.send(&FromPhone::Hello { caps, pin: true }).await;
    while !matches!(phone.next().await, ToPhone::Hello { powers: true, .. }) {}
}

/// The next line of `bot` that reaches the phone.
async fn line(phone: &mut Phone, bot: &BotId) -> ChatLine {
    loop {
        if let ToPhone::Line { bot: line } = phone.next_any().await
            && &line.bot_id == bot
        {
            return line;
        }
    }
}

#[tokio::test]
async fn the_phone_pauses_an_agent_and_changes_its_model_and_effort() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, _main, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let id = bot_id(&bot);

    let first = settings(&mut phone, 1, &id).await.expect("the agent");
    assert_eq!(first.agent, AgentKind::Claude);
    assert!(!first.paused && !first.crew_paused);
    assert_eq!(first.model, BotModel::Default);

    // Paused, it says so on its line, to every phone.
    let mut pause = set("p1", &id);
    if let FromPhone::AgentSet { paused, .. } = &mut pause {
        *paused = Some(true);
    }
    phone.send(&pause).await;
    assert_eq!(acted(&mut phone, "p1").await, (true, None));
    assert!(line(&mut phone, &id).await.paused);
    assert!(settings(&mut phone, 2, &id).await.expect("agent").paused);

    // The model and the effort, one at a time.
    let mut model = set("m1", &id);
    if let FromPhone::AgentSet { model: asked, .. } = &mut model {
        *asked = Some(BotModel::Opus);
    }
    phone.send(&model).await;
    assert_eq!(acted(&mut phone, "m1").await, (true, None));
    let mut effort = set("e1", &id);
    if let FromPhone::AgentSet { effort: asked, .. } = &mut effort {
        *asked = Some(BotEffort::High);
    }
    phone.send(&effort).await;
    assert_eq!(acted(&mut phone, "e1").await, (true, None));
    let now = settings(&mut phone, 3, &id).await.expect("agent");
    assert_eq!((now.model, now.effort), (BotModel::Opus, BotEffort::High));

    // Two changes at once, or none, are not one change.
    let mut both = set("b1", &id);
    if let FromPhone::AgentSet { paused, model, .. } = &mut both {
        *paused = Some(false);
        *model = Some(BotModel::Haiku);
    }
    phone.send(&both).await;
    assert_eq!(
        acted(&mut phone, "b1").await,
        (false, Some("invalid".into()))
    );
    phone.send(&set("n1", &id)).await;
    assert_eq!(
        acted(&mut phone, "n1").await,
        (false, Some("invalid".into()))
    );

    // Resumed, its line says so too.
    let mut resume = set("r1", &id);
    if let FromPhone::AgentSet { paused, .. } = &mut resume {
        *paused = Some(false);
    }
    phone.send(&resume).await;
    assert_eq!(acted(&mut phone, "r1").await, (true, None));
    assert!(!line(&mut phone, &id).await.paused);

    // An agent that is not there has no settings.
    assert_eq!(settings(&mut phone, 4, &BotId::generate()).await, None);
}

#[tokio::test]
async fn the_mode_changes_from_the_phone_only_with_its_powers() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, _main, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    let id = bot_id(&bot);
    let first = settings(&mut phone, 1, &id).await.expect("the agent");
    assert!(first.mode.is_some_and(|mode| mode != PermissionMode::Plan));

    // Without the PIN, the mode stays.
    phone.send(&set_mode("m1", &id, PermissionMode::Plan)).await;
    assert_eq!(
        acted(&mut phone, "m1").await,
        (false, Some("needs_pin".into()))
    );

    // With it, the same as at the computer.
    hello_with_pin(&mut phone).await;
    phone.send(&set_mode("m2", &id, PermissionMode::Plan)).await;
    assert_eq!(acted(&mut phone, "m2").await, (true, None));
    let now = settings(&mut phone, 2, &id).await.expect("agent");
    assert_eq!(now.mode, Some(PermissionMode::Plan));
}
