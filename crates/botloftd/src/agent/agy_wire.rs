//! The conversation with `agy acp` (spec 30.3): the Agent Client Protocol,
//! one JSON-RPC 2.0 message per line on stdin and stdout. The daemon writes
//! Botloft's own neutral line to the process; [`AgyControl`] turns it into a
//! `session/prompt` once the session is set up and no turn runs, and the
//! decoder (`agy_decoder.rs`) reads the answers through the same [`Shared`]
//! state.

use std::collections::{HashMap, VecDeque};
use std::io;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use botloft_core::protocol::TokenUsage;
use bytes::Bytes;
use serde_json::{Value, json};
use tokio::time::Instant;

use super::AttachInput;
use super::agy_acp::{blocks, hello, lists, mode_id, session_params, too_old};
use crate::runtime::ProcessControl;

/// The error code of a request that needs the owner to sign in.
pub(super) const SIGNED_OUT: i64 = -32000;

/// What a request that was sent is waiting for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Pending {
    Initialize,
    Resume,
    New,
    Model,
    Mode,
    Prompt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    /// The session, its model or its mode is still on its way.
    Starting,
    Ready,
    /// There is no session: nothing will run.
    Failed,
}

/// What a turn is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    /// A message to the bot.
    Message,
    /// The conversation is compacted: `/compact`, sent as a message.
    Compact,
}

struct Running {
    kind: Kind,
    since: Instant,
    /// Something came back for it.
    seen: bool,
    /// What the bot is told when `agy` ends the turn at a no: which tool was
    /// refused and why.
    refused: Option<String>,
    /// How many times it was told in this turn, and what those parts used.
    told: u8,
    before: Option<TokenUsage>,
    /// The owner stopped it.
    stopped: bool,
}

struct State {
    next_id: u64,
    phase: Phase,
    session: Option<String>,
    /// The model the session runs on.
    model: Option<String>,
    pending: HashMap<u64, Pending>,
    /// What waits for the session or for the running turn.
    queue: VecDeque<(Kind, Vec<Value>)>,
    running: Option<Running>,
    /// The owner stopped the turn before it could be sent.
    cancel_next: bool,
}

pub(super) struct Shared {
    real: Box<dyn ProcessControl>,
    input: AttachInput,
    state: Mutex<State>,
}

impl Shared {
    pub(super) fn begin(real: Box<dyn ProcessControl>, input: AttachInput) -> Arc<Self> {
        let shared = Arc::new(Self {
            real,
            input,
            state: Mutex::new(State {
                next_id: 1,
                phase: Phase::Starting,
                session: None,
                model: None,
                pending: HashMap::new(),
                queue: VecDeque::new(),
                running: None,
                cancel_next: false,
            }),
        });
        shared.request(
            &mut shared.lock(),
            "initialize",
            hello(),
            Pending::Initialize,
        );
        shared
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn send(&self, mut message: Value) {
        message["jsonrpc"] = json!("2.0");
        let mut line = message.to_string().into_bytes();
        line.push(b'\n');
        // A process that is gone has its exit event on the way.
        let _ = self.real.write(Bytes::from(line));
    }

    fn request(&self, state: &mut State, method: &str, params: Value, kind: Pending) {
        let id = state.next_id;
        state.next_id += 1;
        state.pending.insert(id, kind);
        self.send(json!({ "id": id, "method": method, "params": params }));
    }

    fn open(&self, state: &mut State, resume: Option<&str>) {
        let mut params = session_params(&self.input);
        match resume {
            Some(session) => {
                params["sessionId"] = json!(session);
                self.request(state, "session/resume", params, Pending::Resume);
            }
            None => self.request(state, "session/new", params, Pending::New),
        }
    }

    /// The session exists: the bot's model and mode, which it does not keep.
    fn set_up(&self, state: &mut State, session: &str, result: &Value) {
        state.session = Some(session.to_owned());
        let models = &result["models"];
        state.model = models["currentModelId"].as_str().map(str::to_owned);
        // A model the account no longer has leaves the bot on the default.
        if let Some(model) = self.input.model.as_deref()
            && state.model.as_deref() != Some(model)
            && lists(&models["availableModels"], "modelId", model)
        {
            let params = json!({ "sessionId": session, "modelId": model });
            self.request(state, "session/set_model", params, Pending::Model);
        }
        let mode = mode_id(self.input.permission_mode);
        let modes = &result["modes"];
        if modes["currentModeId"].as_str().unwrap_or("default") != mode
            && lists(&modes["availableModes"], "id", mode)
        {
            let params = json!({ "sessionId": session, "modeId": mode });
            self.request(state, "session/set_mode", params, Pending::Mode);
        }
    }

    /// A line from the daemon: a message or a compaction waits for its turn,
    /// and the owner's stop goes at once.
    pub(super) fn enqueue(&self, line: &[u8]) -> io::Result<()> {
        let event: Value = serde_json::from_slice(line)
            .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
        let mut state = self.lock();
        if event["type"] == "control_request" {
            if event["request"]["subtype"] == "interrupt" {
                self.cancel(&mut state);
            }
            return Ok(());
        }
        let work = if event["event"] == "compact" {
            let blocks = vec![json!({ "type": "text", "text": "/compact" })];
            (Kind::Compact, blocks)
        } else {
            (Kind::Message, blocks(&event["message"]["content"]))
        };
        state.queue.push_back(work);
        self.pump(&mut state);
        Ok(())
    }

    fn pump(&self, state: &mut State) {
        if state.phase != Phase::Ready || state.running.is_some() {
            return;
        }
        let Some((kind, prompt)) = state.queue.pop_front() else {
            return;
        };
        let params = json!({ "sessionId": state.session, "prompt": prompt });
        state.running = Some(Running {
            kind,
            since: Instant::now(),
            seen: false,
            refused: None,
            told: 0,
            before: None,
            stopped: false,
        });
        self.request(state, "session/prompt", params, Pending::Prompt);
        if std::mem::take(&mut state.cancel_next) {
            self.cancel(state);
        }
    }

    /// Stops the running turn; its `session/prompt` is answered `cancelled`.
    fn cancel(&self, state: &mut State) {
        if let Some(running) = &mut state.running {
            running.stopped = true;
            let params = json!({ "sessionId": state.session });
            self.send(json!({ "method": "session/cancel", "params": params }));
        } else {
            state.cancel_next = !state.queue.is_empty();
        }
    }

    /// The first thing that comes back for the running turn: what it is for.
    pub(super) fn first_sign(&self) -> Option<Kind> {
        let mut state = self.lock();
        let running = state.running.as_mut().filter(|running| !running.seen)?;
        running.seen = true;
        Some(running.kind)
    }

    /// Whether the running turn is one of the bot's and already began.
    pub(super) fn talking(&self) -> bool {
        self.lock()
            .running
            .as_ref()
            .is_some_and(|running| running.seen && running.kind == Kind::Message)
    }

    pub(super) fn session(&self) -> Option<String> {
        self.lock().session.clone()
    }

    pub(super) fn model(&self) -> Option<String> {
        self.lock().model.clone()
    }

    /// An answer line (`id` and `result` or `error`).
    pub(super) fn answered(&self, event: &Value) -> Answer {
        let mut guard = self.lock();
        let state = &mut *guard;
        let Some(kind) = event["id"]
            .as_u64()
            .and_then(|id| state.pending.remove(&id))
        else {
            return Answer::None;
        };
        let (result, error) = (&event["result"], &event["error"]);
        let failed = !error.is_null();
        match kind {
            Pending::Prompt => {
                if !failed && self.tell_refused(state, result) {
                    return Answer::None;
                }
                let ran = state.running.as_ref();
                return Answer::Turn(Over {
                    kind: ran.map_or(Kind::Message, |ran| ran.kind),
                    ran: ran.map(|ran| ran.since.elapsed()).unwrap_or_default(),
                    before: ran.and_then(|ran| ran.before),
                    outcome: if failed {
                        Err(error.clone())
                    } else {
                        Ok(result.clone())
                    },
                });
            }
            Pending::Model | Pending::Mode => {
                if kind == Pending::Model && !failed {
                    state.model.clone_from(&self.input.model);
                }
            }
            _ if failed && error["code"].as_i64() == Some(SIGNED_OUT) => {
                state.phase = Phase::Failed;
                return Answer::SignedOut;
            }
            Pending::Resume if failed => {
                // The conversation is gone: a new one takes its place.
                self.open(state, None);
                return Answer::None;
            }
            Pending::Initialize | Pending::New if failed => {
                state.phase = Phase::Failed;
                return Answer::Failed(message(error));
            }
            Pending::Initialize => {
                let version = result["agentInfo"]["version"].as_str().unwrap_or_default();
                if let Some(reason) = too_old(version) {
                    state.phase = Phase::Failed;
                    return Answer::Failed(reason);
                }
                let resume = self.input.resume.clone();
                self.open(state, resume.as_deref());
                return Answer::None;
            }
            Pending::Resume | Pending::New => {
                let session = result["sessionId"]
                    .as_str()
                    .or(self.input.resume.as_deref())
                    .unwrap_or_default()
                    .to_owned();
                self.set_up(state, &session, result);
            }
        }
        // The session, its model and its mode: what is left of them?
        if state.phase != Phase::Starting || !state.pending.is_empty() {
            return Answer::None;
        }
        state.phase = Phase::Ready;
        self.pump(state);
        Answer::Ready
    }

    /// The turn is over for the daemon too: the next one may go.
    pub(super) fn turn_done(&self) {
        let mut state = self.lock();
        state.running = None;
        self.pump(&mut state);
    }

    /// Answers a request of the server.
    pub(super) fn respond(&self, id: &Value, result: Value) {
        self.send(json!({ "id": id, "result": result }));
    }

    /// Refuses a request of the server that Botloft does not take.
    pub(super) fn refuse(&self, id: &Value) {
        let error = json!({ "code": -32601, "message": "not supported by Botloft" });
        self.send(json!({ "id": id, "error": error }));
    }
}

/// How a turn ended.
pub(super) struct Over {
    pub(super) kind: Kind,
    pub(super) ran: Duration,
    /// What its parts before the last one used.
    pub(super) before: Option<TokenUsage>,
    /// The answer of `session/prompt`, or its error.
    pub(super) outcome: Result<Value, Value>,
}

/// What an answer changed for the daemon.
pub(super) enum Answer {
    None,
    /// The session is set up and takes messages.
    Ready,
    /// The turn ended. The next one waits for [`Shared::turn_done`].
    Turn(Over),
    /// The owner is not signed in to Antigravity.
    SignedOut,
    /// This process cannot have a session, for this reason.
    Failed(String),
}

/// The words of an error.
pub(super) fn message(error: &Value) -> String {
    error["message"].as_str().unwrap_or("error").to_owned()
}

/// What the supervisor writes to: Botloft's lines in, the protocol out.
pub(super) struct AgyControl {
    pub(super) shared: Arc<Shared>,
}

impl ProcessControl for AgyControl {
    fn write(&self, data: Bytes) -> io::Result<()> {
        self.shared.enqueue(&data)
    }

    fn kill(&self) -> io::Result<()> {
        self.shared.real.kill()
    }
}

#[path = "agy_refusals.rs"]
mod refusals;

#[cfg(test)]
#[path = "agy_wire_tests.rs"]
mod tests;
