//! What a bot was working on when it asked the owner (spec 10.7).

use serde::{Deserialize, Serialize};

use crate::ids::MessageId;

/// Longest text of an origin, in characters.
pub const ORIGIN_TEXT_MAX: usize = 300;

text_enum!(
    /// Who sent the message a bot was working on when it asked.
    OriginFrom, "origin" {
        /// The owner, also when answering the bot's question.
        Owner => "owner",
        /// Another bot's note.
        Note => "note",
        /// Another bot's task.
        Task => "task",
        /// Another bot's result of a task.
        Result => "result",
        Routine => "routine",
        /// A notice of Botloft itself.
        Botloft => "botloft",
    }
);

/// The message a bot's conversation took up last when the bot asked: the
/// daemon finds it, the model does not write it (spec 10.7).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApprovalOrigin {
    pub from: OriginFrom,
    /// The bot's or routine's name as it was; absent for the owner and
    /// Botloft, and when the bot or routine is gone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub name: Option<String>,
    /// The message's words on one line, up to [`ORIGIN_TEXT_MAX`]
    /// characters; absent for a notice of Botloft and a message of
    /// attachments alone.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub text: Option<String>,
    pub message_id: MessageId,
}
