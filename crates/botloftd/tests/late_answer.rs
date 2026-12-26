//! A tool that waits for the owner longer than Antigravity waits for a tool
//! (spec 30.3): the agent hears in time that the owner has not answered, the
//! request stays open, and what comes of it reaches the agent in a message.

mod common;

use std::sync::Arc;
use std::time::Duration;

use axum::body::{Bytes, to_bytes};
use axum::extract::State;
use axum::http::{HeaderMap, header};
use botloft_core::ids::{ApprovalId, BotId};
use botloft_core::protocol::{
    AgentKind, ApprovalStatus, ApprovalsAnswerParams, BotState, BotsCreateParams,
    CrewsCreateParams, EnginesOn,
};
use botloft_store::MessageFilter;
use botloftd::runtime::fake::FakeProcess;
use botloftd::service::{bots, crews};
use botloftd::state::Daemon;
use botloftd::{approvals, supervisor, tools};
use common::{agy, new_daemon_waiting, test_settings};
use serde_json::{Value, json};

struct One {
    daemon: Arc<Daemon>,
    bot: BotId,
    process: FakeProcess,
    _dir: tempfile::TempDir,
}

async fn one() -> One {
    let parts = new_daemon_waiting(test_settings(), Duration::from_secs(60 * 60));
    let (daemon, runtime) = (parts.daemon, parts.runtime);
    let agents = &daemon.supervisor;
    agents.set_engines(EnginesOn::default().with(AgentKind::Agy));
    agents.set_program(AgentKind::Agy, r"C:\Agy\agy.exe".to_owned());
    let crew = CrewsCreateParams {
        auto_mode: None,
        name: "Ops".into(),
        work_folder: None,
        lead: None,
    };
    let crew = crews::create(&daemon, crew).expect("crew");
    let bot = BotsCreateParams {
        crew_id: Some(crew.id),
        name: "Scout".into(),
        role: String::new(),
        instructions: String::new(),
        color: None,
        shape: None,
        model: None,
        agent: Some(AgentKind::Agy),
        lead: None,
    };
    let bot = bots::create(&daemon, bot).expect("bot").id;
    tokio::spawn(supervisor::run(Arc::clone(&daemon)));
    let process = runtime.process(1).await;
    agy::handshake(&process, "s-1").await;
    let one = One {
        daemon,
        bot,
        process,
        _dir: parts.dir,
    };
    one.until(BotState::Idle).await;
    one
}

impl One {
    async fn until(&self, state: BotState) {
        for _ in 0..600 {
            let now = self.daemon.supervisor.status(&self.bot);
            if now.map(|(state, _)| state) == Some(state) {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("never reached {state:?}");
    }

    /// The agent asks for a routine; what the tool answers its engine.
    async fn schedule(&self) -> Value {
        let token = self.process.env("BOTLOFT_BOT_TOKEN").expect("token");
        let mut headers = HeaderMap::new();
        let bearer = format!("Bearer {token}").parse().expect("header");
        headers.insert(header::AUTHORIZATION, bearer);
        let call = json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {
            "name": "schedule_routine",
            "arguments": {
                "name": "Monday report",
                "prompt": "Write the report.",
                "schedule": { "kind": "weekly", "days": [1], "time": "09:00" },
                "timezone": "America/Sao_Paulo",
            },
        } });
        let daemon = State(Arc::clone(&self.daemon));
        let reply = tools::handle(daemon, headers, Bytes::from(call.to_string())).await;
        let body = to_bytes(reply.into_body(), usize::MAX).await.expect("body");
        let body: Value = serde_json::from_slice(&body).expect("json");
        let text = body["result"]["content"][0]["text"].as_str();
        serde_json::from_str(text.expect("text")).expect("a result")
    }

    fn waiting(&self) -> Vec<ApprovalId> {
        let store = self.daemon.store();
        store.pending_approvals(&self.bot).expect("approvals")
    }

    fn answer(&self, id: &ApprovalId, allow: bool) {
        let params = ApprovalsAnswerParams {
            approval_id: id.clone(),
            allow,
            note: None,
            input: None,
            always: None,
            once: None,
        };
        approvals::answer(&self.daemon, params).expect("answered");
    }

    fn status(&self, id: &ApprovalId) -> ApprovalStatus {
        let record = self.daemon.store().approval(id).expect("read");
        record.expect("approval").approval.status
    }

    /// What Botloft told the agent about the tool, once it did.
    async fn told(&self) -> Option<String> {
        tokio::time::sleep(Duration::from_secs(5)).await;
        let store = self.daemon.store();
        let sent = store.messages(MessageFilter {
            bot: Some(&self.bot),
            limit: 20,
            ..MessageFilter::default()
        });
        let page = sent.expect("messages");
        page.into_iter()
            .map(|message| message.body)
            .find(|body| body.contains("What came of"))
    }
}

#[tokio::test(start_paused = true)]
async fn the_owner_may_take_longer_than_the_engine_waits() {
    let one = one().await;
    let asked = tokio::time::Instant::now();
    let told = one.schedule().await;
    let waited = asked.elapsed();
    assert_eq!(told["waiting"], true, "{told}");
    assert!(waited > Duration::from_secs(100) && waited < Duration::from_secs(175));
    assert_eq!(one.told().await, None);

    tokio::time::sleep(Duration::from_secs(600)).await;
    let waiting = one.waiting();
    assert_eq!(waiting.len(), 1, "the request stays open");
    one.answer(&waiting[0], true);
    let body = one.told().await.expect("told");
    assert!(body.contains("`schedule_routine`"), "{body}");
    assert!(body.contains("- created: true"), "{body}");
    assert!(one.waiting().is_empty());
}

#[tokio::test(start_paused = true)]
async fn an_answer_in_time_is_the_tools_own() {
    let one = one().await;
    let (told, ()) = tokio::join!(one.schedule(), async {
        tokio::time::sleep(Duration::from_secs(60)).await;
        one.answer(&one.waiting()[0], false);
    });
    assert_eq!(told["created"], false, "{told}");
    assert_eq!(one.told().await, None);
}

#[tokio::test(start_paused = true)]
async fn a_call_the_engine_drops_takes_its_request_with_it() {
    let one = one().await;
    let left = tokio::time::timeout(Duration::from_secs(30), one.schedule()).await;
    assert!(left.is_err(), "{left:?}");
    tokio::time::sleep(Duration::from_secs(1)).await;
    assert!(
        one.waiting().is_empty(),
        "nobody is there to hear the answer"
    );
}

#[tokio::test(start_paused = true)]
async fn a_request_ends_with_the_process_that_made_it() {
    let one = one().await;
    one.schedule().await;
    let waiting = one.waiting().remove(0);
    one.daemon.supervisor.restart(&one.bot, false);
    tokio::time::sleep(Duration::from_secs(30)).await;
    assert_eq!(one.status(&waiting), ApprovalStatus::Expired);
    assert_eq!(one.told().await, None);
}
