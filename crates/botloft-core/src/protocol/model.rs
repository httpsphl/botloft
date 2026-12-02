//! Entities the daemon returns and broadcasts.

use serde::{Deserialize, Serialize};

use super::{
    Activity, BackgroundTask, BotEffort, BotShape, ContextUsage, CrewIcon, CrewLogo,
    LogoBackground, ModelEffort, TodoItem, Wear,
};
use crate::ids::{BotId, CrewId};

/// `Crew::system` of the Maker's own crew (spec 36.2).
pub const MAKER_CREW: &str = "maker";

/// `Crew::system` of the crew Botloft keeps for one assistant, an agent in
/// none of the owner's crews (spec 46.2).
pub const SOLO_CREW: &str = "solo";

/// A group of bots that can message each other and share a folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Crew {
    pub id: CrewId,
    pub name: String,
    /// Folder name under the workspaces root. Set at creation, never changes.
    pub slug: String,
    /// Absolute path of the folder the crew works in (spec 5): one the owner
    /// chose, or the crew's `shared` folder.
    pub work_folder: String,
    /// Whether the owner chose `work_folder`.
    pub work_folder_chosen: bool,
    /// The bot that leads the crew and may suggest new bots (spec 10.2);
    /// `null` when the crew has no chief.
    pub lead_bot_id: Option<BotId>,
    pub paused: bool,
    /// Whether every bot of the crew runs in automatic mode, the ones it has
    /// and the ones that join later (spec 7.4).
    pub auto_mode: bool,
    /// Color `#RRGGBB` the owner gave the crew; `null` for none.
    pub color: Option<String>,
    /// The crew's logo (spec 43); `null` while it has none.
    pub logo: Option<CrewLogo>,
    /// The background the owner chose for the logo; `null` picks it from
    /// the logo's tone.
    pub logo_background: Option<LogoBackground>,
    /// The icon the mark shows in place of the initial (spec 43.8); `null`
    /// for none. A crew with a logo has no icon.
    #[serde(default)]
    pub icon: Option<CrewIcon>,
    /// What every agent of the crew wears on its toy, unless it has its own
    /// (spec 44.3).
    #[serde(default)]
    pub wear: Wear,
    /// [`MAKER_CREW`] for the crew Botloft keeps for the Maker (spec 36.2)
    /// and [`SOLO_CREW`] for one an assistant lives alone in (spec 46.2),
    /// which the app does not list with the owner's crews; `null` for the
    /// owner's own.
    pub system: Option<String>,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// Unix time in milliseconds; `null` while the crew is active.
    pub archived_at: Option<i64>,
}

impl Crew {
    /// Whether this is the hidden crew of an assistant (spec 46.2): its
    /// folder is the assistant's own, and it has no chief.
    pub fn is_solo(&self) -> bool {
        self.system.as_deref() == Some(SOLO_CREW)
    }
}

/// Lifecycle state of a bot (spec 7.1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum BotState {
    Offline,
    Launching,
    Idle,
    /// No process, but nothing to stop it: it stopped after a while idle
    /// (or started so) and wakes when something comes for it (spec 7.7).
    Sleeping,
    Busy,
    NeedsApproval,
    RateLimited,
    AuthError,
    Backoff,
    Archived,
}

text_enum!(
    /// How much a bot may do without asking the owner: Claude Code's
    /// permission modes (spec 7.4).
    PermissionMode, "permission mode" {
        /// Asks before edits, commands and the network ("Manual").
        Default => "default",
        /// Edits files and runs common file commands without asking.
        AcceptEdits => "accept_edits",
        /// Plans first, then asks to go ahead with the plan.
        Plan => "plan",
        /// A classifier reviews each action; what it does not allow is asked.
        Auto => "auto",
        /// Does everything without asking.
        BypassPermissions => "bypass_permissions",
    }
);

impl PermissionMode {
    /// The value of Claude Code's `--permission-mode`, and what it reports
    /// in `system/init`.
    pub fn cli_value(self) -> &'static str {
        match self {
            Self::Default => "default",
            Self::AcceptEdits => "acceptEdits",
            Self::Plan => "plan",
            Self::Auto => "auto",
            Self::BypassPermissions => "bypassPermissions",
        }
    }

    pub fn from_cli(value: &str) -> Option<Self> {
        [
            Self::Default,
            Self::AcceptEdits,
            Self::Plan,
            Self::Auto,
            Self::BypassPermissions,
        ]
        .into_iter()
        .find(|mode| mode.cli_value() == value)
    }
}

text_enum!(
    /// Which agent runs a bot (spec 30). Chosen when the bot is created.
    AgentKind, "agent" {
        /// Claude Code.
        Claude => "claude",
        /// OpenAI's Codex CLI.
        Codex => "codex",
        /// Google's Antigravity CLI (`agy`).
        Agy => "agy",
    }
);

text_enum!(
    /// Which Claude model a bot runs on (spec 7.4): Claude Code's `--model`
    /// aliases, or the account's default.
    BotModel, "model" {
        /// No `--model`: the default of the owner's Claude plan.
        Default => "default",
        Fable => "fable",
        Opus => "opus",
        Sonnet => "sonnet",
        Haiku => "haiku",
    }
);

impl BotModel {
    /// The value of Claude Code's `--model`; `None` leaves the flag out.
    pub fn cli_value(self) -> Option<&'static str> {
        match self {
            Self::Default => None,
            Self::Fable => Some("fable"),
            Self::Opus => Some("opus"),
            Self::Sonnet => Some("sonnet"),
            Self::Haiku => Some("haiku"),
        }
    }
}

/// A persistent Claude Code session with a name, a role and instructions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Bot {
    pub id: BotId,
    pub crew_id: CrewId,
    pub name: String,
    /// Address other bots use (`send_message(to: "<handle>")`). Derived from
    /// the name and unique among the crew's active bots.
    pub handle: String,
    /// Folder name inside the crew folder. Set at creation, never changes.
    pub slug: String,
    pub role: String,
    pub instructions: String,
    /// Avatar color, `#RRGGBB`.
    pub color: String,
    /// The shape of its toy (spec 44.2).
    #[serde(default = "flame")]
    pub shape: BotShape,
    /// What its toy wears; `null` wears the crew's (spec 44.3).
    #[serde(default)]
    pub wear: Option<Wear>,
    pub paused: bool,
    pub permission_mode: PermissionMode,
    /// The agent behind the bot.
    pub agent: AgentKind,
    /// The model of a bot that does not run on Claude Code, as its agent
    /// names it; `null` for the agent's default (spec 30).
    pub agent_model: Option<String>,
    /// Command prefixes a bot not on Claude Code may run without asking:
    /// its agent cannot ask in headless mode (spec 30). `*` is every command.
    pub allowed_commands: Vec<String>,
    /// Shows its plan before a long task and starts by itself after a few
    /// seconds (spec 10.5).
    pub plan_first: bool,
    pub model: BotModel,
    /// The model id Claude Code reported when the bot last started a turn
    /// (`claude-opus-5-5`); `null` before its first turn.
    pub model_in_use: Option<String>,
    pub effort: BotEffort,
    /// The effort the bot's model uses by itself, as Claude Code last
    /// reported it; `null` until it is known.
    pub effort_default: Option<ModelEffort>,
    /// How full the conversation is; `null` until Claude Code said so.
    pub context: Option<ContextUsage>,
    /// What the bot left running in the background (spec 33.4).
    #[serde(default)]
    pub background: Vec<BackgroundTask>,
    /// The steps of what it is working on, as it keeps them (spec 45).
    #[serde(default)]
    pub todos: Vec<TodoItem>,
    /// The claude.ai connectors it may use, by name (spec 34.4).
    #[serde(default)]
    pub connectors: Vec<String>,
    pub state: BotState,
    /// Current process generation; `null` if the bot has not started since
    /// the daemon did. Changes on every (re)start.
    pub generation: Option<u64>,
    /// Absolute path of the bot's workspace folder.
    pub workspace: String,
    /// The last item of the bot's chat, in one line; `null` for a new bot.
    pub last_activity: Option<Activity>,
    /// When the bot last finished a reply, in Unix milliseconds; `null`
    /// before its first. The app marks the bot unread when this is newer
    /// than the owner's last look (spec 15.1).
    pub last_reply_at: Option<i64>,
    /// Until when the owner read the bot's replies, kept by the daemon so
    /// the mark survives the app losing its storage; `null` if never.
    pub read_through: Option<i64>,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// Unix time in milliseconds; `null` while the bot is active.
    pub archived_at: Option<i64>,
}

/// Params of the `bot.state` notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotStateChanged {
    pub bot_id: BotId,
    pub state: BotState,
    pub generation: Option<u64>,
}

/// A bot that was deleted for good (spec 7.6): the result of `bots.delete`
/// and the params of the `bot.deleted` notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotDeleted {
    pub bot_id: BotId,
    pub crew_id: CrewId,
}

/// A crew that was deleted with every bot in it (spec 7.6): the result of
/// `crews.delete` and the params of the `crew.deleted` notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewDeleted {
    pub crew_id: CrewId,
}

/// What the owner archived (`archive.list`): out of the app, kept in the
/// database, and still there to delete (spec 7.6). `bots` has every
/// archived bot, those of archived crews too.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Archive {
    pub crews: Vec<Crew>,
    pub bots: Vec<Bot>,
}

/// Params of `bots.delete` (spec 7.6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsDeleteParams {
    pub bot_id: BotId,
    /// Also move the bot's folder to the Recycle Bin; it stays when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub recycle_folder: Option<bool>,
}

/// Params of `crews.delete` (spec 7.6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsDeleteParams {
    pub crew_id: CrewId,
    /// Also move the crew's own folder, with each bot's folder and
    /// `shared`, to the Recycle Bin; it stays when absent. A work folder
    /// the owner chose is never moved.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub recycle_folder: Option<bool>,
}

/// Params of the `folder.recycled` notification: how the move of a deleted
/// bot's or crew's folder to the Recycle Bin ended (spec 7.6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct FolderRecycled {
    /// Absolute path the folder had.
    pub path: String,
    /// Why the folder is still there; `null` when it is in the bin.
    pub error: Option<String>,
}

/// The shape of a bot sent without one, by a daemon older than spec 44.
fn flame() -> BotShape {
    BotShape::Flame
}
