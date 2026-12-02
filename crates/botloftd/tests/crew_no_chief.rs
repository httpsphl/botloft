//! A crew without a chief (spec 10.2): the owner removes the chief, the
//! others tell the owner what only a chief could do, and a chief can come
//! back, also as a new bot. The daily summary follows the chief (29.2).

mod common;

use std::path::Path;

use botloft_core::protocol::BotState;
use common::bots::ready_bot;
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

struct Site {
    t: TestDaemon,
    app: Client,
    crew: Value,
    chief: Value,
}

/// A crew "Site" created with its chief.
async fn site() -> Site {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let crew = app
        .call(
            "crews.create",
            json!({
                "name": "Site",
                "lead": { "name": "Chefe", "role": "Leads the crew", "instructions": "Build the bakery's site" },
            }),
        )
        .await
        .expect("crew");
    let bots = app
        .call("bots.list", json!({ "crewId": crew["id"] }))
        .await
        .expect("bots");
    let chief = bots[0].clone();
    t.until_state(&chief, BotState::Idle).await;
    Site {
        t,
        app,
        crew,
        chief,
    }
}

async fn set_lead(s: &mut Site, bot: Value) -> Value {
    s.app
        .call(
            "crews.setLead",
            json!({ "crewId": s.crew["id"], "botId": bot }),
        )
        .await
        .expect("chief")
}

fn rules(bot: &Value) -> String {
    let workspace = bot["workspace"].as_str().expect("workspace");
    std::fs::read_to_string(Path::new(workspace).join(".claude/rules/botloft.md")).expect("rules")
}

/// A routine for `bot`, every day at 18:00.
async fn routine_for(app: &mut Client, bot: &Value, name: &str, prompt: &str) -> Value {
    app.call(
        "routines.create",
        json!({
            "botId": bot["id"],
            "name": name,
            "prompt": prompt,
            "schedule": { "kind": "weekly", "days": [1, 2, 3, 4, 5, 6, 7], "time": "18:00" },
            "timezone": "UTC",
            "overlap": "skip",
            "missed": "run_once",
        }),
    )
    .await
    .expect("routine")
}

/// The daily summary as the app makes it: its request names `crew_activity`.
async fn summary_for(app: &mut Client, bot: &Value) -> Value {
    let prompt = "The day is ending. Use crew_activity and write me a short summary.";
    routine_for(app, bot, "Daily summary", prompt).await
}

async fn routine(app: &mut Client, id: &Value) -> Value {
    let all = app
        .call("routines.list", json!({}))
        .await
        .expect("routines");
    let all = all.as_array().expect("list");
    all.iter()
        .find(|routine| routine["id"] == *id)
        .cloned()
        .expect("routine")
}

async fn refused(mcp: &mut Mcp, tool: &str, arguments: Value) -> String {
    mcp.tool(tool, arguments).await.expect_err(tool)
}

#[tokio::test]
async fn without_a_chief_the_others_tell_the_owner() {
    let mut s = site().await;
    let (_, _, mut writer) = ready_bot(&s.t, &mut s.app, &s.crew, "Writer").await;
    let crew = set_lead(&mut s, Value::Null).await;
    assert_eq!(crew["leadBotId"], Value::Null);
    assert!(rules(&s.chief).contains("tell the owner what it needs"));

    let designer = json!({
        "name": "Designer",
        "role": "Draws each page",
        "instructions": "Design the pages in shared/design.",
        "reason": "The site needs a look.",
    });
    let calls = [
        ("suggest_bot", designer),
        ("list_bot_templates", json!({})),
        ("crew_activity", json!({})),
        ("set_crew_logo", json!({ "remove": true })),
        ("retry_agent", json!({ "bot": "chefe" })),
        ("change_bot", json!({ "bot": "chefe", "name": "Boss" })),
    ];
    for (tool, arguments) in calls {
        let error = refused(&mut writer, tool, arguments).await;
        assert!(error.contains("this crew has no chief"), "{tool}: {error}");
        assert!(error.contains("tell_owner"), "{tool}: {error}");
    }

    // With a chief again, the others ask it.
    let boss = json!({
        "crewId": s.crew["id"], "name": "Boss", "role": "Leads", "instructions": "", "lead": true,
    });
    s.app.call("bots.create", boss).await.expect("new chief");
    let error = refused(&mut writer, "crew_activity", json!({})).await;
    assert!(error.contains("ask the chief"), "{error}");
}

#[tokio::test]
async fn the_owner_makes_a_new_agent_the_chief() {
    let mut s = site().await;
    let chief = s.chief.clone();
    let summary = summary_for(&mut s.app, &chief).await;
    let boss = json!({
        "crewId": s.crew["id"],
        "name": "Boss",
        "role": "Leads the crew",
        "instructions": "Keep the bakery's site up",
        "lead": true,
    });
    let boss = s.app.call("bots.create", boss).await.expect("new chief");
    let crews = s.app.call("crews.list", json!({})).await.expect("crews");
    assert_eq!(crews[0]["leadBotId"], boss["id"]);
    // It leads from its first start, and the chief before it stops.
    assert!(rules(&boss).contains("## You lead this crew"));
    assert!(!rules(&chief).contains("## You lead this crew"));
    assert_eq!(
        routine(&mut s.app, &summary["id"]).await["botId"],
        boss["id"]
    );

    let process = s.t.process_of(&boss).await;
    s.t.until_state(&boss, BotState::Idle).await;
    let mut mcp = Mcp::new(s.t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let roster = mcp.tool("crew_roster", json!({})).await.expect("roster");
    assert_eq!(roster["you_lead"], true);
}

#[tokio::test]
async fn the_daily_summary_follows_the_chief() {
    let mut s = site().await;
    let chief = s.chief.clone();
    let (writer, _, _) = ready_bot(&s.t, &mut s.app, &s.crew, "Writer").await;
    let summary = summary_for(&mut s.app, &chief).await;
    let morning = routine_for(&mut s.app, &chief, "Morning", "Check the orders.").await;

    set_lead(&mut s, writer["id"].clone()).await;
    let moved = routine(&mut s.app, &summary["id"]).await;
    assert_eq!(moved["botId"], writer["id"]);
    assert_eq!(moved["enabled"], true);
    // The chief's other routines stay with it.
    assert_eq!(
        routine(&mut s.app, &morning["id"]).await["botId"],
        chief["id"]
    );

    // Without a chief it waits, off, for the next one.
    set_lead(&mut s, Value::Null).await;
    let off = routine(&mut s.app, &summary["id"]).await;
    assert_eq!(off["botId"], writer["id"]);
    assert_eq!(off["enabled"], false);
    assert_eq!(off["nextRunAt"], Value::Null);

    set_lead(&mut s, chief["id"].clone()).await;
    let back = routine(&mut s.app, &summary["id"]).await;
    assert_eq!(back["botId"], chief["id"]);
    assert_eq!(back["enabled"], false);
}

#[tokio::test]
async fn an_archived_chief_comes_back_with_its_summary_off() {
    let mut s = site().await;
    let chief = s.chief.clone();
    let summary = summary_for(&mut s.app, &chief).await;
    s.app
        .call("bots.archive", json!({ "botId": chief["id"] }))
        .await
        .expect("archive");
    s.app
        .call("bots.unarchive", json!({ "botId": chief["id"] }))
        .await
        .expect("unarchive");
    let crews = s.app.call("crews.list", json!({})).await.expect("crews");
    assert_eq!(crews[0]["leadBotId"], Value::Null);
    let back = routine(&mut s.app, &summary["id"]).await;
    assert_eq!(back["botId"], chief["id"]);
    assert_eq!(back["enabled"], false);
}
