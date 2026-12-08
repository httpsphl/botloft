//! What the phone makes with the PIN's powers (spec 28.19, 28.5): an agent
//! and a routine, the same as the app's `bots.create` and
//! `routines.create`. Both are answered with `chat.acted`.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, CrewId};
use crate::protocol::{BotShape, Schedule};

/// `agent.create`: a new agent in a crew, or an assistant with a crew of its
/// own when `crewId` is absent (spec 46.3). The answer's `botId` is the new
/// agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneNewAgent {
    pub client_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub crew_id: Option<CrewId>,
    pub name: String,
    pub role: String,
    pub instructions: String,
    /// `#RRGGBB`; the palette's next color when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub color: Option<String>,
    /// The toy's shape; the one its role says when absent (spec 44.2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub shape: Option<BotShape>,
}

/// `routine.create`: a routine for an agent, in the owner's time zone as the
/// computer knows it (spec 20.2). A wait is not made this way (20.14).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneNewRoutine {
    pub client_id: String,
    pub bot_id: BotId,
    pub name: String,
    pub prompt: String,
    pub schedule: Schedule,
}
