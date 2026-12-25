//! The conversation with `codex app-server` (spec 30): JSON-RPC lines on
//! stdin and stdout. The daemon writes Botloft's own neutral turn line to the
//! process (one JSON object with `"event": "user"`); [`CodexControl`] turns it
//! into a `turn/start` once the thread exists and no turn runs, and the
//! [`super::codex::CodexDecoder`] reads the answers through the same
//! [`Shared`] state.

use std::collections::{HashMap, VecDeque};
use std::io;
use std::sync::{Arc, Mutex, MutexGuard};

use bytes::Bytes;
use serde_json::{Value, json};

use self::refusals::Refused;
use self::stop::Ending;
use super::AttachInput;
use super::codex::sandboxed;
use super::codex_models::is_signed_out;
use super::codex_thread::{about_config, input_of, skills_off, thread_params};
use crate::runtime::ProcessControl;

/// What a request that was sent is waiting for.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Pending {
    Initialize,
    Account,
    Skills,
    ThreadStart,
    ThreadResume,
    Turn,
    Compact,
    RateLimits,
    /// The commands that run in a thread, to end some of them.
    Terminals(Ending),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Phase {
    /// `initialize` or the thread request is still on its way.
    Starting,
    Ready {
        thread: String,
    },
    /// The thread could not be made: nothing will run.
    Failed,
}

impl Phase {
    /// The bot's thread; empty while there is none.
    fn thread(&self) -> &str {
        match self {
            Self::Ready { thread } => thread,
            Self::Starting | Self::Failed => "",
        }
    }
}

/// One thing for the thread to do.
enum Work {
    /// A message: the input of a `turn/start`.
    Turn(Vec<Value>),
    /// Compact the conversation (it runs as a turn of its own).
    Compact,
}

pub(super) struct State {
    next_id: u64,
    phase: Phase,
    pending: HashMap<u64, Pending>,
    /// What waits for the thread or for the running turn.
    queue: VecDeque<Work>,
    turn_active: bool,
    /// The running turn, once Codex names it.
    turn: Option<String>,
    /// A stop came before the turn had a name, or before it was sent.
    stop_next: bool,
    /// The helpers at work: the thread of each and the turn it runs.
    helpers: HashMap<String, String>,
    /// The commands that run, by item: the thread and the turn of each.
    commands: HashMap<String, (String, String)>,
    /// What was refused and whose item has not ended yet, by item.
    refused: HashMap<String, Refused>,
    /// This Codex did not take the settings that only some versions know.
    plain: bool,
    /// The skills the thread must not see.
    skills_off: Vec<Value>,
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
                pending: HashMap::new(),
                queue: VecDeque::new(),
                turn_active: false,
                turn: None,
                stop_next: false,
                helpers: HashMap::new(),
                commands: HashMap::new(),
                refused: HashMap::new(),
                plain: false,
                skills_off: Vec::new(),
            }),
        });
        let hello = json!({
            "clientInfo": { "name": "botloft", "version": env!("CARGO_PKG_VERSION") },
            // Ending the command of a turn that was stopped is still an
            // experimental method (`codex_stop.rs`).
            "capabilities": { "experimentalApi": true },
        });
        shared.request(&mut shared.lock(), "initialize", hello, Pending::Initialize);
        shared
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn send(&self, message: &Value) {
        let mut line = message.to_string().into_bytes();
        line.push(b'\n');
        // A process that is gone has its exit event on the way.
        let _ = self.real.write(Bytes::from(line));
    }

    fn request(&self, state: &mut State, method: &str, params: Value, kind: Pending) {
        state.pending.insert(state.next_id, kind);
        self.tell(state, method, params);
    }

    /// A request whose answer changes nothing.
    fn tell(&self, state: &mut State, method: &str, params: Value) {
        let id = state.next_id;
        state.next_id += 1;
        self.send(&json!({ "id": id, "method": method, "params": params }));
    }

    /// Asks for the thread: the one to resume, or a new one.
    fn open(&self, state: &mut State, resume: Option<&str>) {
        let mut params = thread_params(&self.input, state.plain, sandboxed(), &state.skills_off);
        match resume {
            Some(thread) => {
                params["threadId"] = json!(thread);
                // The daemon has the chat: a long one is not sent again.
                params["excludeTurns"] = json!(true);
                self.request(state, "thread/resume", params, Pending::ThreadResume);
            }
            None => self.request(state, "thread/start", params, Pending::ThreadStart),
        }
    }

    /// A line from the daemon: a message or a compaction waits for its turn,
    /// and a stop goes at once.
    pub(super) fn enqueue(&self, line: &[u8]) -> io::Result<()> {
        let event: Value = serde_json::from_slice(line)
            .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
        let mut state = self.lock();
        if event["type"] == "control_request" {
            self.control(&mut state, &event["request"]);
            return Ok(());
        }
        let work = if event["event"] == "compact" {
            Work::Compact
        } else {
            Work::Turn(input_of(
                &event["message"]["content"],
                &self.input.workspace,
            ))
        };
        state.queue.push_back(work);
        self.pump(&mut state);
        Ok(())
    }

    fn pump(&self, state: &mut State) {
        let Phase::Ready { thread } = &state.phase else {
            return;
        };
        if state.turn_active {
            return;
        }
        let Some(work) = state.queue.pop_front() else {
            return;
        };
        let input = match work {
            Work::Turn(input) => input,
            Work::Compact => {
                let params = json!({ "threadId": thread });
                state.turn_active = true;
                self.request(state, "thread/compact/start", params, Pending::Compact);
                return;
            }
        };
        let mut params = json!({
            "threadId": thread,
            "input": input,
        });
        if let Some(effort) = &self.input.effort {
            params["effort"] = json!(effort);
        }
        state.turn_active = true;
        self.request(state, "turn/start", params, Pending::Turn);
    }

    /// A response line (`id` and `result` or `error`). Returns the id of a
    /// thread that became ready, for the caller to remember.
    pub(super) fn answered(&self, event: &Value) -> Answer {
        let Some(id) = event["id"].as_u64() else {
            return Answer::None;
        };
        let mut state = self.lock();
        let Some(kind) = state.pending.remove(&id) else {
            return Answer::None;
        };
        let failed = !event["error"].is_null();
        match kind {
            Pending::Initialize if !failed => {
                self.send(&json!({ "method": "initialized", "params": {} }));
                // Whether Codex is signed in: asked in parallel with the thread.
                self.request(&mut state, "account/read", json!({}), Pending::Account);
                // Only this process hears of them: nothing of the owner's
                // Codex changes (spec 41.10).
                let folders = &self.input.plugins.skill_folders;
                if !folders.is_empty() {
                    let folders = json!({ "extraRoots": folders });
                    self.tell(&mut state, "skills/extraRoots/set", folders);
                }
                // The thread says which of the skills there are it leaves out.
                let here = json!({ "cwds": [self.input.workspace] });
                self.request(&mut state, "skills/list", here, Pending::Skills);
                Answer::None
            }
            Pending::Skills => {
                // An older Codex may not have the list: its thread starts too.
                let given = &self.input.plugins.skill_folders;
                state.skills_off = skills_off(&event["result"], given);
                self.open(&mut state, self.input.resume.as_deref());
                // After the thread, so the thread's request keeps its place.
                self.request(
                    &mut state,
                    "account/rateLimits/read",
                    json!({}),
                    Pending::RateLimits,
                );
                Answer::None
            }
            Pending::ThreadStart | Pending::ThreadResume
                if failed && !state.plain && about_config(&event["error"]) =>
            {
                // Not the conversation's fault: the same again, with only
                // what every version takes.
                state.plain = true;
                let resume = self.input.resume.as_deref();
                self.open(&mut state, resume.filter(|_| kind == Pending::ThreadResume));
                Answer::None
            }
            Pending::ThreadResume if failed => {
                // The conversation is gone: a new one takes its place.
                self.open(&mut state, None);
                Answer::Lost
            }
            Pending::ThreadStart | Pending::ThreadResume if !failed => {
                let thread = event["result"]["thread"]["id"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned();
                state.phase = Phase::Ready {
                    thread: thread.clone(),
                };
                self.pump(&mut state);
                Answer::Thread {
                    thread,
                    model: event["result"]["model"].as_str().map(str::to_owned),
                }
            }
            Pending::Account => {
                if is_signed_out(&event["result"]) {
                    Answer::SignedOut
                } else {
                    Answer::None
                }
            }
            Pending::RateLimits if !failed => Answer::Usage(event["result"]["rateLimits"].clone()),
            Pending::RateLimits => Answer::None,
            Pending::Compact if failed => {
                self.over(&mut state);
                Answer::CompactRefused(event["error"]["message"].as_str().map(str::to_owned))
            }
            Pending::Compact => Answer::None,
            Pending::Turn if failed => {
                self.over(&mut state);
                Answer::TurnRefused(event["error"]["message"].as_str().map(str::to_owned))
            }
            Pending::Initialize | Pending::ThreadStart | Pending::ThreadResume => {
                state.phase = Phase::Failed;
                Answer::Failed(event["error"]["message"].as_str().map(str::to_owned))
            }
            Pending::Turn => {
                if let Some(turn) = event["result"]["turn"]["id"].as_str()
                    && state.turn_active
                    && state.turn.is_none()
                {
                    self.named(&mut state, turn);
                }
                Answer::None
            }
            Pending::Terminals(which) => {
                self.end_terminals(&mut state, &which, &event["result"]["data"]);
                Answer::None
            }
        }
    }

    /// Codex says which turn runs. One it began by itself counts too.
    pub(super) fn turn_started(&self, turn: &str) {
        let mut state = self.lock();
        state.turn_active = true;
        self.named(&mut state, turn);
    }

    fn named(&self, state: &mut State, turn: &str) {
        state.turn = Some(turn.to_owned());
        if std::mem::take(&mut state.stop_next) {
            self.stop(state);
        }
    }

    /// Asks for the account's rate limits again; the answer is `Answer::Usage`.
    pub(super) fn read_rate_limits(&self) {
        let mut state = self.lock();
        self.request(
            &mut state,
            "account/rateLimits/read",
            json!({}),
            Pending::RateLimits,
        );
    }

    pub(super) fn turn(&self) -> Option<String> {
        self.lock().turn.clone()
    }

    /// The turn ended: the next queued message may go.
    pub(super) fn turn_done(&self) {
        self.over(&mut self.lock());
    }

    fn over(&self, state: &mut State) {
        state.turn_active = false;
        state.turn = None;
        state.stop_next = false;
        self.pump(state);
    }

    /// Refuses a request of the server that Botloft does not take.
    pub(super) fn refuse(&self, id: &Value, message: &str) {
        self.send(&json!({ "id": id, "error": { "code": -32601, "message": message } }));
    }

    /// Answers a request of the server.
    pub(super) fn respond(&self, id: &Value, result: Value) {
        self.send(&json!({ "id": id, "result": result }));
    }
}

/// What an answer of the server changed for the daemon.
pub(super) enum Answer {
    None,
    /// The thread is ready; this is its id, and the model it runs on.
    Thread {
        thread: String,
        model: Option<String>,
    },
    /// The conversation to resume was not there.
    Lost,
    /// `turn/start` was refused.
    TurnRefused(Option<String>),
    /// The compaction was refused.
    CompactRefused(Option<String>),
    /// The process cannot start a thread.
    Failed(Option<String>),
    /// Nobody is signed in to Codex.
    SignedOut,
    /// The account's rate limits, as `account/rateLimits/read` gave them.
    Usage(Value),
}

/// What the supervisor writes to: Botloft's turn lines in, JSON-RPC out.
pub(super) struct CodexControl {
    pub(super) shared: Arc<Shared>,
}

impl ProcessControl for CodexControl {
    fn write(&self, data: Bytes) -> io::Result<()> {
        self.shared.enqueue(&data)
    }

    fn kill(&self) -> io::Result<()> {
        self.shared.real.kill()
    }
}

#[path = "codex_refusals.rs"]
mod refusals;
#[path = "codex_stop.rs"]
mod stop;

pub(super) use refusals::NOTE_ID;

#[cfg(test)]
#[path = "codex_wire_tests.rs"]
mod tests;
