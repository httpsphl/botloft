//! Keeps every active bot running (spec 7): starts processes, follows their
//! state through the events they print, restarts them with backoff and
//! stops them when they are paused or archived.
//!
//! Lock order: the store lock may be held while taking the supervisor lock
//! (service calls read states), never the other way around.

mod forget;
mod hold;
mod limit;
mod place;
mod program;
mod quiet;
mod reconcile;
mod relaunch;
mod session;
mod settings;
mod sign_in;
mod sleep;
mod slot;
mod spawn;
mod start;
mod summary;
mod trouble;
mod turns;

use std::collections::{HashMap, HashSet};
use std::sync::atomic::AtomicU64;
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::now_ms;
use botloft_core::protocol::BotState;
use bytes::Bytes;
use tokio::sync::{Notify, broadcast, watch};
use tokio::time::Instant;
use tracing::warn;

use self::reconcile::slot_entry;
pub use self::settings::{ClaudeSource, SupervisorSettings};
use self::slot::{Slot, StopIntent};
use crate::runtime::Runtime;
use crate::runtime::claude::Claude;
use crate::seat::{Seat, SeatState};
use crate::secrets::TokenHash;
use crate::state::{Daemon, Event};

/// How often the supervisor compares running processes with the database.
const RECONCILE_EVERY: Duration = Duration::from_secs(5);
/// A session this long resets the restart backoff (spec 7.3).
const STABLE_AFTER: Duration = Duration::from_secs(10 * 60);
/// How long a failed Claude Code probe is trusted before trying again.
const REPROBE_AFTER: Duration = Duration::from_secs(30);
/// Conversations of one bot that run at once (spec 40.4).
const CONVERSATIONS_AWAKE: usize = 3;
/// How long another conversation stays idle before it sleeps, when the
/// owner turned sleep off (spec 40.4).
const OTHER_CONVERSATIONS_NAP: Duration = Duration::from_secs(30 * 60);

pub struct Supervisor {
    daemon: Weak<Daemon>,
    runtime: Arc<dyn Runtime>,
    settings: SupervisorSettings,
    /// The experimental agents the owner switched on: `settings` has what
    /// `config.toml` said at start, the Settings screen changes this.
    experimental: Mutex<Vec<String>>,
    /// The programs of `agy` and `codex` the owner set: the config at
    /// start, then what the Settings screen says.
    programs: Mutex<(String, String)>,
    events: broadcast::Sender<Event>,
    inner: Mutex<Inner>,
    /// Generations are unique across bots and daemon restarts, so a client
    /// never mistakes a new process for one it saw before.
    next_generation: AtomicU64,
    reconcile_lock: tokio::sync::Mutex<()>,
    wake: Notify,
    /// How many bots are `busy`, for keeping the computer awake (spec 14).
    busy: watch::Sender<usize>,
    /// What each bot's conversations announced (spec 40.4).
    summaries: summary::Summaries,
}

#[derive(Default)]
struct Inner {
    /// One per conversation of a bot (spec 40).
    slots: HashMap<ConversationId, Slot>,
    /// Token hash of each running generation -> its bot and conversation.
    tokens: HashMap<String, (Seat, u64)>,
    /// The session each conversation resumes: one Claude Code has on disk.
    /// The database has it too (spec 7.3).
    sessions: HashMap<ConversationId, String>,
    /// Bots that were deleted while this daemon ran (spec 7.6).
    gone: HashSet<BotId>,
    /// Bots held still while their folder moves (spec 46.8).
    held: HashSet<BotId>,
    claude: ClaudeStatus,
    sign_in: sign_in::SignIn,
    /// Sessions a new one took the place of, still in the database.
    replaced: Vec<(BotId, ConversationId, String)>,
    /// When the last pass looked for quiet turns (spec 7.9).
    watched_at: Option<Instant>,
}

#[derive(Default)]
enum ClaudeStatus {
    #[default]
    Unknown,
    Ready(Claude),
    Failed {
        error: String,
        at: Instant,
    },
}

impl Supervisor {
    pub(crate) fn new(
        daemon: Weak<Daemon>,
        runtime: Arc<dyn Runtime>,
        settings: SupervisorSettings,
        events: broadcast::Sender<Event>,
    ) -> Self {
        Self {
            daemon,
            runtime,
            experimental: Mutex::new(settings.experimental_agents.clone()),
            programs: Mutex::new((settings.agy_path.clone(), settings.codex_path.clone())),
            settings,
            events,
            inner: Mutex::default(),
            next_generation: AtomicU64::new(u64::try_from(now_ms()).unwrap_or(1)),
            reconcile_lock: tokio::sync::Mutex::new(()),
            wake: Notify::new(),
            busy: watch::Sender::new(0),
            summaries: summary::Summaries::default(),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Asks the run loop to reconcile now instead of at the next tick.
    pub fn wake(&self) {
        self.wake.notify_one();
    }

    /// What the app shows for a bot the supervisor has seen: the summary
    /// of its conversations, with the main one's generation (spec 40.4).
    pub fn status(&self, bot: &BotId) -> Option<(BotState, Option<u64>)> {
        let inner = self.lock();
        summary::summarize(
            inner
                .slots
                .values()
                .filter(|slot| slot.bot == *bot)
                .map(Slot::seen),
        )
    }

    /// State and generation of a conversation the supervisor has seen.
    pub fn status_of(&self, conversation: &ConversationId) -> Option<(BotState, Option<u64>)> {
        let inner = self.lock();
        inner
            .slots
            .get(conversation)
            .map(|slot| (slot.state, slot.generation))
    }

    /// The conversation the process of `generation` holds; the main one
    /// when it is gone.
    pub fn conversation_of(&self, bot: &BotId, generation: u64) -> ConversationId {
        self.lock()
            .slots
            .iter()
            .find(|(_, slot)| slot.bot == *bot && slot.generation == Some(generation))
            .map_or_else(|| ConversationId::main_of(bot), |(id, _)| id.clone())
    }

    /// Follows how many bots are `busy`.
    pub fn busy_bots(&self) -> watch::Receiver<usize> {
        self.busy.subscribe()
    }

    /// Whether bots of `kind` may be made: Claude Code always, an
    /// experimental agent only when the owner switched it on, in Settings
    /// or by listing it in `config.toml` (spec 30).
    pub fn agent_enabled(&self, kind: botloft_core::protocol::AgentKind) -> bool {
        use botloft_core::protocol::AgentKind;
        let name = match kind {
            AgentKind::Claude => return true,
            AgentKind::Agy => "agy",
            AgentKind::Codex => "codex",
        };
        self.experimental
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .iter()
            .any(|listed| listed == name)
    }

    /// Switches the experimental agents on (the names listed) or off. Bots
    /// that already exist keep their agent.
    pub fn set_experimental_agents(&self, names: Vec<String>) {
        *self
            .experimental
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = names;
    }

    /// The program of an agent the owner set; empty looks in the usual
    /// places.
    pub fn program_setting(&self, kind: botloft_core::protocol::AgentKind) -> String {
        use botloft_core::protocol::AgentKind;
        let programs = self
            .programs
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        match kind {
            AgentKind::Claude => String::new(),
            AgentKind::Agy => programs.0.clone(),
            AgentKind::Codex => programs.1.clone(),
        }
    }

    /// Uses `path` as the program of `kind` from the next start on.
    pub fn set_program(&self, kind: botloft_core::protocol::AgentKind, path: String) {
        use botloft_core::protocol::AgentKind;
        let mut programs = self
            .programs
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        match kind {
            AgentKind::Claude => {}
            AgentKind::Agy => programs.0 = path,
            AgentKind::Codex => programs.1 = path,
        }
    }

    /// The Claude Code executable the bots run, once found.
    pub fn claude_path(&self) -> Option<std::path::PathBuf> {
        match &self.lock().claude {
            ClaudeStatus::Ready(claude) => Some(claude.path.clone()),
            _ => None,
        }
    }

    pub fn claude_version(&self) -> Option<String> {
        match &self.lock().claude {
            ClaudeStatus::Ready(claude) => Some(claude.version.clone()),
            _ => None,
        }
    }

    /// Why bots cannot start, if Claude Code is missing or too old.
    pub fn runtime_error(&self) -> Option<String> {
        match &self.lock().claude {
            ClaudeStatus::Failed { error, .. } => Some(error.clone()),
            _ => None,
        }
    }

    /// Writes one stream-json line, the message with `uuid`, to the stdin
    /// of the bot's main conversation (spec 9.2).
    pub fn write_message(&self, bot: &BotId, uuid: &str, line: Bytes) -> Result<u64, NotRunning> {
        self.write_message_to(bot, &ConversationId::main_of(bot), uuid, line)
    }

    /// Writes the message with `uuid` to the process of `conversation`.
    /// It has work until Claude Code takes the message up and ends that
    /// turn. Returns the generation it went to.
    pub fn write_message_to(
        &self,
        bot: &BotId,
        conversation: &ConversationId,
        uuid: &str,
        line: Bytes,
    ) -> Result<u64, NotRunning> {
        let mut inner = self.lock();
        let slot = slot_entry(&mut inner.slots, bot, conversation, &self.settings);
        let (Some(running), Some(generation)) = (&slot.running, slot.generation) else {
            return Err(NotRunning);
        };
        // New settings wait for the running turn to end: what comes now goes
        // to the process that has them, like a key it was told about.
        if slot.stop.is_some() || slot.restart_when_idle {
            return Err(NotRunning);
        }
        running.control.write(line).map_err(|_| NotRunning)?;
        slot.waiting.push(uuid.to_owned());
        if slot.is_working() {
            self.set_state(bot, slot, slot.working_state());
        }
        Ok(generation)
    }

    /// Writes a control request to the bot's stdin (spec 9.2): a question
    /// to Claude Code itself, which starts no turn.
    pub fn write_control(&self, bot: &BotId, line: Bytes) -> Result<(), NotRunning> {
        self.write_control_to(&ConversationId::main_of(bot), line)
    }

    /// Writes a control request to the process of `conversation`.
    pub fn write_control_to(
        &self,
        conversation: &ConversationId,
        line: Bytes,
    ) -> Result<(), NotRunning> {
        let inner = self.lock();
        let running = inner
            .slots
            .get(conversation)
            .filter(|slot| slot.stop.is_none())
            .and_then(|slot| slot.running.as_ref())
            .ok_or(NotRunning)?;
        running.control.write(line).map_err(|_| NotRunning)
    }

    /// Whether `generation` is the bot's running process.
    pub fn is_current(&self, bot: &BotId, generation: u64) -> bool {
        self.lock().slots.values().any(|slot| {
            slot.bot == *bot && slot.generation == Some(generation) && slot.running.is_some()
        })
    }

    /// Restarts the bot, also out of `auth_error`. The caller checked that
    /// the bot should run.
    pub fn restart(&self, bot: &BotId, fresh: bool) {
        self.restart_in(bot, &ConversationId::main_of(bot), fresh);
    }

    /// Restarts one conversation of `bot`.
    pub fn restart_in(&self, bot: &BotId, conversation: &ConversationId, fresh: bool) {
        let mut inner = self.lock();
        let slot = slot_entry(&mut inner.slots, bot, conversation, &self.settings);
        slot.backoff.reset();
        slot.trouble.clear();
        // A sleeping bot the owner restarts wakes up (spec 7.7).
        slot.wake_asked = true;
        match &slot.running {
            Some(running) => {
                slot.stop = Some(StopIntent::Restart { fresh });
                if let Err(err) = running.control.kill() {
                    warn!(bot = %bot, "could not stop the bot for a restart: {err}");
                }
            }
            None => {
                slot.fresh_next = fresh;
                slot.restart_at = None;
                if slot.state == BotState::AuthError {
                    self.set_state(bot, slot, BotState::Offline);
                }
            }
        }
        drop(inner);
        self.wake();
    }

    /// The bot, conversation and generation an MCP token belongs to: each
    /// process has its own (spec 40.2).
    pub fn token_owner(&self, token: &str) -> Option<(Seat, u64)> {
        self.lock()
            .tokens
            .get(&TokenHash::of(token).to_hex())
            .cloned()
    }

    fn set_state(&self, bot: &BotId, slot: &mut Slot, state: BotState) {
        if slot.state != state {
            self.count_busy(slot.state, state);
            slot.idle_since = (state == BotState::Idle).then(Instant::now);
            // Time spent idle or waiting for the owner is not quiet work.
            if state == BotState::Busy {
                slot.quiet_since = Some(Instant::now());
            }
            slot.state = state;
            self.announce(bot, slot);
        }
    }

    /// Keeps the busy count in step with a state change. Every change of
    /// `slot.state` goes through here.
    fn count_busy(&self, from: BotState, to: BotState) {
        let (was, is) = (from == BotState::Busy, to == BotState::Busy);
        if was != is {
            self.busy.send_modify(|count| {
                *count = if is {
                    *count + 1
                } else {
                    count.saturating_sub(1)
                };
            });
        }
    }

    /// Tells what the conversation of `slot` is doing, and `bot.state`
    /// when the bot's summary changed (spec 40.4). A new process always
    /// announces itself, even when the state name did not change,
    /// because its generation did.
    fn announce(&self, bot: &BotId, slot: &Slot) {
        let _ = self.events.send(Event::SeatState(SeatState {
            seat: Seat::new(bot.clone(), slot.conversation.clone()),
            state: slot.state,
            generation: slot.generation,
        }));
        if let Some(change) = self.summaries.note(bot, &slot.conversation, slot.seen()) {
            let _ = self.events.send(Event::BotState(change));
        }
    }

    /// A conversation left the supervisor: the bot's summary goes on
    /// without it.
    fn announce_gone(&self, bot: &BotId, conversation: &ConversationId) {
        if let Some(change) = self.summaries.forget(bot, conversation) {
            let _ = self.events.send(Event::BotState(change));
        }
    }

    /// Kills every bot, for daemon shutdown.
    pub fn shutdown(&self) {
        let inner = self.lock();
        for running in inner
            .slots
            .values()
            .filter_map(|slot| slot.running.as_ref())
        {
            let _ = running.control.kill();
        }
    }
}

/// The bot has no running process.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("the bot is not running")]
pub struct NotRunning;

/// How long an idle agent stays awake: the owner's setting, shorter on a
/// small machine (spec 7.7, 42.4).
fn nap(daemon: &Daemon, memory: Option<crate::memory::MemoryInfo>) -> Option<std::time::Duration> {
    crate::memory::nap(
        daemon.settings.sleep_after(),
        memory,
        daemon.memory.small_machine_nap(),
    )
}

/// Reconciles on start, every few seconds and whenever something wakes the
/// loop. Runs until the daemon is dropped.
pub async fn run(daemon: Arc<Daemon>) {
    let supervisor = &daemon.supervisor;
    loop {
        supervisor.reconcile().await;
        let nap = nap(&daemon, daemon.memory.read());
        let next = supervisor.next_due(nap).map_or(RECONCILE_EVERY, |at| {
            at.saturating_duration_since(Instant::now())
                .min(RECONCILE_EVERY)
        });
        tokio::select! {
            () = tokio::time::sleep(next) => {}
            () = supervisor.wake.notified() => {}
        }
    }
}
