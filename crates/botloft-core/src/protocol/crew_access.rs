//! What the owner let a bot, or a whole crew, reach in another crew for good
//! (spec 10.4): as the bot's details list it, and as the links of the
//! Connections page.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, CrewAccessId, CrewId};

/// One end of a link: a whole crew, with the agents that join it later, or
/// one agent, wherever it is.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum LinkEnd {
    Crew { crew_id: CrewId },
    Bot { bot_id: BotId },
}

/// A lasting link: what `from` may do with `to`. The other way round is a
/// link of its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewLink {
    pub id: CrewAccessId,
    pub from: LinkEnd,
    pub to: LinkEnd,
    /// Talking with its agents: roster, messages and tasks.
    pub talk: bool,
    /// Reading their files; true whenever `edit` is.
    pub read: bool,
    /// Changing and adding files.
    pub edit: bool,
    /// When the link was made, in Unix ms; changing what it allows keeps it.
    pub created_at: i64,
}

/// `links.set`: what `from` may do with `to` from now on. Nothing allowed
/// takes the link away.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LinksSetParams {
    pub from: LinkEnd,
    pub to: LinkEnd,
    pub talk: bool,
    pub read: bool,
    pub edit: bool,
}

/// One lasting access: the whole crew, or one bot of it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewAccess {
    pub id: CrewAccessId,
    /// The bot that may reach.
    pub bot_id: BotId,
    pub crew_id: CrewId,
    pub crew_name: String,
    /// One bot of the crew; `null` for the whole crew.
    pub target_bot_id: Option<BotId>,
    pub target_name: Option<String>,
    /// Talking with its bots: roster, messages and tasks.
    pub talk: bool,
    /// Reading their files; true whenever `edit` is.
    pub read: bool,
    /// Changing and adding files.
    pub edit: bool,
    /// Unix time in milliseconds.
    pub created_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewAccessListParams {
    pub bot_id: BotId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewAccessIdParams {
    pub access_id: CrewAccessId,
}
