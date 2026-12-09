//! Searching the chats from the phone (spec 28.18): what each hit carries,
//! light enough for a page of them in one sealed message, and how far back
//! the phone opens a chat at a hit.

use serde::{Deserialize, Serialize};

use super::SenderKind;
use crate::ids::{BotId, ChatItemId, ConversationId};

/// Hits in a page of the phone's search.
pub const PHONE_HITS_PAGE: u32 = 20;
/// The most bytes of a hit's snippet.
pub const PHONE_SNIPPET_MAX: usize = 400;
/// The most items the phone gets when it opens a chat at a hit: from the
/// hit to the newest. A hit further back opens at the newest.
pub const PHONE_UNTIL_MAX: u32 = 200;

/// A chat item with every searched word, as the phone shows it. The agent's
/// name, color and crew come from its line (28.12).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneHit {
    pub item_id: ChatItemId,
    pub bot_id: BotId,
    /// The agent's conversation it is in (spec 40); absent for its main one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub conversation_id: Option<ConversationId>,
    /// That conversation's title, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub conversation_title: Option<String>,
    pub at: i64,
    /// Who sent a message the agent got; absent for what the agent wrote.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub from: Option<SenderKind>,
    /// The agent that sent it, for `from: bot`; absent when it is gone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub from_name: Option<String>,
    /// A few words around the match, each matched word between `\u0002`
    /// and `\u0003` (spec 8.8), cut at [`PHONE_SNIPPET_MAX`] bytes.
    pub snippet: String,
}

/// A part of a page of hits, newest first: the answer to `search`. `done`
/// on the last part, `more` when older hits are left; `reason` when the
/// search did not run (`invalid`, `rate_limited` or `failed`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneFound {
    pub req: u32,
    pub hits: Vec<PhoneHit>,
    pub more: bool,
    pub done: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub reason: Option<String>,
}
