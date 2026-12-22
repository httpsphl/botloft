//! An agent's settings as the phone changes them (spec 28.16): paused or
//! not, the model and effort it runs on, and, with the PIN's powers (28.5),
//! its permission mode.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;
use crate::protocol::{AgentKind, BotEffort, BotModel, ClaudeModel, ModelEffort, PermissionMode};

/// One agent's settings, for the sheet the phone opens from its chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneAgent {
    pub bot_id: BotId,
    /// The engine under it (spec 30): model and effort change from the
    /// phone only on Claude Code.
    pub agent: AgentKind,
    pub paused: bool,
    /// Its crew is paused: it stays stopped until the crew comes back,
    /// which only the computer does.
    pub crew_paused: bool,
    pub model: BotModel,
    /// The version `model` is held at (spec 53.4); absent from a computer
    /// older than that, or when `model` is a version itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub model_version: Option<String>,
    /// The models to choose from (spec 53.3); empty from an older computer
    /// or before the first reading.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(test, ts(as = "Option<Vec<ClaudeModel>>", optional))]
    pub models: Vec<ClaudeModel>,
    /// The model it runs on, as Claude Code names it ("claude-opus-5-5");
    /// absent until it has run.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub model_in_use: Option<String>,
    pub effort: BotEffort,
    /// The level its model uses by itself, `none` for a model without
    /// levels; absent until Claude Code said it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub effort_default: Option<ModelEffort>,
    /// How much it may do without asking (spec 7.4); absent from a
    /// computer older than the phone's powers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub mode: Option<PermissionMode>,
}
