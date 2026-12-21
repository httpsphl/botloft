//! The notes of a bot's memory, one by one (spec 8.14): what each says, who
//! said it, the message the bot was working on when it wrote it, and a way
//! for the owner to make it forget one. With the params of the `memory.*`
//! methods.

use serde::{Deserialize, Serialize};

use super::{ApprovalOrigin, VersionAuthor};
use crate::ids::BotId;

text_enum!(
    /// Who a note says it came from, as the memory's rules write it (8.12).
    NoteFrom, "note origin" {
        /// `owner`: the owner said it. Only these say what the owner wants.
        Owner => "owner",
        /// `me`: the bot found or decided it.
        Me => "me",
        /// `@handle`: another bot told it.
        Agent => "agent",
        /// `page`: a site, a file or a command's output.
        Page => "page",
        /// Any other word between the parentheses.
        Other => "other",
    }
);

/// Where the history says a note came in (spec 8.14): the version that
/// first had the line as it is now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct NoteCame {
    pub author: VersionAuthor,
    /// When that version was saved, Unix time in milliseconds.
    pub at: i64,
    /// For the bot's own version: the message it had taken up last by then.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub origin: Option<ApprovalOrigin>,
}

/// One note of the memory.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MemoryNote {
    /// The line as it is in the file, with no line break: what
    /// `memory.forget` looks for.
    pub line: String,
    /// The day it starts with, `YYYY-MM-DD`.
    pub day: String,
    /// The day it stops being true, `YYYY-MM-DD`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub until: Option<String>,
    pub from: NoteFrom,
    /// The bot that told it, without the `@`, for [`NoteFrom::Agent`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub handle: Option<String>,
    /// What the note says.
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub came: Option<NoteCame>,
}

/// What `memory.notes` and `memory.forget` answer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MemoryNotes {
    /// In the order of the file.
    pub notes: Vec<MemoryNote>,
    /// Lines with text that are not notes: headings, paragraphs.
    pub other_lines: u32,
    /// False when the file is too big to read or cannot be read.
    pub readable: bool,
}

/// Takes one note out of the bot's memory.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MemoryForgetParams {
    pub bot_id: BotId,
    /// [`MemoryNote::line`], as `memory.notes` gave it.
    pub line: String,
}
