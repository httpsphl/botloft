//! What the phone lists (spec 28.5 and 28.12): the cards waiting for the
//! owner, the conversations and the crews beside them.

use serde::{Deserialize, Serialize};

use crate::ids::{ApprovalId, BotId, ConversationId, CrewId, QuestionId};
use crate::protocol::{
    Activity, AllowScope, ApprovalOrigin, BotShape, BotState, Conversation, CrewIcon,
    LogoBackground, LogoTone, QuestionKind, Wear,
};

/// The biggest text of one chat item the phone gets, in bytes (spec 28.12).
pub const ITEM_TEXT_MAX: usize = 6 * 1024;
/// The biggest `text` a card carries, in bytes (spec 28.5).
pub const CARD_TEXT_MAX: usize = 8 * 1024;
/// The biggest `card` of a reply, in bytes of JSON (spec 28.12); a card
/// with more to answer is only read on the phone.
pub const CARD_ACT_MAX: usize = 6 * 1024;
/// The biggest sealed message either way, in bytes of JSON.
pub const SEALED_MAX: usize = 16 * 1024;

/// The bot that asks, as the phone shows it. The id lets the app's home
/// open the bot's chat (spec 15.1); the phone's chat list has it already.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardBot {
    pub id: BotId,
    pub name: String,
    pub color: String,
}

/// A request waiting for the owner, as the phone shows it (spec 28.5). It
/// carries what the owner needs to decide, and of the bot only who it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ApprovalCard {
    pub approval_id: ApprovalId,
    pub bot: CardBot,
    pub crew: String,
    /// Unix time in milliseconds.
    pub created_at: i64,
    pub tool_name: String,
    pub summary: String,
    /// What the bot says the command is for; the bot wrote it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub explanation: Option<String>,
    /// The command, the plan or the request, whole unless `cut`.
    pub text: String,
    /// `text` is not the whole request: the phone may only deny it.
    pub cut: bool,
    /// The request is of a kind that is answered at the computer: the phone
    /// may only deny it.
    pub at_computer: bool,
    /// Answered at the computer, but a phone with its powers on (28.5) may
    /// allow it; `at_computer` stays true for a page that does not know.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub with_pin: bool,
    /// What "Allow always" would cover (spec 10.1), for a phone with its
    /// powers on; absent when the request cannot be allowed for good.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub always: Option<AllowScope>,
    /// It may be allowed only for the agent's turn (spec 24.2, 21.5).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub once: bool,
    /// The message the agent was working on when it asked (spec 10.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub origin: Option<ApprovalOrigin>,
}

/// A question or a note waiting for the owner, as the phone shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct QuestionCard {
    pub question_id: QuestionId,
    pub bot: CardBot,
    pub crew: String,
    pub created_at: i64,
    /// A note asks nothing: the phone offers Seen instead of Dismiss.
    #[serde(default)]
    pub kind: QuestionKind,
    pub text: String,
    pub options: Vec<String>,
}

/// A bot in the phone's list of conversations (spec 28.12).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ChatLine {
    pub bot_id: BotId,
    pub name: String,
    pub color: String,
    pub crew: String,
    /// The bot's crew, to draw its mark (spec 43.6); left out by a daemon
    /// older than the logos.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub crew_id: Option<CrewId>,
    /// Whether the bot leads its crew, for the crown beside its name.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub chief: bool,
    /// The shape of the bot's toy as it shows (spec 44.2): the star for a
    /// chief. Left out by a daemon older than the toys.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub shape: Option<BotShape>,
    /// What the toy wears, its own or its crew's, the crown for a chief
    /// (spec 44.3); left out when it wears nothing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub wear: Option<Wear>,
    /// When the bot was made, in Unix milliseconds: the phone lists a crew's
    /// bots in this order, as the computer does (spec 15.1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub created_at: Option<i64>,
    pub state: BotState,
    /// The agent or its crew is paused (spec 28.16): it takes up nothing
    /// until it comes back.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub paused: bool,
    /// When the bot last finished a reply, in Unix milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_reply_at: Option<i64>,
    /// The last thing in the chat, on one line.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last: Option<Activity>,
    /// Up to when the owner read this chat on the computer, so the phone
    /// does not mark as new what was read there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub read_at: Option<i64>,
    /// The bot's routine that failed last (spec 20.9, 28.12): the phone
    /// shows it until the owner reads the chat, here or there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub failed: Option<RunFailure>,
}

/// A crew as the phone draws it beside its name (spec 43.6): its logo's
/// small copy, its icon (43.8) or its initial in its color.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneCrew {
    pub id: CrewId,
    pub name: String,
    /// `#RRGGBB`; `null` when the owner gave the crew none.
    pub color: Option<String>,
    /// The logo's small copy as a `data:image/png;base64,` address; `null`
    /// without a logo or when it would not fit a sealed message.
    pub logo: Option<String>,
    pub tone: Option<LogoTone>,
    pub background: Option<LogoBackground>,
    /// The icon in place of the initial (spec 43.8); a phone from before
    /// icons shows the initial.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub icon: Option<CrewIcon>,
    /// The crew Botloft keeps for the Maker (spec 36.2): its bot goes first,
    /// on its own, as on the computer.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub maker: bool,
    /// The hidden crew of an assistant (spec 46.2): its bot goes in the
    /// assistants' group, as on the computer (46.7).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(test, ts(as = "Option<bool>", optional))]
    pub assistant: bool,
}

/// A routine run that failed, as the phone tells it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RunFailure {
    pub routine: String,
    /// Unix time in milliseconds.
    pub at: i64,
}

/// One conversation of an agent as the phone lists it (spec 28.12, 40).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneConversation {
    pub id: ConversationId,
    pub bot_id: BotId,
    /// The owner's or the AI's title, or the start of its first message;
    /// none for the main one, or for one with no message yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub title: Option<String>,
    pub main: bool,
    pub state: BotState,
    pub last_activity: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_reply_at: Option<i64>,
    /// Up to which reply the owner read it on the computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub read_through: Option<i64>,
    /// When it was archived: the phone takes it off its list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub archived_at: Option<i64>,
}

impl From<&Conversation> for PhoneConversation {
    fn from(conversation: &Conversation) -> Self {
        Self {
            id: conversation.id.clone(),
            bot_id: conversation.bot_id.clone(),
            title: conversation.title.clone(),
            main: conversation.main,
            state: conversation.state,
            last_activity: conversation.last_activity,
            last_reply_at: conversation.last_reply_at,
            read_through: conversation.read_through,
            archived_at: conversation.archived_at,
        }
    }
}
