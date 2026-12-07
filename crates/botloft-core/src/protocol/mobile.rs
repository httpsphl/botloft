//! The phone (spec 28): the `mobile.*` methods the app calls, and the sealed
//! messages that cross the relay between the computer and the phone (28.3).

use serde::{Deserialize, Serialize};

use crate::ids::{ApprovalId, BotId, ChatItemId, CrewId, PostId, QuestionId, RoutineId, TrackerId};
use crate::protocol::{
    Activity, ApprovalStatus, BotShape, BotState, CrewIcon, DayActivity, LogoBackground, LogoTone,
    NoticeCode, NoticeLevel, PhoneFile, PhoneShortcut, PhoneTrackerAct, Post, PostAct,
    QuestionKind, QuestionStatus, Tracker, TrackerUpdate, Wear,
};

/// Whether the computer's connection to the relay is up.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum MobileRelay {
    /// No phone is connected and none is being: nothing is open.
    Off,
    Connecting,
    Connected,
}

/// A phone the owner connected.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePhone {
    pub id: String,
    pub name: String,
    /// Unix time in milliseconds.
    pub paired_at: i64,
    /// When the phone last sent anything, in Unix milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_seen_at: Option<i64>,
    pub online: bool,
}

/// A phone that opened the QR code and waits for the owner to compare the
/// code and accept it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileJoined {
    pub name: String,
    /// Six digits, the same on the phone's screen.
    pub code: String,
}

/// A QR code on screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairing {
    pub pair_id: String,
    /// Unix time in milliseconds the code stops working.
    pub expires_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub joined: Option<MobileJoined>,
}

/// `mobile.status`, and the `mobile.changed` notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileStatus {
    pub relay: MobileRelay,
    pub phones: Vec<MobilePhone>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub pending: Option<MobilePairing>,
}

/// `mobile.pair_start`: what the QR code carries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairStarted {
    pub pair_id: String,
    /// The address the QR code holds, `#` and all.
    pub url: String,
    /// Seconds the code works.
    pub expires_in: u32,
}

/// `mobile.pair_cancel`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairIdParams {
    pub pair_id: String,
}

/// `mobile.pair_confirm`: the owner compared the codes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairConfirmParams {
    pub pair_id: String,
    pub accept: bool,
}

/// `mobile.revoke`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileRevokeParams {
    pub phone_id: String,
}

/// The `mobile.pair_request` notification: a phone opened the code.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairRequest {
    pub pair_id: String,
    pub name: String,
    pub code: String,
}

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

/// What the computer sends the phone, sealed (spec 28.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all_fields = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum ToPhone {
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
    Item { bot_id: BotId, item: PhoneItem },
    /// The whole reply the bot is writing now; empty when it is done.
    #[serde(rename = "live")]
    Live { bot_id: BotId, text: String },
    /// The open conversation's bot started or stopped working.
    #[serde(rename = "state")]
    State { bot_id: BotId, state: BotState },
    /// The line of a bot in the list changed.
    #[serde(rename = "line")]
    Line { bot: ChatLine },
    /// The owner read the bot's chat on the computer, up to this reply.
    #[serde(rename = "read")]
    Read { bot_id: BotId, upto: i64 },
    /// The Home's shortcuts and the day so far: the answer to `home` (28.15).
    #[serde(rename = "home")]
    Home {
        shortcuts: Vec<PhoneShortcut>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        today: Option<DayActivity>,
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
}

/// What the phone sends the computer, sealed (spec 28.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all_fields = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum FromPhone {
    /// Asks for the `snapshot`.
    #[serde(rename = "sync")]
    Sync,
    #[serde(rename = "approval.answer")]
    ApprovalAnswer {
        approval_id: ApprovalId,
        allow: bool,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        note: Option<String>,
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
    /// A page of a conversation: the newest, or those before `before`.
    #[serde(rename = "history")]
    History {
        req: u32,
        bot_id: BotId,
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        before: Option<ChatItemId>,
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
    },
    /// Which conversation is open, if any.
    #[serde(rename = "watch")]
    Watch {
        #[serde(default)]
        #[cfg_attr(test, ts(optional))]
        bot_id: Option<BotId>,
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
}

/// The biggest text of one chat item the phone gets, in bytes (spec 28.12).
pub const ITEM_TEXT_MAX: usize = 6 * 1024;
/// The biggest `text` a card carries, in bytes (spec 28.5).
pub const CARD_TEXT_MAX: usize = 8 * 1024;
/// The biggest sealed message either way, in bytes of JSON.
pub const SEALED_MAX: usize = 16 * 1024;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sealed_messages_have_the_shape_the_phone_reads() {
        let sync = serde_json::to_value(FromPhone::Sync).expect("json");
        assert_eq!(sync, serde_json::json!({ "t": "sync" }));
        let id = QuestionId::generate();
        let dismiss = serde_json::to_value(FromPhone::QuestionDismiss {
            question_id: id.clone(),
        })
        .expect("json");
        assert_eq!(
            dismiss,
            serde_json::json!({ "t": "question.dismiss", "questionId": id })
        );
        let back: FromPhone = serde_json::from_value(serde_json::json!({
            "t": "approval.answer", "approvalId": ApprovalId::generate(), "allow": true,
        }))
        .expect("an answer without a note");
        assert!(matches!(
            back,
            FromPhone::ApprovalAnswer {
                allow: true,
                note: None,
                ..
            }
        ));
        let closed = serde_json::to_value(ToPhone::QuestionClosed {
            question_id: id,
            status: QuestionStatus::Answered,
        })
        .expect("json");
        assert_eq!(closed["t"], "question.closed");
        assert_eq!(closed["status"], "answered");
    }

    #[test]
    fn the_conversation_messages_have_the_shape_the_phone_reads() {
        let bot = BotId::generate();
        // What the phone asks for.
        let history: FromPhone = serde_json::from_value(serde_json::json!({
            "t": "history", "req": 3, "botId": bot,
        }))
        .expect("a first page has no `before`");
        assert!(matches!(
            history,
            FromPhone::History {
                req: 3,
                before: None,
                ..
            }
        ));
        let watch: FromPhone =
            serde_json::from_value(serde_json::json!({ "t": "watch" })).expect("nothing open");
        assert!(matches!(watch, FromPhone::Watch { bot_id: None }));
        let send = serde_json::to_value(FromPhone::Send {
            client_id: "c1".into(),
            bot_id: bot.clone(),
            text: "oi".into(),
            files: None,
        })
        .expect("json");
        assert_eq!(
            send,
            serde_json::json!({ "t": "send", "clientId": "c1", "botId": bot, "text": "oi" })
        );
        // A phone of before the files still says the same thing.
        let with_file: FromPhone = serde_json::from_value(serde_json::json!({
            "t": "send", "clientId": "c2", "botId": bot, "text": "",
            "files": [{ "id": "fil_a", "key": "k", "name": "a.jpg", "mediaType": "image/jpeg", "size": 3 }],
        }))
        .expect("with a file");
        assert!(matches!(
            with_file,
            FromPhone::Send { files: Some(files), .. } if files[0].media_type == "image/jpeg"
        ));
        // What it gets: an item is told by its `kind`, in camelCase.
        let item = PhoneItem::Approval {
            id: ChatItemId::generate(),
            at: 5,
            approval_id: ApprovalId::generate(),
            summary: "git status".into(),
            status: ApprovalStatus::Allowed,
        };
        let shown = serde_json::to_value(ToPhone::Item { bot_id: bot, item }).expect("json");
        assert_eq!(shown["t"], "item");
        assert_eq!(shown["item"]["kind"], "approval");
        assert_eq!(shown["item"]["status"], "allowed");
        assert!(shown["item"]["approvalId"].is_string());
        let failed = serde_json::to_value(PhoneItem::Failed {
            id: ChatItemId::generate(),
            at: 1,
            error: None,
        })
        .expect("json");
        assert!(failed.get("error").is_none(), "an absent error is left out");
    }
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
