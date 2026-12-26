//! Moving an agent between crews and the assistants (spec 46.8), and from
//! one engine to another (spec 30.5).

use serde::{Deserialize, Serialize};

use super::AgentKind;
use crate::ids::{BotId, CrewId};

/// `bots.move`: the agent goes into the crew `crewId`, or, with none, out
/// of its crew to the assistants, in a hidden crew of its own (spec 46.2).
/// Its folder moves with it, and it starts a new conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsMoveParams {
    pub bot_id: BotId,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub crew_id: Option<CrewId>,
}

/// `bots.setAgent`: the agent goes on with another engine, one that is
/// switched on (`SystemStatus.enabledAgents`). It keeps its folder, memory,
/// chat and routines, and starts new conversations: each engine keeps its
/// own. Its model is the new engine's own unless one is given.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetAgentParams {
    pub bot_id: BotId,
    pub agent: AgentKind,
    /// The model to go on with there: what `bots.setModel` takes on Claude
    /// Code, an id of `agents.models` on the others.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub model: Option<String>,
}
