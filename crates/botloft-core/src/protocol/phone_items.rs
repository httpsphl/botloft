//! What a conversation holds on the phone (spec 28.12).

use serde::{Deserialize, Serialize};

use crate::ids::{ApprovalId, ChatItemId, QuestionId};
use crate::protocol::{
    ApprovalStatus, CardButton, CardField, CloudReply, EditLines, MessageReply, NoticeCode,
    NoticeLevel, PhoneChatFile, QuestionStatus, TodoItem, ToolStatus,
};

/// What the owner can answer on a card an agent showed (spec 8.11,
/// 28.12): the buttons, the options to choose as buttons, and the form
/// of the version the phone shows, and the answer it took. A computer
/// older than that sends none, and the card is only read on the phone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneCardAct {
    pub version: u32,
    pub buttons: Vec<CardButton>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub form: Option<PhoneCardForm>,
    /// The owner's answer to this version; absent until they answer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub answered: Option<PhoneCardAnswered>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneCardForm {
    pub fields: Vec<CardField>,
    /// The send button's label; the page's own word when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub submit: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneCardAnswered {
    /// What the button pressed said; absent for the form.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub button: Option<String>,
    pub at: i64,
}

/// A document on the phone (spec 48.4): its kind, title and summary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneDocument {
    pub kind: super::DocumentKind,
    pub title: String,
    pub summary: String,
}

/// One thing in a conversation, as the phone shows it (spec 28.12): the
/// text, and a tool's output only when the phone asks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum PhoneItem {
    /// The owner wrote it, with the names of the files that went with it;
    /// `attachments` says how to ask for each (28.14), for a phone that can.
    /// `replyTo` is what in the chat it replied to (9.3), quoted.
    You {
        id: ChatItemId,
        at: i64,
        text: String,
        cut: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        files: Option<Vec<String>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        attachments: Option<Vec<PhoneChatFile>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reply_to: Option<MessageReply>,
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
    /// `reaction` is the owner's emoji on it (8.9), if any.
    Reply {
        id: ChatItemId,
        at: i64,
        text: String,
        cut: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        document: Option<PhoneDocument>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reaction: Option<String>,
        /// A card's buttons and form, to answer it from the phone.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        card: Option<PhoneCardAct>,
        /// It came from Claude's own cloud (spec 54.7).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        cloud: Option<CloudReply>,
    },
    /// A tool the agent used, on one line: its name and how it went, the
    /// file an edit changed and the lines it added and removed. Its input
    /// and what it returned come only when asked (`tool.detail`). A
    /// computer older than that sends only the summary.
    Tool {
        id: ChatItemId,
        at: i64,
        summary: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        status: Option<ToolStatus>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        file: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        lines: Option<EditLines>,
    },
    /// The end of a turn the owner (or Botloft, `quiet`) stopped, or that
    /// changed the agent's list of steps (spec 45.2), for a phone with
    /// `todos` (28.3). Other turns that worked are not shown.
    Turn {
        id: ChatItemId,
        at: i64,
        duration_ms: u64,
        stopped: bool,
        #[serde(default)]
        quiet: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        todos: Option<Vec<TodoItem>>,
    },
    /// Files the agent shared (`share_file`, spec 10), for a phone that
    /// said it can open them (28.3); any other gets the `tool` line.
    Files {
        id: ChatItemId,
        at: i64,
        files: Vec<PhoneChatFile>,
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
