//! What the phone sends the computer, sealed (spec 28.3); the answers are
//! in `mobile.rs`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::ids::{
    ApprovalId, BotId, ChatItemId, ConversationId, PostId, QuestionId, RoutineId, TrackerId,
};
use crate::protocol::{
    BotEffort, BotModel, PermissionMode, PhoneFile, PhoneFileRef, PhoneNewAgent, PhoneNewRoutine,
    PhoneRunsOn, PhoneTrackerAct, PostAct,
};

/// What the phone sends the computer, sealed (spec 28.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all_fields = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum FromPhone {
    /// Asks for the `snapshot`.
    /// What the page can use and whether its PIN is on (spec 28.3), sent
    /// before `sync` whenever the phone connects, the computer comes back
    /// or the PIN changes. A cap the computer does not know is ignored.
    #[serde(rename = "hello")]
    Hello { caps: Vec<String>, pin: bool },
    #[serde(rename = "sync")]
    Sync,
    #[serde(rename = "approval.answer")]
    ApprovalAnswer {
        approval_id: ApprovalId,
        allow: bool,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        note: Option<String>,
        /// With `allow`, for good: only a phone with its powers on (28.5).
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        #[cfg_attr(test, ts(as = "Option<bool>", optional))]
        always: bool,
        /// With `allow`, only for the agent's turn (spec 24.2, 21.5).
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        #[cfg_attr(test, ts(as = "Option<bool>", optional))]
        once: bool,
    },
    #[serde(rename = "question.answer")]
    QuestionAnswer {
        question_id: QuestionId,
        answer: String,
    },
    #[serde(rename = "question.dismiss")]
    QuestionDismiss { question_id: QuestionId },
    /// The name chosen in the main assistant's welcome (spec 49.2).
    #[serde(rename = "assistants.meet")]
    Meet {
        bot_id: BotId,
        name: String,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        language: Option<String>,
    },
    /// Asks for the list of conversations (spec 28.12).
    #[serde(rename = "chats")]
    Chats,
    /// A page of a conversation: the newest, those before `before` or,
    /// for a computer with `search`, from `until` to the newest (28.18).
    #[serde(rename = "history")]
    History {
        req: u32,
        bot_id: BotId,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        before: Option<ChatItemId>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        until: Option<ChatItemId>,
        /// The conversation (spec 40); the main one when there is none.
        /// For a computer with `conversations`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The owner writes to a bot, maybe with files (spec 28.14).
    #[serde(rename = "send")]
    Send {
        client_id: String,
        bot_id: BotId,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        files: Option<Vec<PhoneFile>>,
        /// A reply of the bot, or a message it got, that this answers
        /// (9.3); for a computer with `reactions`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        reply_to: Option<ChatItemId>,
        /// The conversation (spec 40); the main one when there is none.
        /// For a computer with `conversations`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// Which conversation is open, if any.
    #[serde(rename = "watch")]
    Watch {
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        bot_id: Option<BotId>,
        /// The conversation (spec 40); the main one when there is none.
        /// For a computer with `conversations`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// Asks for the Home (28.15); the day starts at `since`, the phone's
    /// midnight.
    #[serde(rename = "home")]
    Home { since: i64 },
    /// Runs one of the owner's shortcuts.
    #[serde(rename = "routine.run")]
    RoutineRun {
        client_id: String,
        routine_id: RoutineId,
    },
    /// Asks for what an agent follows (spec 49.6).
    #[serde(rename = "main.trackers")]
    Trackers { bot_id: BotId },
    /// Asks for the newest of what a followed thing's checks found.
    #[serde(rename = "main.updates")]
    TrackerUpdates { tracker_id: TrackerId },
    /// Checks now, pauses, resumes, or marks a followed thing as seen.
    #[serde(rename = "main.tracker")]
    TrackerAct {
        client_id: String,
        tracker_id: TrackerId,
        action: PhoneTrackerAct,
    },
    /// Asks for a page of an agent's news: the newest, or those before
    /// `before`.
    #[serde(rename = "main.posts")]
    Posts {
        bot_id: BotId,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        before: Option<PostId>,
    },
    /// Likes, unlikes or takes a news item off the list.
    #[serde(rename = "main.post")]
    PostAct {
        client_id: String,
        post_id: PostId,
        action: PostAct,
    },
    /// Marks every news item of the agent as read.
    #[serde(rename = "main.read")]
    PostsRead { bot_id: BotId },
    /// Asks for a tool call's input and what it returned (spec 28.12).
    #[serde(rename = "tool.detail")]
    ToolDetail { req: u32, item_id: ChatItemId },
    /// Stops what the agent is doing in a conversation (spec 9.2).
    #[serde(rename = "stop")]
    Stop {
        client_id: String,
        bot_id: BotId,
        /// The conversation (spec 40); the main one when there is none.
        /// For a computer with `conversations`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        conversation_id: Option<ConversationId>,
    },
    /// The agent's open conversations (spec 40), for a computer with
    /// `conversations`.
    #[serde(rename = "conversations")]
    Conversations { req: u32, bot_id: BotId },
    /// A new conversation of the agent, asleep until its first message
    /// (40.1); `chat.acted` answers with its id.
    #[serde(rename = "conversation.new")]
    ConversationNew { client_id: String, bot_id: BotId },
    /// The owner's title for a conversation that is not the main one.
    #[serde(rename = "conversation.rename")]
    ConversationRename {
        client_id: String,
        conversation_id: ConversationId,
        title: String,
    },
    /// Archives a conversation that is not the main one (40.3).
    #[serde(rename = "conversation.archive")]
    ConversationArchive {
        client_id: String,
        conversation_id: ConversationId,
    },
    /// Asks for a file of a conversation (spec 28.14): its small picture
    /// (`thumb`), or the file itself.
    #[serde(rename = "file.get")]
    FileGet {
        req: u32,
        file: PhoneFileRef,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        thumb: Option<bool>,
    },
    /// Puts the owner's reaction on a reply of the bot (8.9), or takes it
    /// off with `null`; answered with `chat.acted`.
    #[serde(rename = "react")]
    React {
        client_id: String,
        bot_id: BotId,
        item_id: ChatItemId,
        emoji: Option<String>,
    },
    /// Presses a button of a card the agent showed, or sends its form
    /// (spec 8.11, 28.12), on the version the phone shows. The computer
    /// answers `chat.acted`; `changed` when that version moved on or
    /// already took an answer.
    #[serde(rename = "card.act")]
    CardAct {
        client_id: String,
        bot_id: BotId,
        item_id: ChatItemId,
        version: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        button: Option<String>,
        /// The form's values by field id: a check is "true" or "false".
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        form: Option<BTreeMap<String, String>>,
    },
    /// Makes an agent, only with the PIN's powers (spec 28.19).
    #[serde(rename = "agent.create")]
    AgentCreate(PhoneNewAgent),
    /// Makes a routine, only with the PIN's powers (spec 28.19).
    #[serde(rename = "routine.create")]
    RoutineCreate(PhoneNewRoutine),
    /// An agent's settings (spec 28.16), for a computer with `control`.
    #[serde(rename = "agent")]
    Agent { req: u32, bot_id: BotId },
    /// One change to an agent's settings: exactly one of `paused`, `model`,
    /// `effort`, `mode` and `runs_on` (spec 28.16); `mode` only with the
    /// PIN's powers (28.5). The computer answers `chat.acted`.
    #[serde(rename = "agent.set")]
    AgentSet {
        client_id: String,
        bot_id: BotId,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        paused: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        model: Option<BotModel>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        effort: Option<BotEffort>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        mode: Option<PermissionMode>,
        /// For a computer that sent the engines (`PhoneAgent::engines`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        runs_on: Option<PhoneRunsOn>,
    },
    /// The owner's routines (spec 28.17); the computer answers with
    /// `routines` parts.
    #[serde(rename = "routines")]
    Routines,
    /// What a routine asks and its last runs.
    #[serde(rename = "routine.detail")]
    RoutineDetail { req: u32, routine_id: RoutineId },
    /// Turns a routine on or off; the computer answers `chat.acted`.
    #[serde(rename = "routine.set")]
    RoutineSet {
        client_id: String,
        routine_id: RoutineId,
        enabled: bool,
    },
    /// Searches every chat (spec 28.18), newest first; `before` pages
    /// back. The computer answers `found`.
    #[serde(rename = "search")]
    Search {
        req: u32,
        query: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        before: Option<ChatItemId>,
    },
}
