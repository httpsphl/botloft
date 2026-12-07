//! What a conversation holds on the phone (spec 28.12).

use serde::{Deserialize, Serialize};

use crate::ids::{ApprovalId, ChatItemId, QuestionId};
use crate::protocol::{ApprovalStatus, NoticeCode, NoticeLevel, PhoneDocument, QuestionStatus};

/// One thing in a conversation, as the phone shows it (spec 28.12): the
/// text, and never the output of a tool.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum PhoneItem {
    /// The owner wrote it, with the names of the files that went with it.
    You {
        id: ChatItemId,
        at: i64,
        text: String,
        cut: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        files: Option<Vec<String>>,
    },
    /// Another bot, a routine or the daemon wrote it to this bot; `from` is
    /// the name.
    BotMessage {
        id: ChatItemId,
        at: i64,
        from: String,
        text: String,
        cut: bool,
    },
    /// The bot wrote it, markdown. A document (spec 48.4) also says what
    /// it is, for the phone to show it as one; `text` still starts with the
    /// title and the summary, for a phone that does not know documents.
    Reply {
        id: ChatItemId,
        at: i64,
        text: String,
        cut: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        document: Option<PhoneDocument>,
    },
    Tool {
        id: ChatItemId,
        at: i64,
        summary: String,
    },
    Approval {
        id: ChatItemId,
        at: i64,
        approval_id: ApprovalId,
        summary: String,
        status: ApprovalStatus,
    },
    Question {
        id: ChatItemId,
        at: i64,
        question_id: QuestionId,
        /// A note the bot left (spec 23.10), not a question.
        #[serde(default)]
        note: bool,
        text: String,
        status: QuestionStatus,
    },
    /// A turn that failed.
    Failed {
        id: ChatItemId,
        at: i64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        error: Option<String>,
    },
    Notice {
        id: ChatItemId,
        at: i64,
        level: NoticeLevel,
        /// What it is about, for the phone's own words (spec 49.2); absent
        /// from a computer older than that.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        code: Option<NoticeCode>,
        text: String,
    },
}
