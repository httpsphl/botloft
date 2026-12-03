//! Moving an agent between a crew and the assistants (spec 46.8): its
//! folder goes with it, it starts a new conversation in its new place, and
//! a chief leaves its crew without one.

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use botloft_core::protocol::BotState;
use botloftd::runtime::fake::FakeProcess;
use common::bots::ready_bot;
use common::conversations::turn;
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

/// A crew "Site" with its chief.
async fn site(t: &TestDaemon, app: &mut Client) -> (Value, Value) {
    let lead = json!({ "name": "Chief", "role": "Leads", "instructions": "Build the site" });
    let crew = app
        .call("crews.create", json!({ "name": "Site", "lead": lead }))
        .await
        .expect("crew");
    let bots = app
        .call("bots.list", json!({ "crewId": crew["id"] }))
        .await
        .expect("bots");
    let chief = bots[0].clone();
    t.until_state(&chief, BotState::Idle).await;
    (crew, chief)
}

/// The process the bot started in `folder`, waiting up to 5 s for it.
async fn process_in(t: &TestDaemon, bot: &Value, folder: &Path) -> FakeProcess {
    let id = bot["id"].as_str().expect("bot id");
    for _ in 0..500 {
        let found = t.runtime.processes().into_iter().rev().find(|process| {
            process.env("BOTLOFT_BOT_ID").as_deref() == Some(id) && process.spec.cwd == folder
        });
        if let Some(process) = found {
            return process;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("bot {id} never started in {}", folder.display());
}

fn folder_of(bot: &Value) -> PathBuf {
    PathBuf::from(bot["workspace"].as_str().expect("workspace"))
}

#[tokio::test]
async fn an_agent_becomes_an_assistant_and_comes_back_with_its_folder() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (crew, _) = site(&t, &mut app).await;
    let (writer, first, _) = ready_bot(&t, &mut app, &crew, "Writer").await;
    std::fs::write(folder_of(&writer).join("notes.md"), "kept").expect("a file of its own");

    let moved = app
        .call("bots.move", json!({ "botId": writer["id"] }))
        .await
        .expect("to the assistants");
    assert_ne!(moved["crewId"], crew["id"]);
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    let solo = crews
        .as_array()
        .expect("list")
        .iter()
        .find(|each| each["id"] == moved["crewId"])
        .cloned()
        .expect("its hidden crew");
    assert_eq!(solo["system"], "solo");
    let alone = folder_of(&moved);
    assert_eq!(
        alone,
        t.paths.crew_dir(solo["slug"].as_str().expect("slug"))
    );
    assert_eq!(
        std::fs::read_to_string(alone.join("notes.md")).expect("moved"),
        "kept"
    );
    assert!(!folder_of(&writer).exists());
    assert!(first.killed());
    // It starts again there, alone, in a new conversation.
    let second = process_in(&t, &moved, &alone).await;
    let args = second.args();
    assert!(!args.iter().any(|arg| arg == "--add-dir"), "{args:?}");
    assert!(!args.iter().any(|arg| arg == "--resume"), "{args:?}");

    t.until_state(&moved, BotState::Idle).await;
    let back = app
        .call(
            "bots.move",
            json!({ "botId": writer["id"], "crewId": crew["id"] }),
        )
        .await
        .expect("back to the crew");
    assert_eq!(back["crewId"], crew["id"]);
    let home = folder_of(&back);
    assert_eq!(home, t.paths.crew_dir("site").join("writer"));
    assert_eq!(
        std::fs::read_to_string(home.join("notes.md")).expect("back"),
        "kept"
    );
    let gone = app.notification("crew.deleted").await;
    assert_eq!(gone["crewId"], solo["id"]);
    process_in(&t, &back, &home).await;
}

#[tokio::test]
async fn a_chief_that_moves_leaves_its_crew_without_one() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (crew, chief) = site(&t, &mut app).await;
    app.call("bots.move", json!({ "botId": chief["id"] }))
        .await
        .expect("to the assistants");
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    let site = crews
        .as_array()
        .expect("list")
        .iter()
        .find(|each| each["id"] == crew["id"])
        .cloned()
        .expect("the crew");
    assert_eq!(site["leadBotId"], Value::Null);
}

#[tokio::test]
async fn what_cannot_move() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (crew, _) = site(&t, &mut app).await;
    let (writer, _, _) = ready_bot(&t, &mut app, &crew, "Writer").await;
    let ana = json!({ "name": "Ana", "role": "", "instructions": "" });
    let ana = app.call("bots.create", ana).await.expect("assistant");
    let other = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("crew");
    app.call(
        "bots.create",
        json!({ "crewId": other["id"], "name": "Writer", "role": "", "instructions": "" }),
    )
    .await
    .expect("another writer");

    let refusals = [
        // Already there.
        json!({ "botId": writer["id"], "crewId": crew["id"] }),
        json!({ "botId": ana["id"] }),
        // Into an assistant's crew.
        json!({ "botId": writer["id"], "crewId": ana["crewId"] }),
        // Its name is taken there.
        json!({ "botId": writer["id"], "crewId": other["id"] }),
    ];
    for params in refusals {
        let failure = app
            .call("bots.move", params.clone())
            .await
            .expect_err("refused");
        assert!(!failure.message.is_empty(), "{params}");
    }
    // Nothing moved.
    assert!(folder_of(&writer).is_dir());
}

#[tokio::test]
async fn what_it_was_given_goes_with_it_and_the_crew_it_left_can_be_deleted() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let ops = json!({ "name": "Ops" });
    let ops = app.call("crews.create", ops).await.expect("crew");
    let (_, _, mut lead) = ready_bot(&t, &mut app, &ops, "Lead").await;
    let (writer, process, mut mcp) = ready_bot(&t, &mut app, &ops, "Writer").await;
    // Its own question, and a task from its crew, still open.
    let ask = json!({ "question": "Which tone?" });
    mcp.tool("ask_owner", ask).await.expect("asked");
    let task = json!({ "to": "writer", "body": "Write the post.", "kind": "task" });
    let sent = lead.tool("send_message", task).await.expect("task");
    let line = process.wait_lines(1).await[0].clone();
    turn(&process, &line, "s1", "On it.").await;
    t.until_state(&writer, BotState::Idle).await;

    let moved = app
        .call("bots.move", json!({ "botId": writer["id"] }))
        .await
        .expect("to the assistants");
    let again = process_in(&t, &moved, &folder_of(&moved)).await;
    let mut mcp = Mcp::new(t.addr, again.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let done = json!({ "task_id": sent["task_id"], "result": "Posted." });
    let done = mcp.tool("complete_task", done).await;
    let deleted = app
        .call("crews.delete", json!({ "crewId": ops["id"] }))
        .await;
    assert!(deleted.is_ok(), "the crew it left goes: {deleted:?}");
    assert!(done.is_ok(), "the task followed it: {done:?}");

    let bots = app.call("bots.list", json!({})).await.expect("bots");
    let bots = bots.as_array().expect("list");
    assert!(bots.iter().any(|bot| bot["id"] == writer["id"]), "{bots:?}");
    let filter = json!({ "botId": writer["id"] });
    let messages = app.call("messages.list", filter).await.expect("messages");
    let messages = messages.as_array().expect("list");
    assert!(messages.iter().any(|m| m["body"] == "Write the post."));
    let open = app
        .call("questions.list", json!({}))
        .await
        .expect("questions");
    assert_eq!(open[0]["botId"], writer["id"]);
    assert_eq!(open[0]["crewId"], moved["crewId"]);
}

fn end(kind: &str, id: &Value) -> Value {
    match kind {
        "crew" => json!({ "kind": "crew", "crewId": id }),
        _ => json!({ "kind": "bot", "botId": id }),
    }
}

#[tokio::test]
async fn its_links_go_with_it() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let (site, _) = site(&t, &mut app).await;
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("crew");
    let ana = json!({ "name": "Ana", "role": "", "instructions": "" });
    let ana = app.call("bots.create", ana).await.expect("assistant");
    t.until_state(&ana, BotState::Idle).await;
    // The chat's "always the crew" for an assistant names its hidden crew.
    let link = |from: Value, to: Value| json!({ "from": from, "to": to, "talk": true, "read": false, "edit": false });
    app.call(
        "links.set",
        link(end("crew", &site["id"]), end("crew", &ana["crewId"])),
    )
    .await
    .expect("the crew reaches the assistant");
    app.call(
        "links.set",
        link(end("bot", &ana["id"]), end("crew", &blog["id"])),
    )
    .await
    .expect("the assistant reaches the blog");

    app.call(
        "bots.move",
        json!({ "botId": ana["id"], "crewId": blog["id"] }),
    )
    .await
    .expect("into the blog");
    let links = app.call("links.list", json!(null)).await.expect("links");
    let links = links.as_array().expect("list");
    // The crew still reaches it, now as the agent; reaching its own crew
    // means nothing any more.
    assert_eq!(links.len(), 1, "{links:?}");
    assert_eq!(links[0]["from"], end("crew", &site["id"]));
    assert_eq!(links[0]["to"], end("bot", &ana["id"]));
}
