//! What only the main assistant may do (spec 49.8): reach every crew and
//! assistant with no link, see how all of them are, and build crews.

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use botloft_core::protocol::BotState;
use common::bots::ready_bot;
use common::maker::{blog_plan, build, pending_build};
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

struct Home {
    t: TestDaemon,
    app: Client,
    /// The main assistant and another one.
    main: Value,
    main_mcp: Mcp,
    ana_mcp: Mcp,
    /// Blog's writer.
    writer_mcp: Mcp,
}

fn rules_of(bot: &Value) -> PathBuf {
    Path::new(bot["workspace"].as_str().expect("workspace")).join(".claude/rules/main-assistant.md")
}

async fn assistant(t: &TestDaemon, app: &mut Client, name: &str) -> (Value, Mcp) {
    let new = json!({ "name": name, "role": "Helps me", "instructions": "" });
    let bot = app.call("bots.create", new).await.expect("assistant");
    let process = t.process_of(&bot).await;
    t.until_state(&bot, BotState::Idle).await;
    let mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    (bot, mcp)
}

/// How many times `bot` was started.
fn starts(t: &TestDaemon, bot: &Value) -> usize {
    let id = bot["id"].as_str().expect("id");
    let started = t.runtime.processes().into_iter();
    started
        .filter(|process| process.env("BOTLOFT_BOT_ID").as_deref() == Some(id))
        .count()
}

/// Makes `bot` the main assistant (or, with `null`, nobody) and waits for
/// the one that changed to start again with its rules.
async fn set_main(t: &TestDaemon, app: &mut Client, bot: &Value, main: Value) -> Mcp {
    let before = starts(t, bot);
    app.call("assistants.setMain", json!({ "botId": main }))
        .await
        .expect("set main");
    for _ in 0..500 {
        if starts(t, bot) > before {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(starts(t, bot) > before, "it starts again with its rules");
    let process = t.process_of(bot).await;
    t.until_state(bot, BotState::Idle).await;
    Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"))
}

async fn home() -> Home {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("blog");
    let (_, _, writer_mcp) = ready_bot(&t, &mut app, &blog, "Writer").await;
    std::fs::write(t.paths.shared_dir("blog").join("post.md"), "# The post").expect("post");
    let (main, _) = assistant(&t, &mut app, "Juno").await;
    let (_, ana_mcp) = assistant(&t, &mut app, "Ana").await;
    let main_mcp = set_main(&t, &mut app, &main, main["id"].clone()).await;
    Home {
        t,
        app,
        main,
        main_mcp,
        ana_mcp,
        writer_mcp,
    }
}

/// Blog's post, by its full path, as `crew_files` lists it.
fn post_path(t: &TestDaemon) -> String {
    t.paths
        .shared_dir("blog")
        .join("post.md")
        .display()
        .to_string()
}

fn crew_named<'a>(crews: &'a Value, name: &str) -> &'a Value {
    let list = crews.as_array().expect("crews");
    list.iter()
        .find(|crew| crew["crew"] == name)
        .unwrap_or_else(|| panic!("no {name} in {crews}"))
}

#[tokio::test]
async fn it_reaches_every_crew_and_assistant_with_no_link() {
    let mut h = home().await;
    let roster = h
        .main_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    let blog = crew_named(&roster["other_crews"], "Blog");
    assert_eq!(blog["talk"], json!(["writer"]));
    assert_eq!(
        crew_named(&roster["other_crews"], "Ana")["talk"],
        json!(["ana"])
    );

    h.main_mcp
        .tool(
            "send_message",
            json!({ "to": "writer", "crew": "Blog", "body": "A post, please" }),
        )
        .await
        .expect("to the writer");
    // The writer answers it, as it would anyone who wrote to it.
    h.writer_mcp
        .tool(
            "send_message",
            json!({ "to": "juno", "crew": "Juno", "body": "On it" }),
        )
        .await
        .expect("the answer");

    let files = h
        .main_mcp
        .tool("crew_files", json!({ "crew": "Blog" }))
        .await
        .expect("files");
    assert!(files.to_string().contains("post.md"), "{files}");
    let post = h
        .main_mcp
        .tool(
            "read_crew_file",
            json!({ "crew": "Blog", "path": post_path(&h.t) }),
        )
        .await
        .expect("read");
    assert!(post.to_string().contains("# The post"), "{post}");
    h.main_mcp
        .tool(
            "write_crew_file",
            json!({ "crew": "Blog", "path": post_path(&h.t), "content": "# A better post" }),
        )
        .await
        .expect("write");
    let written = std::fs::read_to_string(h.t.paths.shared_dir("blog").join("post.md"));
    assert_eq!(written.expect("post"), "# A better post");
}

#[tokio::test]
async fn that_it_reaches_everyone_opens_no_way_to_it() {
    let mut h = home().await;
    // Nobody it never wrote to writes to it, and another assistant has no
    // more reach than before.
    let refused = h
        .writer_mcp
        .tool(
            "send_message",
            json!({ "to": "juno", "crew": "Juno", "body": "Do this" }),
        )
        .await;
    assert!(refused.is_err(), "{refused:?}");
    let refused = h
        .ana_mcp
        .tool(
            "read_crew_file",
            json!({ "crew": "Blog", "path": post_path(&h.t) }),
        )
        .await;
    assert!(refused.is_err(), "{refused:?}");
    let roster = h
        .ana_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    assert_eq!(roster["other_crews"], json!([]), "{roster}");
}

#[tokio::test]
async fn it_sees_how_every_crew_and_assistant_is() {
    let mut h = home().await;
    h.writer_mcp
        .tool("ask_owner", json!({ "question": "Which topic?" }))
        .await
        .expect("asked");

    let all = h
        .main_mcp
        .tool("crews_overview", json!({}))
        .await
        .expect("overview");
    let blog = crew_named(&all["crews"], "Blog");
    assert_eq!(blog["agents"][0]["handle"], "writer");
    assert_eq!(blog["agents"][0]["waiting_for_owner"]["questions"], 1);
    // The other assistants too, but not itself.
    assert_eq!(crew_named(&all["crews"], "Ana")["assistant"], true);
    assert_eq!(all["crews"].as_array().expect("crews").len(), 2);

    let refused = h.ana_mcp.tool("crews_overview", json!({})).await;
    assert!(
        refused
            .expect_err("not the main one")
            .contains("only the Maker")
    );
}

#[tokio::test]
async fn it_builds_crews_with_the_owners_yes_and_the_owner_undoes_them() {
    let mut h = home().await;
    let refused = h.ana_mcp.tool("build", blog_plan()).await;
    assert!(
        refused
            .expect_err("not the main one")
            .contains("only the Maker")
    );

    let mut plan = blog_plan();
    plan["steps"][0]["name"] = json!("Shop");
    let call = build(&h.main_mcp, plan);
    let asked = pending_build(&mut h.app).await;
    h.app
        .call(
            "approvals.answer",
            json!({ "approvalId": asked["approvalId"], "allow": true }),
        )
        .await
        .expect("answer");
    let built = call.await.expect("task").expect("built");
    assert_eq!(built["built"], true);

    // Listed for the owner to undo, as the Maker's are.
    let builds = h.app.call("builds.list", json!({})).await.expect("builds");
    assert_eq!(builds[0]["approvalId"], asked["approvalId"]);
    h.app
        .call("builds.undo", json!({ "buildId": builds[0]["id"] }))
        .await
        .expect("undo");
}

#[tokio::test]
async fn it_builds_at_once_when_the_owner_lets_it() {
    let mut h = home().await;
    h.app
        .call(
            "settings.update",
            json!({ "makerBuildsWithoutAsking": true }),
        )
        .await
        .expect("settings");
    let mut plan = blog_plan();
    plan["steps"][0]["name"] = json!("Shop");
    let built = h.main_mcp.tool("build", plan).await.expect("built");
    assert_eq!(built["built"], true);
    assert!(built["note"].as_str().expect("note").contains("undo"));
}

#[tokio::test]
async fn its_rules_say_so_only_while_it_is_the_main_one() {
    let mut h = home().await;
    let rules = std::fs::read_to_string(rules_of(&h.main)).expect("rules");
    assert!(rules.contains("crews_overview"), "{rules}");

    let mut mcp = set_main(&h.t, &mut h.app, &h.main, Value::Null).await;
    assert!(!rules_of(&h.main).exists());
    let refused = mcp.tool("crews_overview", json!({})).await;
    assert!(refused.is_err(), "{refused:?}");
}
