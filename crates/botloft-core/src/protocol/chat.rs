//! A bot's chat (spec 8) and the approvals shown in it (spec 10.1).

use serde::{Deserialize, Serialize};

use super::{AllowScope, ApprovalOrigin, CardItem, Message, Question, TokenUsage};
use crate::ids::{ApprovalId, BotId, ChatItemId, ConversationId, RoutineId};

text_enum!(
    /// Where a tool call the bot made stands.
    ToolStatus, "tool status" {
        Running => "running",
        Done => "done",
        Failed => "failed",
    }
);

text_enum!(
    ApprovalStatus, "approval status" {
        /// Waiting for the owner.
        Pending => "pending",
        Allowed => "allowed",
        Denied => "denied",
        /// Nobody answered in time, or the bot's process ended first.
        Expired => "expired",
    }
);

text_enum!(
    NoticeLevel, "notice level" {
        Info => "info",
        Warning => "warning",
        Error => "error",
    }
);

text_enum!(
    /// What a notice is about, so the app can say it in the owner's language.
    NoticeCode, "notice code" {
        /// Claude Code is not signed in or the account cannot be used.
        SignedOut => "signed_out",
        /// Claude Code used an `ANTHROPIC_API_KEY` from the owner's
        /// environment instead of the Claude account, and the key failed.
        ApiKeyFailed => "api_key_failed",
        /// The account reached its usage limit.
        UsageLimit => "usage_limit",
        /// The turn failed; `text` holds Claude Code's detail or error code.
        TurnFailed => "turn_failed",
        /// The bot's model does not exist or the account cannot use it.
        ModelUnavailable => "model_unavailable",
        /// The conversation was compacted because the owner asked.
        Compacted => "compacted",
        /// Claude Code compacted the conversation by itself: it was full.
        AutoCompacted => "auto_compacted",
        /// The conversation could not be compacted; `text` holds the detail.
        CompactFailed => "compact_failed",
        /// The owner started a new conversation: what came before is not
        /// remembered.
        FreshStart => "fresh_start",
        /// The agent goes on with this conversation on another engine: the
        /// end of the talk goes with it (spec 30.5). `text` is its name.
        EngineChanged => "engine_changed",
        /// The turn printed nothing for half an hour and Botloft stopped
        /// it (spec 7.9).
        StuckTurn => "stuck_turn",
        /// The main assistant's welcome, where the owner chooses what to
        /// call it (spec 49.2); the app draws it.
        Welcome => "welcome",
        /// The agent could not be started, or its process ends right after
        /// it starts (spec 7.3); `text` says why, in a whole sentence.
        StartFailed => "start_failed",
        /// The engine of an agent that is not on Claude Code is not signed
        /// in (spec 30.3).
        EngineSignedOut => "engine_signed_out",
        /// That engine's account reached its usage limit.
        EngineLimit => "engine_limit",
    }
);

text_enum!(
    /// What the conversation-list line shows; the app words it.
    ActivityKind, "activity kind" {
        /// The owner's message; `text` is its body.
        Owner => "owner",
        /// A message from another bot or the daemon; `text` is its body.
        Message => "message",
        Reply => "reply",
        /// `text` is the tool and its summary.
        Tool => "tool",
        /// A permission request; `text` is what it is about and `status`
        /// how it stands.
        Approval => "approval",
        /// A question for the owner (spec 23); `text` is the question.
        Question => "question",
        /// A note for the owner (spec 23.10); `text` is the note.
        Note => "note",
        /// A card the bot shows (spec 8.11); `text` is its title.
        Card => "card",
        Notice => "notice",
    }
);

/// One entry of a bot's chat.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChatItem {
    pub id: ChatItemId,
    pub bot_id: BotId,
    /// The conversation of the bot it belongs to (spec 40).
    pub conversation_id: ConversationId,
    pub body: ChatBody,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// Unix time in milliseconds; changes when a tool ends or an approval is
    /// answered.
    pub updated_at: i64,
}

/// What a chat item holds, by `kind`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ChatBody {
    /// A message to the bot: from the owner, another bot or the daemon.
    Inbound(InboundItem),
    /// Text the bot wrote, markdown.
    Reply(ReplyItem),
    Tool(ToolItem),
    Approval(ApprovalItem),
    /// A question for the owner (spec 23.4).
    Question(QuestionItem),
    /// The end of a turn.
    Turn(TurnItem),
    Notice(NoticeItem),
    /// The bot asks the owner for a key (spec 32.5); the item's id is the
    /// request's.
    KeyRequest(KeyRequestItem),
    /// A card the bot shows (spec 8.11); the item's id is the card's.
    Card(CardItem),
}

text_enum!(
    /// Where a request for a key stands (spec 32.5).
    KeyRequestStatus, "key request status" {
        Open => "open",
        Saved => "saved",
        Dismissed => "dismissed",
    }
);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct KeyRequestItem {
    /// The key's name, as in spec 32.3.
    pub name: String,
    /// What the bot needs it for, in its own words.
    pub why: String,
    pub status: KeyRequestStatus,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct InboundItem {
    pub message: Message,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ReplyItem {
    pub text: String,
    /// A routine of the agent wrote it in Claude's own cloud (spec 54.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub cloud: Option<CloudReply>,
}

/// Where a result that came from Claude's cloud was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudReply {
    pub routine_id: RoutineId,
    /// The routine's name then.
    pub routine: String,
    /// The task's page at claude.ai.
    pub url: String,
    /// When it ran, Unix ms.
    pub ran_at: i64,
    /// The result was longer than what came.
    pub cut: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ToolItem {
    pub tool_use_id: String,
    pub name: String,
    /// One line about what the call does, e.g. the command or the file.
    pub summary: String,
    /// What the bot says a command is for, in its own words (spec 10.1);
    /// absent when it said nothing, for other tools and for older items.
    #[serde(default)]
    pub explanation: Option<String>,
    /// The call's input as JSON, cut at 4 KB.
    pub input: String,
    pub status: ToolStatus,
    /// The start of what the tool returned, cut at 8 KB.
    pub output: Option<String>,
    /// The full path of the file a `Write`/`Edit`/`NotebookEdit` call
    /// changes; absent for other tools and for items stored before it existed.
    #[serde(default)]
    pub file: Option<String>,
    /// The lines a `Write`, `Edit` or `MultiEdit` call adds and removes,
    /// counted from its whole input; absent for other tools, when the input
    /// has no texts to count and for older items (spec 8.2).
    #[serde(default)]
    pub lines: Option<EditLines>,
    /// How long the call holds the turn, in milliseconds, when it is a
    /// command that only waits (a `sleep`): the chat says so and counts
    /// down (spec 7.11). Absent for any other call, for a wait sent to the
    /// background and for older items.
    #[serde(default)]
    pub wait_ms: Option<u64>,
}

/// How many lines an edit adds and removes (spec 8.2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct EditLines {
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApprovalItem {
    pub approval_id: ApprovalId,
    pub tool_name: String,
    pub summary: String,
    /// What the bot says the command is for, as in `ToolItem`. The bot
    /// wrote it: it goes before the command, never in its place. Kept only
    /// here, not in the `Approval`.
    #[serde(default)]
    pub explanation: Option<String>,
    pub input: String,
    pub status: ApprovalStatus,
    /// What the owner wrote with a denial.
    pub note: Option<String>,
    /// What "Allow always" would cover (spec 10.1); `null` when the
    /// request cannot be allowed for good. Kept only here, like the
    /// explanation.
    #[serde(default)]
    pub always: Option<AllowScope>,
    /// Allowed only for the bot's turn, not saved (spec 24.2, 21.5).
    /// Kept only here, like the explanation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub once: Option<bool>,
    /// The message the bot was working on when it asked (spec 10.7);
    /// absent when there was none and on older items. Kept only here, like
    /// the explanation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub origin: Option<ApprovalOrigin>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct QuestionItem {
    pub question: Question,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TurnItem {
    pub duration_ms: u64,
    /// Tokens the turn used (spec 8.7); `null` when Claude Code did not say
    /// and on turns stored before it was kept.
    #[serde(default)]
    pub tokens: Option<TokenUsage>,
    /// What the turn would cost at API list prices, in millionths of a US
    /// dollar (spec 8.7); `null` when the engine does not say and on turns
    /// stored before it was kept.
    #[serde(default)]
    pub cost_micros: Option<u64>,
    /// Why the turn failed, e.g. `rate_limit`; `null` when it worked and
    /// when the owner stopped it.
    pub error: Option<String>,
    /// The owner stopped the turn (`bots.interrupt`, spec 8.2); `false` on
    /// turns stored before it was kept.
    #[serde(default)]
    pub stopped: bool,
    /// Botloft stopped it, not the owner: it printed nothing for half an
    /// hour (spec 7.9). `stopped` is true too.
    #[serde(default)]
    pub quiet: bool,
    /// The agent's list of steps as the turn left it, when the turn changed
    /// it (spec 45.2); empty when the turn emptied it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub todos: Option<Vec<super::TodoItem>>,
    /// The Claude Code session the turn ran in, kept with `todos` only: the
    /// daemon brings the list back after a restart when the conversation
    /// still resumes this session (spec 45.3). Not for the app.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(skip))]
    pub session: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct NoticeItem {
    pub level: NoticeLevel,
    /// Absent on notices stored before codes existed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub code: Option<NoticeCode>,
    /// English text, or the detail for [`NoticeCode::TurnFailed`].
    pub text: String,
}

/// A permission request (spec 10.1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Approval {
    pub id: ApprovalId,
    pub bot_id: BotId,
    pub tool_name: String,
    pub summary: String,
    pub input: String,
    pub status: ApprovalStatus,
    pub note: Option<String>,
    /// Unix time in milliseconds.
    pub created_at: i64,
    /// Unix time in milliseconds; `null` while pending.
    pub answered_at: Option<i64>,
}

/// Params of the `chat.item` notification: an item that is new or changed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChatItemChanged {
    pub item: ChatItem,
    /// The bot's new conversation-list line; `null` when it did not change.
    pub activity: Option<Activity>,
}

/// Text the bot is writing right now, in order (spec 8.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChatDelta {
    pub bot_id: BotId,
    pub conversation_id: ConversationId,
    pub text: String,
}

/// Newest first. Page back with `before` set to the oldest id received.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChatHistoryParams {
    pub bot_id: BotId,
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub before: Option<ChatItemId>,
    /// 1 to 200; 50 when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub limit: Option<u32>,
    /// Instead of a page: every item from this one to the newest, up to
    /// 1,000 newest, to open the chat at a search result (spec 8.8).
    /// Not with `before` or `limit`.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub until: Option<ChatItemId>,
    /// The conversation to read; the main one when absent (spec 40.5).
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub conversation_id: Option<ConversationId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApprovalsAnswerParams {
    pub approval_id: ApprovalId,
    pub allow: bool,
    /// Passed to the bot with a denial.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub note: Option<String>,
    /// A bot or routine suggestion as the owner changed it before allowing
    /// it, in the JSON of the tool's input (spec 10.2, 20.12). Ignored for
    /// other requests.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub input: Option<String>,
    /// With `allow`, the bot no longer asks for what the request's
    /// `always` covers (spec 10.1). Ignored for a request without one.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub always: Option<bool>,
    /// With `allow`, a request for an app on the desktop or a site in the
    /// browser holds only until the bot's turn ends, and nothing is saved
    /// (spec 24.2, 21.5). Ignored for other requests.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub once: Option<bool>,
}

/// The last thing in a bot's chat, for the conversation list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Activity {
    pub kind: ActivityKind,
    /// One line, at most 120 characters, without wording of its own: for
    /// a tool or a request, what it is about.
    pub text: String,
    /// The tool, for a tool call or a request: the app names it.
    #[serde(default)]
    pub tool: Option<String>,
    /// How a permission request stands: only a `pending` one still waits
    /// for the owner. Absent for everything else.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub status: Option<ApprovalStatus>,
    /// What a notice is about, for the app's own words as in the chat;
    /// `text` is then what the notice's is. Absent for everything else and
    /// for notices without one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub code: Option<NoticeCode>,
    /// Unix time in milliseconds.
    pub at: i64,
}

#[cfg(test)]
#[path = "chat_tests.rs"]
mod tests;
