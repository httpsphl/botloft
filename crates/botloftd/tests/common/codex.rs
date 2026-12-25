//! A bot on Codex (spec 30.3.2) whose process is a fake one: what it is sent,
//! what it answers and what the owner sees.

use std::sync::Arc;
use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, ApprovalItem, ApprovalStatus, ApprovalsAnswerParams, BotState, BotsCreateParams,
    ChatBody, CrewsCreateParams,
};
use botloftd::agent;
use botloftd::runtime::fake::{FakeProcess, FakeRuntime};
use botloftd::service::{bots, crews};
use botloftd::state::Daemon;
use botloftd::supervisor;
use serde_json::{Value, json};

use super::{new_daemon, test_settings};

pub struct Codex {
    pub daemon: Arc<Daemon>,
    pub runtime: FakeRuntime,
    pub bot: BotId,
    _dir: tempfile::TempDir,
}

pub async fn codex_bot() -> Codex {
    let mut settings = test_settings();
    settings.experimental_agents = vec!["codex".to_owned()];
    settings.codex_path = r"C:\Codex\codex.exe".to_owned();
    let parts = new_daemon(settings);
    let crew = crews::create(
        &parts.daemon,
        CrewsCreateParams {
            auto_mode: None,
            name: "Ops".into(),
            work_folder: None,
            lead: None,
        },
    )
    .expect("crew");
    let bot = bots::create(
        &parts.daemon,
        BotsCreateParams {
            crew_id: Some(crew.id),
            name: "Scout".into(),
            role: String::new(),
            instructions: "Keep notes.".into(),
            color: None,
            shape: None,
            model: None,
            agent: Some(AgentKind::Codex),
            lead: None,
        },
    )
    .expect("codex bot");
    assert_eq!(bot.agent, AgentKind::Codex);
    tokio::spawn(supervisor::run(Arc::clone(&parts.daemon)));
    Codex {
        daemon: parts.daemon,
        runtime: parts.runtime,
        bot: bot.id,
        _dir: parts.dir,
    }
}

impl Codex {
    pub async fn until(&self, state: BotState) {
        for _ in 0..600 {
            if self.daemon.supervisor.status(&self.bot).map(|(s, _)| s) == Some(state) {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("bot never reached {state:?}");
    }

    pub fn items(&self) -> Vec<ChatBody> {
        let mut items = self
            .daemon
            .store()
            .chat_history(&self.bot, None, 50)
            .expect("history");
        items.reverse();
        items.into_iter().map(|item| item.body).collect()
    }

    /// The owner's message, as the courier writes it.
    pub fn message(&self, uuid: &str, text: &str) {
        let line = agent::of(AgentKind::Codex).expect("agent").encode_turn(
            uuid,
            &agent::Turn {
                text: text.into(),
                images: Vec::new(),
            },
        );
        self.daemon
            .supervisor
            .write_message(&self.bot, uuid, line)
            .expect("running");
    }
}

/// The methods the process was sent, in order.
pub fn methods(process: &FakeProcess) -> Vec<String> {
    process
        .input_lines()
        .iter()
        .map(|line| line["method"].as_str().unwrap_or("(answer)").to_owned())
        .collect()
}

/// Waits for the process to have been sent `method`, and returns that line.
pub async fn sent(process: &FakeProcess, method: &str) -> Value {
    for _ in 0..600 {
        if let Some(line) = process
            .input_lines()
            .into_iter()
            .find(|line| line["method"] == method)
        {
            return line;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("never sent {method}: {:?}", methods(process));
}

/// What comes before the thread: `initialize` and the skills there are.
pub async fn hello(process: &FakeProcess) {
    let init = sent(process, "initialize").await;
    process
        .emit(json!({ "id": init["id"], "result": { "userAgent": "codex" } }))
        .await;
    let skills = sent(process, "skills/list").await;
    process
        .emit(json!({ "id": skills["id"], "result": { "data": [] } }))
        .await;
}

/// The handshake, up to the thread.
pub async fn handshake(process: &FakeProcess, thread: &str) {
    hello(process).await;
    let start = sent(process, "thread/start").await;
    process
        .emit(json!({ "id": start["id"], "result": { "thread": { "id": thread }, "model": "gpt-5.5" } }))
        .await;
}

pub fn notify(method: &str, params: Value) -> Value {
    json!({ "method": method, "params": params })
}

/// The approval card waiting in the chat, once it is there.
pub async fn card(codex: &Codex) -> ApprovalItem {
    for _ in 0..600 {
        let found = codex.items().into_iter().find_map(|body| match body {
            ChatBody::Approval(item) if item.status == ApprovalStatus::Pending => Some(item),
            _ => None,
        });
        if let Some(item) = found {
            return item;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("no approval card");
}

pub fn answer_of(process: &FakeProcess, id: u64) -> Option<Value> {
    process
        .input_lines()
        .into_iter()
        .find(|line| line["id"] == id)
}

pub async fn answer_for(process: &FakeProcess, id: u64) -> Value {
    for _ in 0..600 {
        if let Some(line) = answer_of(process, id) {
            return line;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("no answer to {id}");
}

pub fn owner(codex: &Codex, approval: &ApprovalItem, allow: bool) {
    owner_says(codex, approval, allow, None);
}

/// The owner's answer, with what they wrote next to it.
pub fn owner_says(codex: &Codex, approval: &ApprovalItem, allow: bool, note: Option<&str>) {
    botloftd::approvals::answer(
        &codex.daemon,
        ApprovalsAnswerParams {
            approval_id: approval.approval_id.clone(),
            allow,
            note: note.map(str::to_owned),
            input: None,
            always: None,
            once: None,
        },
    )
    .expect("answered");
}
