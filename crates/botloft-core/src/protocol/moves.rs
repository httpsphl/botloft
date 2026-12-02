//! Moving an agent between crews and the assistants (spec 46.8).

use serde::{Deserialize, Serialize};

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
