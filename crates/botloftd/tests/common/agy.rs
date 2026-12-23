//! What the tests of a bot on Antigravity share (spec 30.3): the bot on a
//! FakeRuntime, and `agy acp`'s side of the conversation.

use std::sync::Arc;
use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, ApprovalItem, ApprovalStatus, BotState, BotsCreateParams, ChatBody,
    CrewsCreateParams, NoticeItem, TurnItem,
};
use botloftd::agent;
use botloftd::runtime::fake::{FakeProcess, FakeRuntime};
use botloftd::service::{bots, crews};
use botloftd::state::Daemon;
use botloftd::supervisor;
use serde_json::{Value, json};

use super::{new_daemon, test_settings};

pub const MODEL: &str = "gemini-4-hydrogen-low";

pub struct Agy {
    pub daemon: Arc<Daemon>,
    pub runtime: FakeRuntime,
    pub bot: BotId,
    pub paths: botloftd::paths::Paths,
    _dir: tempfile::TempDir,
}

pub async fn agy_bot() -> Agy {
    let mut settings = test_settings();
    settings.experimental_agents = vec!["agy".to_owned()];
    settings.agy_path = r"C:\Agy\agy.exe".to_owned();
    let parts = new_daemon(settings);
    let crew = crews::create(&parts.daemon, crew("Ops")).expect("crew");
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
            agent: Some(AgentKind::Agy),
            lead: None,
        },
    )
    .expect("agy bot");
    assert_eq!(bot.agent, AgentKind::Agy);
    tokio::spawn(supervisor::run(Arc::clone(&parts.daemon)));
    Agy {
        daemon: parts.daemon,
        runtime: parts.runtime,
        bot: bot.id,
        paths: parts.paths,
        _dir: parts.dir,
    }
}

pub fn crew(name: &str) -> CrewsCreateParams {
    CrewsCreateParams {
        auto_mode: None,
        name: name.into(),
        work_folder: None,
        lead: None,
    }
}

impl Agy {
    /// A bot whose session is open and that waits for a message.
    pub async fn ready() -> (Self, FakeProcess) {
        let agy = agy_bot().await;
        let process = agy.runtime.process(1).await;
        handshake(&process, "s-1").await;
        agy.until(BotState::Idle).await;
        (agy, process)
    }

    /// One that got the owner's message and works on it.
    pub async fn busy(text: &str) -> (Self, FakeProcess, Value) {
        let (agy, process) = Self::ready().await;
        agy.message("u-1", text);
        let prompt = sent(&process, "session/prompt", 1).await;
        agy.until(BotState::Busy).await;
        (agy, process, prompt)
    }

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

    /// Waits for an item of the chat that `pick` takes.
    pub async fn item<T>(&self, pick: impl Fn(ChatBody) -> Option<T>) -> T {
        for _ in 0..600 {
            if let Some(found) = self.items().into_iter().find_map(&pick) {
                return found;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("never in the chat: {:?}", self.items());
    }

    pub fn replies(&self) -> Vec<String> {
        let items = self.items().into_iter();
        items
            .filter_map(|body| match body {
                ChatBody::Reply(reply) => Some(reply.text),
                _ => None,
            })
            .collect()
    }

    pub async fn turn(&self) -> TurnItem {
        self.item(|body| match body {
            ChatBody::Turn(turn) => Some(turn),
            _ => None,
        })
        .await
    }

    pub async fn notice(&self) -> NoticeItem {
        self.item(|body| match body {
            ChatBody::Notice(notice) => Some(notice),
            _ => None,
        })
        .await
    }

    /// The approval that waits for the owner.
    pub async fn card(&self) -> ApprovalItem {
        self.item(|body| match body {
            ChatBody::Approval(item) if item.status == ApprovalStatus::Pending => Some(item),
            _ => None,
        })
        .await
    }

    /// The owner's message, as the courier writes it.
    pub fn message(&self, uuid: &str, text: &str) {
        let turn = agent::Turn {
            text: text.into(),
            images: Vec::new(),
        };
        let line = agent::of(AgentKind::Agy)
            .expect("agent")
            .encode_turn(uuid, &turn);
        self.daemon
            .supervisor
            .write_message(&self.bot, uuid, line)
            .expect("running");
    }
}

/// The `n`-th line with `method` that the process was sent, once it is there.
pub async fn sent(process: &FakeProcess, method: &str, n: usize) -> Value {
    for _ in 0..600 {
        let lines = process.input_lines();
        if let Some(line) = lines
            .into_iter()
            .filter(|line| line["method"] == method)
            .nth(n - 1)
        {
            return line;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("never sent {method}: {:?}", process.input_lines());
}

/// Whether the process was sent `method`.
pub fn was_sent(process: &FakeProcess, method: &str) -> bool {
    let lines = process.input_lines();
    lines.iter().any(|line| line["method"] == method)
}

/// Botloft's answer to the request `id`.
pub async fn answer_to(process: &FakeProcess, id: &str) -> Value {
    for _ in 0..600 {
        let lines = process.input_lines();
        if let Some(line) = lines.into_iter().find(|line| line["id"] == id) {
            return line;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("no answer to {id}");
}

pub async fn answer(process: &FakeProcess, request: &Value, result: Value) {
    process
        .emit(json!({ "jsonrpc": "2.0", "id": request["id"], "result": result }))
        .await;
}

pub async fn refuse(process: &FakeProcess, request: &Value, code: i64, message: &str) {
    let error = json!({ "code": code, "message": message });
    process
        .emit(json!({ "jsonrpc": "2.0", "id": request["id"], "error": error }))
        .await;
}

pub async fn initialize(process: &FakeProcess, version: &str) {
    let init = sent(process, "initialize", 1).await;
    let info = json!({ "name": "Antigravity ACP Server", "version": version });
    answer(
        process,
        &init,
        json!({ "protocolVersion": 1, "agentInfo": info }),
    )
    .await;
}

/// What `agy` 1.6.3 answers when a session opens.
pub fn session(id: &str) -> Value {
    json!({
        "sessionId": id,
        "models": { "currentModelId": MODEL, "availableModels": [
            { "modelId": MODEL, "name": "Gemini 4 Hydrogen (Low)" },
            { "modelId": "gemini-4-neon-high", "name": "Gemini 4 Neon (High)" },
        ] },
        "modes": { "currentModeId": "default", "availableModes": [
            { "id": "default" }, { "id": "accept-edits" }, { "id": "auto" }, { "id": "plan" },
        ] },
    })
}

/// `initialize`, then the session.
pub async fn handshake(process: &FakeProcess, id: &str) {
    initialize(process, "1.6.3").await;
    let new = sent(process, "session/new", 1).await;
    answer(process, &new, session(id)).await;
}

/// A `session/update` of `kind`.
pub async fn update(process: &FakeProcess, kind: &str, extra: Value) {
    let mut update = extra;
    update["sessionUpdate"] = json!(kind);
    process
        .emit(json!({ "jsonrpc": "2.0", "method": "session/update",
            "params": { "sessionId": "s-1", "update": update } }))
        .await;
}

pub async fn says(process: &FakeProcess, text: &str) {
    let content = json!({ "type": "text", "text": text });
    update(
        process,
        "agent_message_chunk",
        json!({ "content": content }),
    )
    .await;
}

pub async fn calls(process: &FakeProcess, id: &str, name: &str, args: Value) {
    let call = json!({ "toolCallId": id, "name": name, "args": args, "status": "in_progress" });
    update(process, "tool_call", call).await;
}

pub async fn called(process: &FakeProcess, id: &str, status: &str, output: &str) {
    let call = json!({ "toolCallId": id, "status": status, "rawOutput": output });
    update(process, "tool_call_update", call).await;
}

/// `agy` asks whether the call `id` may go on.
pub async fn asks(process: &FakeProcess, request: &str, id: &str, name: &str, args: Value) {
    let call = json!({ "toolCallId": id, "name": name, "args": args });
    process
        .emit(
            json!({ "jsonrpc": "2.0", "id": request, "method": "session/request_permission",
            "params": { "sessionId": "s-1", "toolCall": call, "options": [
                { "optionId": "allow", "name": "Allow", "kind": "allow_once" },
                { "optionId": "deny", "name": "Deny", "kind": "reject_once" },
            ] } }),
        )
        .await;
}
