//! Assistants (spec 46): agents in none of the owner's crews, each alone in
//! a hidden crew whose folder is its own, with no chief.

mod common;

use std::path::Path;

use botloft_core::protocol::BotState;
use common::bots::ready_bot;
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

/// Creates an assistant and waits for its process. Returns the agent, its
/// hidden crew, its launch arguments and its MCP client.
async fn assistant(
    t: &TestDaemon,
    app: &mut Client,
    name: &str,
) -> (Value, Value, Vec<String>, Mcp) {
    let new = json!({ "name": name, "role": "Keeps my agenda", "instructions": "" });
    let bot = app.call("bots.create", new).await.expect("assistant");
    let process = t.process_of(&bot).await;
    t.until_state(&bot, BotState::Idle).await;
    let crew = crew_of(app, &bot).await;
    let mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    (bot, crew, process.args(), mcp)
}

async fn crew_of(app: &mut Client, bot: &Value) -> Value {
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    let crews = crews.as_array().expect("list");
    crews
        .iter()
        .find(|crew| crew["id"] == bot["crewId"])
        .cloned()
        .expect("its crew")
}

fn read(bot: &Value, file: &str) -> String {
    let workspace = bot["workspace"].as_str().expect("workspace");
    std::fs::read_to_string(Path::new(workspace).join(file)).expect(file)
}

/// The folders `bot` may not read with its own tools (spec 7.5).
fn denied(bot: &Value) -> Vec<String> {
    let settings: Value =
        serde_json::from_str(&read(bot, ".claude/settings.json")).expect("settings");
    let deny = settings["permissions"]["deny"].as_array().expect("deny");
    deny.iter()
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect()
}

fn rule(path: &Path) -> String {
    format!("Read({}/**)", botloftd::paths::permission_rule_path(path))
}

#[tokio::test]
async fn an_assistant_lives_alone_in_its_own_folder() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (ana, crew, args, mut mcp) = assistant(&t, &mut app, "Ana").await;
    assert_eq!(crew["system"], "solo");
    assert_eq!(crew["name"], "Ana");
    assert_eq!(crew["leadBotId"], Value::Null);

    // Its folder is the hidden crew's, beside the crews', with no `shared`.
    let folder = t.paths.crew_dir(crew["slug"].as_str().expect("slug"));
    assert_eq!(Path::new(ana["workspace"].as_str().expect("ws")), folder);
    assert_eq!(
        Path::new(crew["workFolder"].as_str().expect("work")),
        folder
    );
    assert!(folder.join("CLAUDE.md").is_file());
    assert!(!folder.join("shared").exists());
    assert!(!args.iter().any(|arg| arg == "--add-dir"), "{args:?}");

    let rules = read(&ana, ".claude/rules/botloft.md");
    assert!(rules.contains("a personal assistant of the owner"));
    assert!(rules.contains("## Working alone"));
    assert!(!rules.contains("## Working with your crew"));

    let roster = mcp.tool("crew_roster", json!({})).await.expect("roster");
    assert_eq!(roster["alone"], true);
    assert_eq!(roster["bots"], Value::Null);
    let error = mcp
        .tool("send_message", json!({ "to": "writer", "body": "Hi" }))
        .await
        .expect_err("nobody");
    assert!(error.contains("you work alone"), "{error}");
}

#[tokio::test]
async fn an_assistant_and_a_crew_keep_out_of_each_others_folders() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    // Fences are written at each start (spec 7.5): each one below starts
    // after the folders it is kept out of exist.
    let (ana, crew, _, _) = assistant(&t, &mut app, "Ana").await;
    let site = app
        .call("crews.create", json!({ "name": "Site" }))
        .await
        .expect("crew");
    let (writer, _, _) = ready_bot(&t, &mut app, &site, "Writer").await;
    let (bia, _, _, _) = assistant(&t, &mut app, "Bia").await;
    let ana_folder = t.paths.crew_dir(crew["slug"].as_str().expect("slug"));

    let writer_denied = denied(&writer);
    assert!(
        writer_denied.contains(&rule(&ana_folder)),
        "{writer_denied:?}"
    );
    let bia_denied = denied(&bia);
    assert!(
        bia_denied.contains(&rule(&t.paths.crew_dir("site"))),
        "{bia_denied:?}"
    );
    // Two assistants are apart too.
    assert!(bia_denied.contains(&rule(&ana_folder)), "{bia_denied:?}");
    assert_ne!(ana["color"], bia["color"]);
}

#[tokio::test]
async fn an_assistant_suggests_another_assistant() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (ana, crew, _, mcp) = assistant(&t, &mut app, "Ana").await;
    let mut asking = Mcp::new(mcp.addr, mcp.token.clone());
    let arguments = json!({
        "name": "Tradutor",
        "role": "Translates my letters",
        "instructions": "Translate what I send into English.",
        "reason": "The owner writes to clients abroad.",
    });
    let call = tokio::spawn(async move { asking.tool("suggest_bot", arguments).await });
    let asked = loop {
        let changed = app.notification("chat.item").await;
        let body = &changed["item"]["body"];
        if body["kind"] == "approval" && body["status"] == "pending" {
            break body.clone();
        }
    };
    assert_eq!(asked["toolName"], "mcp__botloft__suggest_bot");
    app.call(
        "approvals.answer",
        json!({ "approvalId": asked["approvalId"], "allow": true }),
    )
    .await
    .expect("answer");
    let created = call.await.expect("task").expect("created");
    assert_eq!(created["created"], true);
    let note = created["note"].as_str().expect("note");
    assert!(note.contains("a new assistant of the owner"), "{note}");

    let bots = app.call("bots.list", json!({})).await.expect("bots");
    let new = bots
        .as_array()
        .expect("list")
        .iter()
        .find(|bot| bot["name"] == "Tradutor")
        .cloned()
        .expect("the new assistant");
    let its_crew = crew_of(&mut app, &new).await;
    assert_eq!(its_crew["system"], "solo");
    assert_ne!(its_crew["id"], crew["id"]);
    assert_ne!(new["crewId"], ana["crewId"]);
}

#[tokio::test]
async fn an_assistant_has_no_chief_tools_but_the_catalog() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (_, _, _, mut mcp) = assistant(&t, &mut app, "Ana").await;
    let calls = [
        ("crew_activity", json!({})),
        ("set_crew_logo", json!({ "remove": true })),
        ("retry_agent", json!({ "bot": "ana" })),
        ("change_bot", json!({ "bot": "someone", "name": "Boss" })),
    ];
    for (tool, arguments) in calls {
        let error = mcp.tool(tool, arguments).await.expect_err(tool);
        assert!(error.contains("the owner's assistant"), "{tool}: {error}");
    }
    let roles = mcp
        .tool("list_bot_templates", json!({}))
        .await
        .expect("the catalog");
    assert!(!roles["templates"].as_array().expect("roles").is_empty());
}

#[tokio::test]
async fn a_crew_finds_an_assistant_by_its_name() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let site = app
        .call("crews.create", json!({ "name": "Site" }))
        .await
        .expect("crew");
    let (_, _, mut writer) = ready_bot(&t, &mut app, &site, "Writer").await;
    assistant(&t, &mut app, "Ana").await;

    let reach = |crew: &str| json!({ "crew": crew });
    let error = writer
        .tool("crew_roster", reach("Ana"))
        .await
        .expect_err("not yet");
    assert!(error.contains("ask_crew_access"), "{error}");
    let error = writer
        .tool("crew_roster", reach("Nobody"))
        .await
        .expect_err("no one");
    assert!(error.contains("there is no crew called"), "{error}");
}

#[tokio::test]
async fn renaming_archiving_and_deleting_an_assistant() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (ana, _, _, _) = assistant(&t, &mut app, "Ana").await;
    let update = json!({ "botId": ana["id"], "name": "Bia" });
    app.call("bots.update", update).await.expect("renamed");
    assert_eq!(crew_of(&mut app, &ana).await["name"], "Bia");

    // Archived, its crew stays and keeps its folder; it comes back.
    let id = json!({ "botId": ana["id"] });
    app.call("bots.archive", id.clone())
        .await
        .expect("archived");
    assert_eq!(crew_of(&mut app, &ana).await["archivedAt"], Value::Null);
    app.call("bots.unarchive", id.clone()).await.expect("back");

    // Deleted, its crew goes with it; the folder stays.
    let folder = ana["workspace"].as_str().expect("ws").to_owned();
    app.call("bots.delete", id).await.expect("deleted");
    let gone = app.notification("crew.deleted").await;
    assert_eq!(gone["crewId"], ana["crewId"]);
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    assert!(crews.as_array().expect("list").is_empty());
    assert!(Path::new(&folder).is_dir());
}

#[tokio::test]
async fn an_assistants_crew_takes_no_one_else() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (ana, crew, _, _) = assistant(&t, &mut app, "Ana").await;
    let refusals = [
        (
            "bots.create",
            json!({ "crewId": crew["id"], "name": "Leo", "role": "", "instructions": "" }),
        ),
        (
            "catalog.add",
            json!({ "crewId": crew["id"], "templateId": "personal-assistant", "name": "Leo", "role": "Helps" }),
        ),
        (
            "crews.setLead",
            json!({ "crewId": crew["id"], "botId": ana["id"] }),
        ),
        (
            "crews.rename",
            json!({ "crewId": crew["id"], "name": "Leo" }),
        ),
        (
            "bots.create",
            json!({ "name": "Leo", "role": "", "instructions": "", "lead": true }),
        ),
    ];
    for (method, params) in refusals {
        let failure = app.call(method, params).await.expect_err(method);
        assert!(
            failure.message.contains("assistant"),
            "{method}: {failure:?}"
        );
    }

    // From the catalog with no crew, a role becomes an assistant.
    let role = json!({ "templateId": "personal-assistant", "name": "Leo", "role": "Helps me" });
    let leo = app.call("catalog.add", role).await.expect("assistant");
    assert_eq!(crew_of(&mut app, &leo).await["system"], "solo");
}
