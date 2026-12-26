//! The engine and the model of an agent from the phone (spec 28.16): the
//! engines that are on and ready, each with its last list, and a move that
//! the computer refuses when it would refuse it to the app.

mod common;

use std::path::{Path, PathBuf};

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, AgentModel, BotEffort, BotModel, BotState, EnginesOn, FromPhone, PhoneAgent,
    PhoneRunsOn, ToPhone,
};
use botloftd::engine_models::learned;
use common::TestDaemon;
use common::bots::ready_bot;
use common::conversations::send;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello};
use serde_json::{Value, json};

const NEON: &str = "gemini-4-neon-low";

/// A program that says a version and that someone is signed in, and does
/// nothing else: the computer's own `agy` is never run.
fn agy_in(folder: &Path) -> PathBuf {
    let (name, script) = if cfg!(windows) {
        (
            "agy.cmd",
            "@echo off\r\nif \"%1\"==\"--version\" echo 99.0.0\r\n",
        )
    } else {
        (
            "agy",
            "#!/bin/sh\nif [ \"$1\" = --version ]; then echo 99.0.0; fi\n",
        )
    };
    let program = folder.join(name);
    std::fs::write(&program, script).expect("script");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let runs = std::fs::Permissions::from_mode(0o755);
        std::fs::set_permissions(&program, runs).expect("may run");
    }
    program
}

/// Antigravity on with a program that answers, and Codex on with none.
fn turn_on(t: &TestDaemon, folder: &Path) {
    let supervisor = &t.daemon.supervisor;
    supervisor.set_program(AgentKind::Agy, agy_in(folder).display().to_string());
    let missing = folder.join("codex.exe").display().to_string();
    supervisor.set_program(AgentKind::Codex, missing);
    supervisor.set_engines(common::every_engine());
    let neon = AgentModel {
        id: NEON.into(),
        name: "Gemini 4 Neon (Low)".into(),
        description: None,
        efforts: Vec::new(),
        effort: None,
    };
    learned(&t.daemon, AgentKind::Agy, vec![neon]);
}

async fn settings(phone: &mut Phone, bot: &BotId) -> PhoneAgent {
    let ask = FromPhone::Agent {
        req: 1,
        bot_id: bot.clone(),
    };
    phone.send(&ask).await;
    loop {
        if let ToPhone::Agent { agent, .. } = phone.next().await {
            return agent.expect("the agent");
        }
    }
}

/// One `agent.set`, and what the computer said of it.
async fn set(phone: &mut Phone, bot: &BotId, change: Value) -> (bool, Option<String>) {
    let id = change.to_string();
    let mut asked = json!({ "t": "agent.set", "clientId": id, "botId": bot });
    for (key, value) in change.as_object().expect("a change") {
        asked[key] = value.clone();
    }
    let asked: FromPhone = serde_json::from_value(asked).expect("agent.set");
    phone.send(&asked).await;
    acted(phone, &id).await
}

fn on(agent: AgentKind, model: Option<&str>) -> Value {
    let on = PhoneRunsOn {
        agent,
        model: model.map(str::to_owned),
    };
    json!({ "runsOn": on })
}

fn refused(why: &str) -> (bool, Option<String>) {
    (false, Some(why.to_owned()))
}

fn engines(agent: &PhoneAgent) -> Vec<AgentKind> {
    agent.engines.iter().map(|list| list.agent).collect()
}

#[tokio::test(flavor = "multi_thread")]
async fn the_phone_moves_an_agent_to_an_engine_that_is_ready_and_back() {
    let folder = tempfile::tempdir().expect("folder");
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let (bot, _main, _) = ready_bot(&t, &mut app, &crew.expect("crew"), "Lead").await;
    let id = bot_id(&bot);

    // Claude Code alone, as it comes.
    let first = settings(&mut phone, &id).await;
    assert_eq!(engines(&first), [AgentKind::Claude]);
    let to_agy = on(AgentKind::Agy, Some(NEON));
    let off = set(&mut phone, &id, to_agy.clone()).await;
    assert!(!off.0, "{off:?}");

    // On, the one that can run is there with its models; the one with no
    // program is put right at the computer.
    turn_on(&t, folder.path());
    let both = settings(&mut phone, &id).await;
    assert_eq!(engines(&both), [AgentKind::Claude, AgentKind::Agy]);
    assert_eq!(both.engines[1].models[0].id, NEON);

    assert_eq!(set(&mut phone, &id, to_agy).await, (true, None));
    let there = settings(&mut phone, &id).await;
    assert_eq!(engines(&there), [AgentKind::Agy, AgentKind::Claude]);
    assert_eq!(there.agent, AgentKind::Agy);
    assert_eq!(there.agent_model.as_deref(), Some(NEON));
    // Its effort is in the model, and Claude's models are not its own.
    let effort = json!({ "effort": BotEffort::High });
    assert_eq!(set(&mut phone, &id, effort).await, refused("invalid"));
    let opus = json!({ "model": BotModel::Opus });
    assert_eq!(set(&mut phone, &id, opus).await, refused("invalid"));
    // With no model, the one it uses by itself.
    let by_itself = on(AgentKind::Agy, None);
    assert_eq!(set(&mut phone, &id, by_itself).await, (true, None));
    assert_eq!(settings(&mut phone, &id).await.agent_model, None);

    let back = on(AgentKind::Claude, Some("opus"));
    assert_eq!(set(&mut phone, &id, back).await, (true, None));
    let home = settings(&mut phone, &id).await;
    assert_eq!(
        (home.agent, home.model),
        (AgentKind::Claude, BotModel::Opus)
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_at_work_stays_on_its_engine() {
    let folder = tempfile::tempdir().expect("folder");
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let (bot, _main, _) = ready_bot(&t, &mut app, &crew.expect("crew"), "Lead").await;
    let id = bot_id(&bot);
    turn_on(&t, folder.path());

    send(&mut app, &bot, "work", None).await;
    t.until_state(&bot, BotState::Busy).await;
    let to_agy = on(AgentKind::Agy, Some(NEON));
    let answer = set(&mut phone, &id, to_agy).await;
    assert_eq!(answer, refused("working"));
    assert_eq!(settings(&mut phone, &id).await.agent, AgentKind::Claude);

    // Another model of its own waits for its turn to end, as at the computer.
    let sonnet = on(AgentKind::Claude, Some("sonnet"));
    assert_eq!(set(&mut phone, &id, sonnet).await, (true, None));
    // Turned off meanwhile, the other one is no longer offered.
    t.daemon.supervisor.set_engines(EnginesOn::default());
    assert_eq!(
        engines(&settings(&mut phone, &id).await),
        [AgentKind::Claude]
    );
}
