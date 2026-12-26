//! The main assistant on Codex and on Antigravity (spec 49.1): it is made
//! where the owner's new agents run, its rules and tools reach that engine,
//! and what it builds or changes names no model of another one.

mod common;

use botloft_core::protocol::{AgentKind, BotState};
use botloftd::runtime::fake::FakeProcess;
use botloftd::service::first_assistant;
use common::conversations::nth_process;
use common::maker::{blog_plan, build, pending_build};
use common::mcp::Mcp;
use common::{Client, TestDaemon, agy, codex};
use serde_json::{Value, json};

struct Main {
    t: TestDaemon,
    app: Client,
    id: Value,
    process: FakeProcess,
    mcp: Mcp,
}

/// The first main assistant, on a Botloft whose new agents run on `kind`.
async fn main_on(kind: AgentKind) -> Main {
    let t = TestDaemon::start().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let defaults = json!({ "defaultAgent": kind });
    app.call("settings.update", defaults).await.expect("engine");
    let id = first_assistant::ensure(&t.daemon)
        .expect("ensure")
        .expect("made");
    common::engines::supervise(&t);
    let process = nth_process(&t, 0).await;
    match kind {
        AgentKind::Codex => codex::handshake(&process, "th-1").await,
        _ => agy::handshake(&process, "s-1").await,
    }
    let bot = json!({ "id": id });
    t.until_state(&bot, BotState::Idle).await;
    let mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    Main {
        t,
        app,
        id: bot["id"].clone(),
        process,
        mcp,
    }
}

impl Main {
    async fn bots(&mut self) -> Vec<Value> {
        let list = self.app.call("bots.list", json!({})).await.expect("bots");
        list.as_array().expect("array").clone()
    }

    /// Its rules and the tools its engine shows it.
    async fn knows_its_powers(&mut self) {
        let rules = self.process.spec.cwd.join("AGENTS.md");
        let rules = std::fs::read_to_string(rules).expect("AGENTS.md");
        assert!(rules.contains("main assistant"), "{rules}");
        assert!(rules.contains("crews_overview") && rules.contains("post_news"));

        let listed = self.mcp.request("tools/list", json!({})).await;
        let tools = &listed.body["result"]["tools"];
        assert!(!tools.to_string().contains("\"oneOf\""));
        let build = tools.as_array().expect("tools").iter();
        let mut build = build.filter(|tool| tool["name"] == "build");
        let step = &build.next().expect("build")["inputSchema"]["properties"]["steps"]["items"];
        assert_eq!(step["type"], "object", "{step}");
    }

    /// It builds a crew, and the names of Claude's models are nowhere.
    async fn builds_on(&mut self, kind: AgentKind, engine: &str) {
        let all = self.mcp.tool("crews_overview", json!({})).await;
        let all = all.expect("overview");
        assert_eq!(all["new_agents"]["runs_on"], engine);

        let mut plan = blog_plan();
        plan["steps"][0]["lead_model"] = json!("opus");
        plan["steps"][1]["model"] = json!("sonnet");
        let call = build(&self.mcp, plan);
        let asked = pending_build(&mut self.app).await;
        let shown = asked["input"].as_str().expect("plan");
        assert!(!shown.contains("opus") && !shown.contains("sonnet"));
        assert!(!shown.contains("model\""), "{shown}");
        let yes = json!({ "approvalId": asked["approvalId"], "allow": true });
        self.app.call("approvals.answer", yes).await.expect("yes");
        call.await.expect("call").expect("built");

        let bots = self.bots().await;
        assert_eq!(bots.len(), 3);
        for bot in &bots {
            assert_eq!(bot["agent"], kind.as_str());
            assert_eq!(bot["model"], "default", "{bot}");
        }
        let all = self.mcp.tool("crews_overview", json!({})).await;
        let all = all.expect("overview");
        let writer = &all["crews"][0]["agents"][1];
        assert_eq!(writer["runs_on"], engine, "{all}");
        assert_eq!(writer["model"], "default");
    }

    async fn refuses(&mut self, change: Value, says: &str) {
        let refused = self.mcp.tool("change_bot", change).await;
        let said = refused.expect_err("refused");
        assert!(said.contains(says), "{said}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn on_codex_it_has_its_rules_and_builds_crews() {
    let mut main = main_on(AgentKind::Codex).await;
    let bot = main.bots().await[0].clone();
    assert_eq!(bot["id"], main.id);
    assert_eq!(
        (&bot["agent"], &bot["name"]),
        (&json!("codex"), &json!("Juno"))
    );
    assert_eq!(
        (&bot["model"], &bot["effort"]),
        (&json!("default"), &json!("default"))
    );
    main.knows_its_powers().await;

    // Its engine reads all of its rules, and waits as long as the owner has.
    let start = codex::sent(&main.process, "thread/start").await;
    let config = &start["params"]["config"];
    assert_eq!(config["project_doc_max_bytes"], 1024 * 1024);
    let botloft = &config["mcp_servers"]["botloft"];
    let owner_has = main.t.daemon.settings.approval_wait();
    let wait = botloftd::workspace::tool_wait(owner_has);
    assert!(wait > owner_has);
    assert_eq!(botloft["tool_timeout_sec"], wait.as_secs());

    main.builds_on(AgentKind::Codex, "Codex").await;
    let model = json!({ "model": "opus", "reason": "Harder work" });
    main.refuses(model, "Codex, whose model only the owner picks")
        .await;
}

#[tokio::test(flavor = "multi_thread")]
async fn on_antigravity_it_has_its_rules_and_builds_crews() {
    let mut main = main_on(AgentKind::Agy).await;
    let bot = main.bots().await[0].clone();
    assert_eq!(
        (&bot["agent"], &bot["model"]),
        (&json!("agy"), &json!("default"))
    );
    main.knows_its_powers().await;
    main.builds_on(AgentKind::Agy, "Antigravity").await;
    // How hard it thinks is part of its model there.
    let effort = json!({ "effort": "high", "reason": "Harder work" });
    main.refuses(effort, "Antigravity, whose effort only the owner picks")
        .await;
}

/// On Claude Code nothing changed: the tools keep their exact shapes.
#[tokio::test]
async fn on_claude_code_the_tools_keep_their_shapes() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let new = json!({ "name": "Ana", "role": "Helps", "instructions": "" });
    let bot = app.call("bots.create", new).await.expect("bot");
    let process = t.process_of(&bot).await;
    let mut mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let listed = mcp.request("tools/list", json!({})).await;
    assert!(listed.body["result"].to_string().contains("\"oneOf\""));
}

#[tokio::test(flavor = "multi_thread")]
async fn it_builds_a_crew_that_mixes_engines() {
    let mut main = main_on(AgentKind::Codex).await;
    let all = main.mcp.tool("crews_overview", json!({})).await;
    let new = all.expect("overview")["new_agents"].clone();
    let every = json!(["Claude Code", "Antigravity", "Codex"]);
    assert_eq!(
        (&new["runs_on"], &new["can_run_on"]),
        (&json!("Codex"), &every)
    );

    let mut plan = blog_plan();
    plan["steps"][0]["lead_runs_on"] = json!("Antigravity");
    plan["steps"][0]["lead_model"] = json!("opus");
    plan["steps"][1]["runs_on"] = json!("Claude Code");
    plan["steps"][1]["model"] = json!("sonnet");
    let call = build(&main.mcp, plan);
    let asked = pending_build(&mut main.app).await;
    let shown: Value = serde_json::from_str(asked["input"].as_str().expect("plan")).expect("json");
    assert_eq!(shown["steps"][0]["lead_runs_on"], "agy");
    assert!(shown["steps"][0].get("lead_model").is_none(), "{shown}");
    assert_eq!(shown["steps"][1]["runs_on"], "claude");
    let yes = json!({ "approvalId": asked["approvalId"], "allow": true });
    main.app.call("approvals.answer", yes).await.expect("yes");
    call.await.expect("call").expect("built");
    let bots = main.bots().await;
    let made: Vec<_> = bots
        .iter()
        .map(|bot| (&bot["agent"], &bot["model"]))
        .collect();
    assert_eq!(made[1], (&json!("agy"), &json!("default")));
    assert_eq!(made[2], (&json!("claude"), &json!("sonnet")));

    // One of them off: nothing impossible reaches the owner.
    let two = botloft_core::protocol::EnginesOn::default().with(AgentKind::Codex);
    main.t.daemon.supervisor.set_engines(two);
    let mut plan = blog_plan();
    plan["steps"][0]["lead_runs_on"] = json!("Antigravity");
    let refused = build(&main.mcp, plan).await.expect("call");
    assert!(refused.expect_err("off").contains("Antigravity is off"));
}
