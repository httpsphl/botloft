//! State shared by every connection: the store, the supervisor, the
//! courier, the event bus and what the daemon knows about itself.

use crate::desktop::{Desktop, OwnerIdle};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, TryLockError};
use std::time::Instant;

use botloft_core::protocol::{
    AccountUsage, AgentUsage, AutoBackupStatus, Bot, BotBackgroundChanged, BotContextChanged,
    BotDeleted, BotDesktop, BotMcp, BotRules, BotSites, BotStateChanged, BotTodosChanged,
    BrowserAction, BrowserState, ChatDelta, ChatItemChanged, CloudProgress, CloudSignedIn,
    CloudSigninFailed, Crew, CrewDeleted, CrewFolds, CrewOrder, Delivery, DesktopAwayUse,
    DesktopState, DeviceList, FolderRecycled, McpOverview, Message, MobilePairRequest,
    MobileStatus, Post, Question, ReactionChanged, Routine, RoutineRun, ScreenDraft, Task,
    TextVersion, Tracker,
};
use botloft_store::Store;
use tokio::runtime::{Handle, RuntimeFlavor};
use tokio::sync::broadcast;

use crate::approvals::Approvals;
use crate::browser::{BrowserSettings, Browsers};
use crate::clock::Clock;
use crate::config::Config;
use crate::context::Contexts;
use crate::courier::{Courier, CourierSettings};
use crate::paths::Paths;
use crate::routines::Routines;
use crate::runtime::Runtime;
use crate::screens::Screens;
use crate::secrets::TokenHash;
use crate::service::tasks::TaskSettings;
use crate::settings::LiveSettings;
use crate::supervisor::{Supervisor, SupervisorSettings};
use crate::trash::Trash;
use crate::workspace::WorkspaceEnv;

/// Something that changed and every connected app should hear about.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    CrewChanged(Crew),
    CrewDeleted(CrewDeleted),
    /// The owner arranged the crews again (spec 15.1).
    CrewOrder(CrewOrder),
    /// The owner folded or opened crews in the sidebar (spec 15.1).
    CrewFolds(CrewFolds),
    /// The owner chose another main assistant, or none (spec 49.1).
    MainAssistant(botloft_core::protocol::MainAssistant),
    BotChanged(Box<Bot>),
    BotDeleted(BotDeleted),
    FolderRecycled(FolderRecycled),
    BotState(BotStateChanged),
    BotContext(BotContextChanged),
    BotBackground(BotBackgroundChanged),
    /// An agent's list of steps changed (spec 45).
    BotTodos(BotTodosChanged),
    BotRules(BotRules),
    BotDesktop(BotDesktop),
    BotSites(BotSites),
    /// The links between crews and agents changed (spec 10.4).
    LinksChanged(Vec<botloft_core::protocol::CrewLink>),
    BotChrome(botloft_core::protocol::BotChrome),
    ChromeTurn(botloft_core::protocol::ChromeTurn),
    McpServers(McpOverview),
    BotMcp(BotMcp),
    LoginsChanged(botloft_core::protocol::LoginsChanged),
    ModelsChanged(botloft_core::protocol::ClaudeModels),
    DesktopChanged(DesktopState),
    DesktopAway(Vec<DesktopAwayUse>),
    ChatItem(ChatItemChanged),
    ChatDelta(ChatDelta),
    MessageCreated(Message),
    DeliveryChanged(Delivery),
    TaskChanged(Task),
    RoutineChanged(Routine),
    RoutineRun(RoutineRun),
    /// Something an agent follows changed, or its routine did (spec 49.4).
    TrackerChanged(Tracker),
    /// An item of an agent's news changed or was left (spec 49.5). Never a push.
    PostChanged(Post),
    /// A new version of a bot's memory or instructions (spec 8.10).
    VersionCreated(TextVersion),
    BrowserChanged(BrowserState),
    BrowserAction(BrowserAction),
    ScreenDraft(ScreenDraft),
    QuestionChanged(Question),
    ReactionChanged(ReactionChanged),
    CloudSignedIn(CloudSignedIn),
    CloudProgress(CloudProgress),
    CloudSigninExpired,
    /// A Google sign-in did not end in the account (spec 47.3).
    CloudSigninFailed(CloudSigninFailed),
    /// Google's page for the Drive came back (spec 47.11).
    DriveConnected(botloft_core::protocol::DriveConnected),
    /// The account's other computers asking for the copy key (spec 47.4).
    CloudKeyRequests(botloft_core::protocol::CloudKeyRequests),
    /// This computer left the account, or the server sent it away (47.7).
    CloudSignedOut,
    /// The account's name or picture changed (spec 47.6).
    CloudProfile(botloft_core::protocol::CloudProfile),
    AutoBackupChanged(AutoBackupStatus),
    MobileChanged(MobileStatus),
    MobilePairRequest(MobilePairRequest),
    /// The devices with a token of their own changed (spec 42.6).
    DevicesChanged(DeviceList),
    /// A device lost its token: its connections close (spec 42.6).
    DeviceRevoked(botloft_core::ids::DeviceId),
    /// A conversation's process changed state (spec 40.4); the bot's own
    /// `BotState` is the summary of these.
    SeatState(crate::seat::SeatState),
    /// A conversation's context or background changed: the daemon tells
    /// the apps once it has read the rest (spec 40.5).
    ConversationTouched(crate::seat::Seat),
    ConversationChanged(botloft_core::protocol::Conversation),
    /// An archived conversation was deleted for good (spec 40.3).
    ConversationDeleted(botloft_core::protocol::ConversationDeleted),
}

/// Events buffered per connection before a slow client is dropped.
const EVENT_BUFFER: usize = 4096;

/// Settings for what bots may ask of the owner (spec 6, `[bots]`). How
/// long a request waits for the owner is live: `LiveSettings`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BotSettings {
    /// Largest attachment, per file (spec 9.5).
    pub attachment_max_bytes: u64,
    /// Most bots a chief's suggestions can bring a crew to (spec 10.2).
    pub max_per_crew: usize,
}

impl BotSettings {
    pub fn from_config(config: &Config) -> Self {
        Self {
            attachment_max_bytes: config.bots.attachment_max_mb * 1024 * 1024,
            max_per_crew: config.bots.max_per_crew,
        }
    }
}

pub struct DaemonOptions {
    pub paths: Paths,
    /// Port the daemon listens on, written into each bot's `mcp.json`.
    pub port: u16,
    pub store: Store,
    pub owner_token: TokenHash,
    pub runtime: Arc<dyn Runtime>,
    pub supervisor: SupervisorSettings,
    pub clock: Arc<dyn Clock>,
    pub courier: CourierSettings,
    pub tasks: TaskSettings,
    pub bots: BotSettings,
    pub browser: BrowserSettings,
    /// What the owner changes in the app's Settings.
    pub settings: LiveSettings,
    /// Where a deleted bot's folder goes when the owner asks (spec 7.6).
    pub trash: Arc<dyn Trash>,
    /// How long ago the owner last used the computer (spec 24.8).
    pub owner_idle: OwnerIdle,
    /// The server of the account (spec 6, `[cloud]`).
    pub cloud: crate::cloud::CloudSettings,
    /// Where the automatic backup keeps its passphrase (spec 27.10).
    pub secrets: Arc<dyn crate::autobackup::SecretStore>,
    /// It runs on a server, with nobody at its screen (spec 42.2).
    pub server: bool,
    /// Reads how much memory the machine has for agents (spec 42.4).
    pub memory: Arc<dyn crate::memory::MemoryProbe>,
}

pub struct Daemon {
    pub paths: Paths,
    pub port: u16,
    /// It runs on a server, with nobody at its screen (spec 42.2).
    pub server: bool,
    /// Reads how much memory the machine has for agents (spec 42.4).
    pub memory: Arc<dyn crate::memory::MemoryProbe>,
    pub supervisor: Supervisor,
    pub courier: Courier,
    pub tasks: TaskSettings,
    pub bots: BotSettings,
    pub settings: LiveSettings,
    pub approvals: Approvals,
    pub routines: Routines,
    /// Each bot's last failed turn, for its crew's chief (spec 10.6).
    pub failures: crate::failures::Failures,
    pub browsers: Browsers,
    pub screens: Screens,
    /// The links the app plays sounds and videos from (spec 8.4).
    pub media: crate::media::Media,
    pub desktop: Desktop,
    /// The account and the copies in the cloud (spec 27).
    pub cloud: crate::cloud::Cloud,
    /// The copies it sends by itself (spec 27.10).
    pub autobackup: crate::autobackup::AutoBackup,
    /// The phone that approves and answers from afar (spec 28).
    pub mobile: crate::mobile::Mobile,
    /// Other crews a bot may reach for its current turn (spec 10.4).
    pub crew_access: crate::service::crew_access::TurnAccess,
    /// What each bot's process had cost by its last turn (spec 8.7).
    pub costs: crate::service::costs::CostMeter,
    /// Reads the plan from the owner's Claude account (spec 8.13).
    pub plan_reader: crate::plan_usage::PlanReader,
    /// The Claude models of the owner's account (spec 53).
    pub models: crate::claude_models::Models,
    /// The models of the other engines (spec 53.8).
    pub engine_models: crate::engine_models::EngineModels,
    /// What was found of the other engines on this computer (spec 30.6).
    pub engine_checks: crate::engine_checks::EngineChecks,
    pub trash: Arc<dyn Trash>,
    pub contexts: Contexts,
    pub background: crate::background::Backgrounds,
    /// Each conversation's list of steps (spec 45).
    pub todos: crate::todos::Todos,
    pub connectors: crate::connectors::Connectors,
    /// Titles made by AI for conversations (spec 40.6).
    pub titles: crate::titles::Titles,
    /// The owner's own Chrome: tabs and turn (spec 37).
    pub chrome: crate::chrome::Chrome,
    /// Where the owner's plugins are looked for, and their copies (spec 41).
    pub plugins: crate::plugins::Plugins,
    /// Where the owner's skills are looked for (spec 38).
    pub skills: crate::skills::Skills,
    /// The shared site logins' window and profile (spec 35).
    pub logins: crate::logins::Logins,
    /// The last measurement of the disk space Botloft takes.
    pub storage: crate::storage::Storage,
    /// How each bot's connected tools stand since it started (spec 25.5).
    pub mcp_states: crate::service::mcp_state::McpStates,
    /// The values of the agents' keys, read from their files (spec 32).
    pub keys: crate::agent_keys::KeyVault,
    /// Time for everything stored or compared with stored times.
    pub clock: Arc<dyn Clock>,
    store: Mutex<Store>,
    owner_token: TokenHash,
    events: broadcast::Sender<Event>,
    usage: Mutex<Option<AccountUsage>>,
    /// The usage the other agents last reported, one per agent.
    agent_usage: Mutex<Vec<AgentUsage>>,
    /// When the usage of Antigravity was last asked for, in Unix ms.
    agy_usage_at: AtomicI64,
    started: Instant,
    /// Rung by `system.restart` (spec 42.7).
    restart: tokio::sync::Notify,
}

impl Daemon {
    /// The supervisor keeps a weak reference back to the daemon, so both are
    /// created together. Start them with [`crate::supervisor::run`] and
    /// [`crate::courier::run`].
    pub fn new(options: DaemonOptions) -> Arc<Self> {
        let (events, _) = broadcast::channel(EVENT_BUFFER);
        Arc::new_cyclic(|daemon| Self {
            supervisor: Supervisor::new(
                daemon.clone(),
                options.runtime,
                options.supervisor,
                events.clone(),
            ),
            courier: Courier::new(options.courier),
            server: options.server,
            memory: options.memory,
            tasks: options.tasks,
            bots: options.bots,
            settings: options.settings,
            approvals: Approvals::default(),
            routines: Routines::default(),
            failures: Default::default(),
            browsers: Browsers::new(
                options.browser,
                &options.paths.home,
                events.clone(),
                Arc::clone(&options.clock),
            ),
            screens: Screens::default(),
            media: crate::media::Media::default(),
            desktop: Desktop::new(options.owner_idle),
            autobackup: crate::autobackup::AutoBackup::new(
                &options.paths.home,
                options.secrets,
                options.cloud.auto_tick,
            ),
            mobile: crate::mobile::Mobile::new(&options.paths.secrets(), options.cloud.relay_retry),
            cloud: crate::cloud::Cloud::new(options.cloud),
            crew_access: Default::default(),
            costs: Default::default(),
            plan_reader: Default::default(),
            models: Default::default(),
            engine_models: Default::default(),
            engine_checks: Default::default(),
            trash: options.trash,
            contexts: Contexts::default(),
            background: Default::default(),
            todos: Default::default(),
            connectors: Default::default(),
            titles: Default::default(),
            chrome: Default::default(),
            plugins: Default::default(),
            skills: Default::default(),
            logins: Default::default(),
            storage: Default::default(),
            mcp_states: Default::default(),
            keys: Default::default(),
            clock: options.clock,
            paths: options.paths,
            port: options.port,
            store: Mutex::new(options.store),
            owner_token: options.owner_token,
            events,
            usage: Mutex::new(None),
            agent_usage: Mutex::new(Vec::new()),
            agy_usage_at: AtomicI64::new(0),
            started: Instant::now(),
            restart: tokio::sync::Notify::new(),
        })
    }

    /// Locks the store. Hold the guard only for synchronous work, never
    /// across an `.await`.
    pub fn store(&self) -> MutexGuard<'_, Store> {
        // A panic while holding the lock cannot leave SQLite half-written
        // (every write is its own statement or transaction), so keep going.
        match self.store.try_lock() {
            Ok(store) => store,
            Err(TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(TryLockError::WouldBlock) => {
                off_runtime(|| self.store.lock()).unwrap_or_else(|poisoned| poisoned.into_inner())
            }
        }
    }

    pub fn workspace_env(&self) -> WorkspaceEnv<'_> {
        WorkspaceEnv {
            paths: &self.paths,
            port: self.port,
            approval_timeout: self.settings.approval_wait(),
        }
    }

    /// Asks the daemon to stop with an error, so the service that runs it
    /// (systemd, Docker, the scheduled task) starts it again: a backup
    /// restored from another computer takes over then (spec 42.7).
    pub fn request_restart(&self) {
        self.restart.notify_one();
    }

    /// Resolves once a restart was asked for.
    pub async fn restart_requested(&self) {
        self.restart.notified().await;
    }

    pub fn is_owner_token(&self, token: &str) -> bool {
        self.owner_token.matches(token)
    }

    pub fn subscribe(&self) -> broadcast::Receiver<Event> {
        self.events.subscribe()
    }

    /// A sender for work that outlives the call that started it.
    pub(crate) fn events(&self) -> broadcast::Sender<Event> {
        self.events.clone()
    }

    pub(crate) fn emit(&self, event: Event) {
        // No receivers just means no app is connected.
        let _ = self.events.send(event);
    }

    /// The account usage Claude Code last reported (spec 8.1).
    pub fn usage(&self) -> Option<AccountUsage> {
        self.usage
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// What the agents' Claude Code saw (spec 8.1), over the account's
    /// reading when there is one.
    pub(crate) fn set_usage(&self, usage: AccountUsage) {
        let mut current = self.usage.lock().unwrap_or_else(|p| p.into_inner());
        crate::plan_usage::merge(&mut current, usage);
    }

    /// The windows read from the owner's Claude account (spec 8.13).
    pub(crate) fn set_account_windows(
        &self,
        windows: Vec<botloft_core::protocol::UsageWindow>,
        now: i64,
    ) {
        let mut current = self.usage.lock().unwrap_or_else(|p| p.into_inner());
        crate::plan_usage::from_account(&mut current, windows, now);
    }

    /// The account usage the agents other than Claude Code last reported.
    pub fn agent_usage(&self) -> Vec<AgentUsage> {
        self.agent_usage
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// Whether the usage of Antigravity is to be asked for at `now`, `every`
    /// ms at most: only one of those who ask at the same time is told so.
    pub(crate) fn agy_usage_due(&self, now: i64, every: i64) -> bool {
        self.agy_usage_at
            .try_update(Ordering::Relaxed, Ordering::Relaxed, |last| {
                crate::kept::is_old(Some(last), now, every).then_some(now)
            })
            .is_ok()
    }

    pub fn set_agent_usage(&self, usage: AgentUsage) {
        let mut all = self
            .agent_usage
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        all.retain(|have| have.agent != usage.agent);
        all.push(usage);
    }

    pub fn uptime_ms(&self) -> i64 {
        i64::try_from(self.started.elapsed().as_millis()).unwrap_or(i64::MAX)
    }
}

/// Runs `wait` so that it holds up no other task. A runtime thread stuck in
/// it would also stop the timers and the sockets until another thread woke
/// up (spec 11.1), so it hands its work to a new one first. Elsewhere, and
/// on the single-threaded runtime of some tests, it just waits.
fn off_runtime<T>(wait: impl FnOnce() -> T) -> T {
    match Handle::try_current() {
        Ok(handle) if handle.runtime_flavor() == RuntimeFlavor::MultiThread => {
            tokio::task::block_in_place(wait)
        }
        _ => wait(),
    }
}
