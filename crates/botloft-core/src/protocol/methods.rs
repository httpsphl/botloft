//! Params and results of the request methods (spec 11.2).

use std::fmt;

use serde::{Deserialize, Serialize};

use super::{AgentKind, BotEffort, BotModel, BotShape, DeliveryBacklog, PermissionMode};
use crate::ids::{BotId, CrewId, DeviceId};

/// Identifies the connecting app in `session.hello`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ClientInfo {
    pub name: String,
    pub version: String,
    /// The language the owner reads the app in ("en", "pt-BR", "es"), for
    /// what the daemon itself shows them (spec 24.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub locale: Option<String>,
    /// The owner's time zone, IANA (`America/Sao_Paulo`): a routine a bot
    /// makes runs on it, also on a server in another zone (spec 20.12, 42.2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub time_zone: Option<String>,
}

/// `session.setLocale`: the owner changed the app's language.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LocaleParams {
    pub locale: String,
}

/// First request of every connection.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct HelloParams {
    /// Owner token from `secrets\owner.token`, or a device's own token
    /// (spec 42.6).
    pub token: String,
    pub client: ClientInfo,
    pub protocol: u32,
}

impl fmt::Debug for HelloParams {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HelloParams")
            .field("token", &"<redacted>")
            .field("client", &self.client)
            .field("protocol", &self.protocol)
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct HelloResult {
    pub daemon_version: String,
    pub protocol: u32,
    /// The device this connection came in as, when it used a device's token
    /// instead of the owner's (spec 42.6).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub device_id: Option<DeviceId>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SystemStatus {
    pub daemon_version: String,
    pub protocol: u32,
    pub uptime_ms: i64,
    /// Version reported by `claude --version`; `null` until the runtime probe runs.
    pub claude_version: Option<String>,
    /// Why bots cannot start (Claude Code missing or too old); `null` when fine.
    pub runtime_error: Option<String>,
    /// The Claude Code executable the bots run; `null` until it is found.
    pub claude_path: Option<String>,
    /// Whether Claude Code is signed in (`claude auth status`); `null` until checked.
    pub claude_signed_in: Option<bool>,
    /// When the claude.ai sign-in the agents use ends (spec 42.9); absent
    /// for other credentials, before Claude Code 2.1.318 or with no date.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub claude_sign_in_ends: Option<SignInEnds>,
    /// The bots' environment has an `ANTHROPIC_API_KEY`, which Claude Code
    /// uses instead of the Claude account (spec 7.4). Only whether it is
    /// there: never its value.
    #[serde(default)]
    pub api_key_in_env: bool,
    /// Who the owner is, for the account area of the app.
    pub account: OwnerAccount,
    pub deliveries: DeliveryBacklog,
    /// The Claude account's usage as last reported; `null` before any turn.
    pub usage: Option<AccountUsage>,
    /// The engines a bot may be made for: the ones the owner switched on
    /// (spec 30.6).
    pub enabled_agents: Vec<AgentKind>,
    /// What was found of each engine on this computer, on or off
    /// (spec 30.6). Claude Code has its own fields above too.
    pub agent_checks: Vec<AgentCheck>,
    /// The account usage of the agents other than Claude Code, as each last
    /// reported it (spec 30); `usage` above is Claude's.
    pub agent_usage: Vec<AgentUsage>,
    /// The daemon runs on a server, with nobody at its screen (spec 42):
    /// what needs one (Desktop Use, a login window, the owner's Chrome,
    /// keeping the computer awake) is not there.
    #[serde(default)]
    pub server: bool,
}

/// The usage of an agent's account, with the plan it is on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentUsage {
    pub agent: AgentKind,
    /// The plan the agent names (`free`, `plus`...); `null` when it does not.
    pub plan: Option<String>,
    pub usage: AccountUsage,
}

/// What looking for an engine's program found. One that is off and that no
/// agent runs on is only looked for, never run: it has no `version`, no
/// `needs` and no `signed_in` (spec 30.6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentCheck {
    pub agent: AgentKind,
    /// What `--version` said; `null` when the program was not found or did
    /// not answer.
    pub version: Option<String>,
    /// The program Botloft would run for it; `null` when none was found.
    pub path: Option<String>,
    /// Botloft can keep this program up to date (spec 53.8): Codex, when it
    /// is the one OpenAI's own installer put there.
    #[serde(default)]
    pub updatable: bool,
    /// The oldest version Botloft works with, when the one found is older.
    #[serde(default)]
    pub needs: Option<String>,
    /// Whether someone is signed in to it; `null` until it is known.
    #[serde(default)]
    pub signed_in: Option<bool>,
    /// Why there is no program to run, as Botloft says it to someone
    /// technical. With no `path`, no `version` and none of this, it is still
    /// being looked for.
    #[serde(default)]
    pub error: Option<String>,
}

/// The program of an agent, set by the owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentsSetPathParams {
    pub agent: AgentKind,
    /// The executable; empty goes back to looking for it.
    pub path: String,
}

/// The owner, as the app shows them in its account area (spec 15.1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct OwnerAccount {
    /// The Windows account's display name, or the user name without one.
    pub name: String,
    /// The Claude account Claude Code is signed in to; `null` when signed out
    /// or not checked yet.
    pub claude: Option<ClaudeAccount>,
}

/// The two end dates of a claude.ai sign-in, as `claude auth status --text`
/// gives them (spec 42.9): sign in again before `from`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SignInEnds {
    /// The earlier end, Unix ms (its day at midnight UTC); the time of the
    /// check when it may end any day now.
    pub from: i64,
    /// The later end, Unix ms.
    pub by: i64,
}

/// What `claude auth status` says about the account (spec 7.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ClaudeAccount {
    pub email: Option<String>,
    /// As Claude Code says it: `max`, `pro`, `team`, `enterprise`...
    pub plan: Option<String>,
    pub organization: Option<String>,
}

/// The account's usage, from Claude Code's `rate_limit_event` (spec 8.1).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AccountUsage {
    /// As Claude Code says it: `allowed`, `allowed_warning`, `rejected`...
    pub status: String,
    /// Unix time in milliseconds when the current limit resets.
    pub resets_at: Option<i64>,
    pub windows: Vec<UsageWindow>,
    /// Unix time in milliseconds.
    pub observed_at: i64,
    /// The account went past the plan's limit and runs on its paid extra
    /// usage: a `rejected` status then does not stop the agents.
    #[serde(default)]
    pub extra_usage: bool,
    /// The windows were read from the owner's Claude account (spec 8.13),
    /// not from what the agents' Claude Code reported.
    #[serde(default)]
    pub from_account: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct UsageWindow {
    /// `five_hour`, `seven_day`...
    pub name: String,
    /// Share used, 0 to 1.
    pub utilization: f64,
    /// Unix time in milliseconds.
    pub resets_at: Option<i64>,
    /// The model a window of its own is for, as the account names it
    /// ("Fable"); absent for the window of every model (spec 8.13).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub model: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsCreateParams {
    pub name: String,
    /// Absolute path of the folder the crew works in; the crew's `shared`
    /// folder when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub work_folder: Option<String>,
    /// The chief, created with the crew (spec 10.2).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub lead: Option<NewLead>,
    /// Starts the crew with every bot in automatic mode; off when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub auto_mode: Option<bool>,
}

/// The bot that leads a new crew. The app writes its name and role in the
/// owner's language; the instructions carry the crew's goal.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct NewLead {
    pub name: String,
    pub role: String,
    pub instructions: String,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub model: Option<BotModel>,
    /// The engine it runs on; the owner's for new agents when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub agent: Option<AgentKind>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetLeadParams {
    pub crew_id: CrewId,
    /// `null` leaves the crew without a chief.
    pub bot_id: Option<BotId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetWorkFolderParams {
    pub crew_id: CrewId,
    /// `null` goes back to the crew's `shared` folder.
    pub work_folder: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsRenameParams {
    pub crew_id: CrewId,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetColorParams {
    pub crew_id: CrewId,
    /// `#RRGGBB`; `null` clears the color.
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetPausedParams {
    pub crew_id: CrewId,
    pub paused: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetAutoModeParams {
    pub crew_id: CrewId,
    pub enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewIdParams {
    pub crew_id: CrewId,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsListParams {
    /// Only bots of this crew; every active bot when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub crew_id: Option<CrewId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsCreateParams {
    /// The crew it joins; absent, a new assistant with a crew of its own
    /// (spec 46.3).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub crew_id: Option<CrewId>,
    pub name: String,
    pub role: String,
    pub instructions: String,
    /// Avatar color `#RRGGBB`; the next palette color when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub color: Option<String>,
    /// The toy's shape; the one its role says when absent (spec 44.2).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub shape: Option<BotShape>,
    /// The account's default when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub model: Option<BotModel>,
    /// `claude` when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub agent: Option<AgentKind>,
    /// `true` makes it the crew's chief from its first start; the chief
    /// before it, if any, stops leading (spec 10.2).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub lead: Option<bool>,
}

/// Fields left out stay unchanged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsUpdateParams {
    pub bot_id: BotId,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub name: Option<String>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub role: Option<String>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub instructions: Option<String>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub color: Option<String>,
    /// For a bot not on Claude Code; replaces the whole list.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub allowed_commands: Option<Vec<String>>,
    /// Show the plan before a long task (spec 10.5).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub plan_first: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetPausedParams {
    pub bot_id: BotId,
    pub paused: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetPermissionModeParams {
    pub bot_id: BotId,
    pub mode: PermissionMode,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetModelParams {
    pub bot_id: BotId,
    pub model: BotModel,
}

/// Params of `bots.setAgentModel` (spec 30).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetAgentModelParams {
    pub bot_id: BotId,
    /// An id from `agents.models`; `null` goes back to the agent's default.
    pub model: Option<String>,
}

/// Params of `agents.models`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentsModelsParams {
    pub agent: AgentKind,
}

/// A model an agent offers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AgentModel {
    pub id: String,
    /// As the agent names it for people.
    pub name: String,
    /// What the engine says it is for, in its own words; most do not say.
    #[serde(default)]
    pub description: Option<String>,
    /// The efforts it takes, as the engine lists them; empty when it does
    /// not say, or when each effort is a model of its own (Antigravity).
    #[serde(default)]
    pub efforts: Vec<BotEffort>,
    /// The one it uses by itself.
    #[serde(default)]
    pub effort: Option<BotEffort>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotIdParams {
    pub bot_id: BotId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsRestartParams {
    pub bot_id: BotId,
    /// Start a new conversation instead of resuming the last one.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub fresh: Option<bool>,
    /// Restarts only this conversation, and `fresh` forgets only it; the
    /// main one when absent (spec 40.5).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub conversation_id: Option<crate::ids::ConversationId>,
}
