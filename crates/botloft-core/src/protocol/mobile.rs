//! The phone (spec 28): the sealed messages that cross the relay between
//! the computer and the phone (28.3). The `mobile.*` methods the app calls
//! are in `mobile_pair.rs`; what the phone sends, in `from_phone.rs`; what
//! the messages carry, in `phone_lines.rs` and `phone_items.rs`.

use serde::{Deserialize, Serialize};

use crate::ids::{
    ApprovalId, BotId, ChatItemId, ConversationId, CrewId, PostId, QuestionId, RoutineId, TrackerId,
};
use crate::protocol::{
    AgentUsage, ApprovalCard, ApprovalStatus, BotState, ChatLine, DayActivity, PhoneAgent,
    PhoneConversation, PhoneCrew, PhoneFile, PhoneItem, PhoneRoutine, PhoneRoutineDetail,
    PhoneShortcut, Post, QuestionCard, QuestionStatus, TodoItem, Tracker, TrackerUpdate,
};

/// What the computer sends the phone, sealed (spec 28.3).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all_fields = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ToPhone {
    /// The answer to the phone's `hello` (spec 28.3): this computer's
    /// version and what it can do. It comes before the `snapshot` the
    /// phone asks next, so a `snapshot` with no `hello` before it is a
    /// computer older than the handshake, which can do none of it.
    #[serde(rename = "hello")]
    Hello { version: String, caps: Vec<String> },
    /// What is waiting right now: the answer to `sync`.
    #[serde(rename = "snapshot")]
    Snapshot {
        approvals: Vec<ApprovalCard>,
        questions: Vec<QuestionCard>,
    },
    #[serde(rename = "approval.open")]
    ApprovalOpen { card: ApprovalCard },
    /// It was answered (at the computer or here) or ran out.
    #[serde(rename = "approval.closed")]
    ApprovalClosed {
        approval_id: ApprovalId,
        status: ApprovalStatus,
    },
    #[serde(rename = "question.open")]
    QuestionOpen { card: QuestionCard },
    #[serde(rename = "question.closed")]
    QuestionClosed {
        question_id: QuestionId,
        status: QuestionStatus,
    },
    /// The list of conversations, in parts when it is long (spec 28.12).
    #[serde(rename = "chats")]
    Chats { bots: Vec<ChatLine>, first: bool },
    /// A crew's mark, one message each, after the list and when the crew
    /// changes (spec 43.6).
    #[serde(rename = "crew.mark")]
    CrewMark { crew: PhoneCrew },
    /// The crews as the owner arranged them (spec 15.1), after the marks and
    /// when the owner arranges them again.
    #[serde(rename = "crews.order")]
    CrewOrder { crew_ids: Vec<CrewId> },
    /// Which assistant is the main one (spec 49.1), after the order and
    /// when the owner chooses another; `null` for none.
    #[serde(rename = "assistants.main")]
    MainAssistant { bot_id: Option<BotId> },
    /// A part of a page of history, oldest first; `done` on the last part,
    /// `more` when there are older pages.
    #[serde(rename = "history")]
    History {
        req: u32,
        bot_id: BotId,
        items: Vec<PhoneItem>,
        more: bool,
        done: bool,
        /// The conversation it is of (spec 40); a computer older than
        /// `conversations` leaves it out, and then it is the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// What came of a `send`.
    #[serde(rename = "sent")]
    Sent {
        client_id: String,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reason: Option<String>,
    },
    /// A new or changed item of the open conversation.
    #[serde(rename = "item")]
    Item {
        bot_id: BotId,
        item: PhoneItem,
        /// The conversation it is of (spec 40); a computer older than
        /// `conversations` leaves it out, and then it is the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The whole reply the bot is writing now; empty when it is done.
    #[serde(rename = "live")]
    Live {
        bot_id: BotId,
        text: String,
        /// The conversation it is of (spec 40); a computer older than
        /// `conversations` leaves it out, and then it is the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The open conversation started or stopped working.
    #[serde(rename = "state")]
    State {
        bot_id: BotId,
        state: BotState,
        /// The conversation it is of (spec 40); a computer older than
        /// `conversations` leaves it out, and then it is the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The line of a bot in the list changed.
    #[serde(rename = "line")]
    Line { bot: ChatLine },
    /// The owner read the bot's chat on the computer, up to this reply.
    #[serde(rename = "read")]
    Read { bot_id: BotId, upto: i64 },
    /// The answer to `home` (28.15); `usage` only for a phone with `usage`.
    #[serde(rename = "home")]
    Home {
        shortcuts: Vec<PhoneShortcut>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        today: Option<DayActivity>,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[cfg_attr(test, ts(as = "Option<Vec<AgentUsage>>", optional))]
        usage: Vec<AgentUsage>,
    },
    /// What came of a `routine.run`.
    #[serde(rename = "ran")]
    Ran {
        client_id: String,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reason: Option<String>,
    },
    /// What the main assistant's agent follows (spec 49.6): the answer to
    /// `main.trackers`, as many as fit, those needing the owner first.
    #[serde(rename = "main.trackers")]
    Trackers {
        bot_id: BotId,
        trackers: Vec<Tracker>,
    },
    /// A followed thing changed; `archivedAt` set means it left the list.
    #[serde(rename = "main.tracker")]
    Tracker { tracker: Tracker },
    /// The newest of what a check found, as many as fit: the answer to
    /// `main.updates`.
    #[serde(rename = "main.updates")]
    TrackerUpdates {
        tracker_id: TrackerId,
        updates: Vec<TrackerUpdate>,
    },
    /// A page of news (49.5): the answer to `main.posts`. `more` says
    /// older ones are left to ask for, before the last one here.
    #[serde(rename = "main.posts")]
    Posts {
        bot_id: BotId,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        before: Option<PostId>,
        posts: Vec<Post>,
        more: bool,
    },
    /// A news item was written, rewritten, liked, read or taken off the list
    /// (`dismissedAt`).
    #[serde(rename = "main.post")]
    Post { post: Post },
    /// What came of a `main.tracker` or `main.post`.
    #[serde(rename = "main.acted")]
    Acted {
        client_id: String,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reason: Option<String>,
    },
    /// The input of a tool call and the start of what it returned, cut to
    /// fit (spec 28.12): the answer to `tool.detail`. `ok` is false for an
    /// item that is not a tool call of a conversation the phone sees.
    #[serde(rename = "tool.detail")]
    ToolDetail {
        req: u32,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        explanation: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        input: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        output: Option<String>,
        /// The input or the output was cut to fit.
        #[serde(default)]
        cut: bool,
    },
    /// The agent's list of steps in the open conversation, whole (spec
    /// 45.2); empty when it has none. For a phone with `todos` (28.3).
    #[serde(rename = "todos")]
    Todos {
        bot_id: BotId,
        todos: Vec<TodoItem>,
        /// The conversation it is of (spec 40); a computer older than
        /// `conversations` leaves it out, and then it is the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The owner's reaction on a reply in the open conversation changed,
    /// here or at the computer (8.9); `null` when it was taken off. For a
    /// phone with `reactions` (28.3).
    #[serde(rename = "reaction")]
    Reaction {
        bot_id: BotId,
        item_id: ChatItemId,
        emoji: Option<String>,
    },
    /// What came of something the owner did in a conversation: `stop`,
    /// `react` and the `conversation.*` messages.
    #[serde(rename = "chat.acted")]
    ChatActed {
        client_id: String,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reason: Option<String>,
        /// The conversation `conversation.new` made.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The answer to `conversations` (spec 40): the agent's open ones,
    /// the main one first and then the last used, as many as fit.
    /// `canCreate` when the agent may have one more (40.1).
    #[serde(rename = "conversations")]
    Conversations {
        req: u32,
        bot_id: BotId,
        conversations: Vec<PhoneConversation>,
        can_create: bool,
    },
    /// A conversation of the open chat's agent is new or changed; an
    /// archived one has `archivedAt`. For a phone with `conversations`.
    #[serde(rename = "conversation")]
    Conversation { conversation: PhoneConversation },
    /// The answer to `file.get` (spec 28.14): the small picture, or the
    /// file itself, sealed on the server for this phone.
    #[serde(rename = "file")]
    File {
        req: u32,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reason: Option<String>,
        /// A `data:` address, at most 320 px on its longer side.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        thumb: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        file: Option<PhoneFile>,
    },
    /// The answer to `agent` (spec 28.16); `null` for an agent that is
    /// archived or gone.
    #[serde(rename = "agent")]
    Agent { req: u32, agent: Option<PhoneAgent> },
    /// The owner's routines (spec 28.17), in parts; `first` starts the list.
    #[serde(rename = "routines")]
    Routines {
        routines: Vec<PhoneRoutine>,
        first: bool,
    },
    /// A routine began, changed or ran (with `routines`).
    #[serde(rename = "routine")]
    Routine { routine: PhoneRoutine },
    /// A routine was archived (with `routines`).
    #[serde(rename = "routine.gone")]
    RoutineGone { routine_id: RoutineId },
    /// The answer to `routine.detail`; `null` for one that is gone.
    #[serde(rename = "routine.detail")]
    RoutineDetail {
        req: u32,
        detail: Option<PhoneRoutineDetail>,
    },
}

#[cfg(test)]
#[path = "mobile_tests.rs"]
mod tests;
