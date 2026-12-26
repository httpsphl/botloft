//! A crew whose agents run on different engines (spec 30.6): the owner picks
//! the chief's, and the chief asks for each new agent's.

mod common;

use botloft_core::protocol::{AgentKind, BotState, EnginesOn};
use botloftd::runtime::fake::FakeProcess;
use common::conversations::nth_process;
use common::mcp::Mcp;
use common::{Client, TestDaemon, agy};
use serde_json::{Value, json};
use tokio::task::JoinHandle;

struct Led {
    t: TestDaemon,
    app: Client,
    _process: FakeProcess,
    mcp: Mcp,
}

/// A crew led on Antigravity, where new agents run on Claude Code.
async fn led_on_antigravity() -> Led {
    let t = TestDaemon::start().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let lead = json!({ "name": "Chief", "role": "Leads", "instructions": "Build the site",
        "agent": "agy" });
    let crew = json!({ "name": "Site", "lead": lead });
    app.call("crews.create", crew).await.expect("crew");
    common::engines::supervise(&t);
    let process = nth_process(&t, 0).await;
    agy::handshake(&process, "s-1").await;
    let mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let mut led = Led {
        t,
        app,
        _process: process,
        mcp,
    };
    let chief = led.bots().await.remove(0);
    assert_eq!(chief["agent"], "agy");
    led.t.until_state(&chief, BotState::Idle).await;
    led
}

fn designer(runs_on: &str) -> Value {
    json!({
        "name": "Designer",
        "role": "Draws each page",
        "instructions": "Design the pages.",
        "model": "sonnet",
        "effort": "high",
        "runs_on": runs_on,
        "reason": "The site needs a look.",
    })
}

impl Led {
    async fn bots(&mut self) -> Vec<Value> {
        let list = self.app.call("bots.list", json!({})).await.expect("bots");
        list.as_array().expect("array").clone()
    }

    fn suggest(&self, suggestion: Value) -> JoinHandle<Result<Value, String>> {
        let mut mcp = Mcp::new(self.mcp.addr, self.mcp.token.clone());
        tokio::spawn(async move { mcp.tool("suggest_bot", suggestion).await })
    }

    /// The suggestion on the owner's card: its id and what it holds.
    async fn asked(&mut self) -> (Value, Value) {
        loop {
            let changed = self.app.notification("chat.item").await;
            let body = &changed["item"]["body"];
            if body["kind"] == "approval" && body["status"] == "pending" {
                let input = body["input"].as_str().expect("input");
                let input = serde_json::from_str(input).expect("json");
                return (body["approvalId"].clone(), input);
            }
        }
    }

    /// The argument that says where a new agent runs, as the chief sees it.
    async fn choice(&mut self) -> Value {
        let listed = self.mcp.request("tools/list", json!({})).await;
        let tools = listed.body["result"]["tools"].as_array().expect("tools");
        let suggest = tools.iter().find(|tool| tool["name"] == "suggest_bot");
        suggest.expect("suggest_bot")["inputSchema"]["properties"]["runs_on"]["enum"].clone()
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_chief_on_antigravity_builds_a_team_on_other_engines() {
    let mut led = led_on_antigravity().await;
    let every = json!(["Claude Code", "Antigravity", "Codex"]);
    assert_eq!(led.choice().await, every);

    let call = led.suggest(designer("Claude Code"));
    let (id, shown) = led.asked().await;
    assert_eq!(shown["runs_on"], "claude");
    assert_eq!(
        (&shown["model"], &shown["effort"]),
        (&json!("sonnet"), &json!("high"))
    );
    let yes = json!({ "approvalId": id, "allow": true });
    led.app.call("approvals.answer", yes).await.expect("yes");
    let made = call.await.expect("call").expect("created");
    assert_eq!(
        (&made["runs_on"], &made["model"]),
        (&json!("Claude Code"), &json!("sonnet"))
    );

    // The owner moves the next one to Codex: Claude's model stays behind.
    let mut writer = designer("claude");
    writer["name"] = json!("Writer");
    let call = led.suggest(writer);
    let (id, mut changed) = led.asked().await;
    changed["runs_on"] = json!("codex");
    let answer = json!({ "approvalId": id, "allow": true, "input": changed.to_string() });
    led.app
        .call("approvals.answer", answer)
        .await
        .expect("answer");
    let made = call.await.expect("call").expect("created");
    assert_eq!(
        (&made["runs_on"], &made["model"]),
        (&json!("Codex"), &json!("default"))
    );
    assert_eq!(made["effort"], "high");

    let engines: Vec<_> = led
        .bots()
        .await
        .iter()
        .map(|bot| bot["agent"].clone())
        .collect();
    assert_eq!(engines, ["agy", "claude", "codex"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_new_agent_goes_only_where_the_owner_has_an_engine_on() {
    let mut led = led_on_antigravity().await;
    let supervisor = &led.t.daemon.supervisor;
    let two = EnginesOn::default().with(AgentKind::Agy);
    supervisor.set_engines(two);
    assert_eq!(led.choice().await, json!(["Claude Code", "Antigravity"]));
    let refused = led.suggest(designer("Codex")).await.expect("call");
    let said = refused.expect_err("off");
    assert!(
        said.contains("Codex is off") && said.contains("Claude Code, Antigravity"),
        "{said}"
    );
    let refused = led.suggest(designer("Gemini")).await.expect("call");
    assert!(refused.expect_err("unknown").contains("must be one of"));

    // With one on there is nothing to choose, on the card either.
    led.t
        .daemon
        .supervisor
        .set_engines(EnginesOn::NONE.with(AgentKind::Agy));
    assert_eq!(led.choice().await, Value::Null);
    let mut plain = designer("");
    plain.as_object_mut().expect("object").remove("runs_on");
    let call = led.suggest(plain);
    let (id, shown) = led.asked().await;
    assert!(
        shown.get("runs_on").is_none() && shown.get("model").is_none(),
        "{shown}"
    );
    let yes = json!({ "approvalId": id, "allow": true });
    led.app.call("approvals.answer", yes).await.expect("yes");
    let made = call.await.expect("call").expect("created");
    assert_eq!(made["runs_on"], "Antigravity");
}

#[tokio::test(flavor = "multi_thread")]
async fn the_owner_picks_where_a_chief_or_a_catalog_role_runs() {
    let t = TestDaemon::start().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let lead = json!({ "name": "Chief", "role": "", "instructions": "", "agent": "codex" });
    let crew = json!({ "name": "Site", "lead": lead });
    let crew = app.call("crews.create", crew).await.expect("crew");
    let role = json!({ "crewId": crew["id"], "templateId": "writer", "name": "Writer",
        "role": "Writes", "agent": "agy" });
    let writer = app.call("catalog.add", role.clone()).await.expect("writer");
    assert_eq!(writer["agent"], "agy");
    let list = app.call("bots.list", json!({})).await.expect("bots");
    assert_eq!(list[0]["agent"], "codex");

    t.daemon.supervisor.set_engines(EnginesOn::default());
    app.call("catalog.add", role)
        .await
        .expect_err("Antigravity is off");
}
