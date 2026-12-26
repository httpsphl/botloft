//! What the owner changes in the app's Settings and the daemon keeps in
//! `config.toml` (spec 6, 11.2).

use serde::{Deserialize, Serialize};

use super::AgentKind;

/// The daemon's part of the app's Settings.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Settings {
    /// Botloft starts when the owner signs in to Windows (spec 14). Off,
    /// the bots wait until the owner opens the app.
    pub start_with_windows: bool,
    /// The computer does not sleep while a bot works (spec 14).
    pub keep_awake: bool,
    /// How long a permission request waits for the owner before it is
    /// denied (spec 10.1).
    pub approval_wait_minutes: u32,
    /// Minutes idle before a bot's process stops until something comes
    /// for it (spec 7.7); 0 never.
    pub sleep_after_minutes: u32,
    /// The agent bots are made for when nothing says otherwise: new bots,
    /// the chief of a new crew, the bots of a template (spec 30).
    pub default_agent: AgentKind,
    /// The engines new bots may run on, one or more. Bots already on one
    /// that is off keep working (spec 30.6).
    pub engines: EnginesOn,
    /// The Maker builds its plans without the owner's card; each build can
    /// still be undone (spec 36.4).
    pub maker_builds_without_asking: bool,
    /// Days the chats, messages and routine runs are kept; 0 keeps them
    /// for good, which is the default (spec 12.1).
    pub history_days: u32,
    /// Most agents awake at once; 0 no limit, which is the default
    /// (spec 7.8, 42.4).
    pub max_running: u32,
    /// Botloft updates Claude Code once a day, so new models come by
    /// themselves (spec 53.6).
    #[serde(default = "on")]
    pub update_claude: bool,
    /// The same for a Codex that OpenAI's own installer put there, while an
    /// agent runs on it (spec 53.8).
    #[serde(default = "on")]
    pub update_codex: bool,
}

fn on() -> bool {
    true
}

/// Which engines the owner switched on (spec 30.6).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct EnginesOn {
    pub claude: bool,
    pub agy: bool,
    pub codex: bool,
}

impl EnginesOn {
    /// Every engine, in the order the app shows them.
    pub const ALL: [AgentKind; 3] = [AgentKind::Claude, AgentKind::Agy, AgentKind::Codex];

    pub const NONE: Self = Self {
        claude: false,
        agy: false,
        codex: false,
    };

    pub fn has(self, kind: AgentKind) -> bool {
        match kind {
            AgentKind::Claude => self.claude,
            AgentKind::Agy => self.agy,
            AgentKind::Codex => self.codex,
        }
    }

    #[must_use]
    pub fn with(mut self, kind: AgentKind) -> Self {
        match kind {
            AgentKind::Claude => self.claude = true,
            AgentKind::Agy => self.agy = true,
            AgentKind::Codex => self.codex = true,
        }
        self
    }

    pub fn kinds(self) -> impl Iterator<Item = AgentKind> {
        Self::ALL.into_iter().filter(move |kind| self.has(*kind))
    }
}

impl Default for EnginesOn {
    /// What a new Botloft starts with.
    fn default() -> Self {
        Self::NONE.with(AgentKind::Claude)
    }
}

/// The settings to change; the ones left out stay as they are.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SettingsUpdateParams {
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub start_with_windows: Option<bool>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub keep_awake: Option<bool>,
    /// From 1 to [`APPROVAL_WAIT_MAX_MINUTES`].
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub approval_wait_minutes: Option<u32>,
    /// From 0 (never) to [`SLEEP_AFTER_MAX_MINUTES`].
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub sleep_after_minutes: Option<u32>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub default_agent: Option<AgentKind>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    /// All of them at once; at least one on.
    pub engines: Option<EnginesOn>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub maker_builds_without_asking: Option<bool>,
    /// From 0 (for good) to [`HISTORY_MAX_DAYS`].
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub history_days: Option<u32>,
    /// From 0 (no limit) to [`MAX_RUNNING_MAX`](super::MAX_RUNNING_MAX).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub max_running: Option<u32>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub update_claude: Option<bool>,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub update_codex: Option<bool>,
}

/// What the owner wrote for every agent to follow, in Settings (spec 7.10):
/// the result of `instructions.get` and `instructions.set`, and what
/// `instructions.set` takes. Empty when there are none.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct OwnerInstructions {
    pub text: String,
}

/// The longest a permission request may wait for the owner: a day.
pub const APPROVAL_WAIT_MAX_MINUTES: u32 = 24 * 60;

/// The longest a bot may stay idle before it sleeps: a day.
pub const SLEEP_AFTER_MAX_MINUTES: u32 = 24 * 60;

/// The most days of history the owner can choose to keep: ten years. More
/// is the same as keeping it for good.
pub const HISTORY_MAX_DAYS: u32 = 3650;
