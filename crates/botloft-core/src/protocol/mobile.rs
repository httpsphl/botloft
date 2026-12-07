//! The phone (spec 28): the sealed messages that cross the relay between
//! the computer and the phone (28.3). The `mobile.*` methods the app calls
//! are in `mobile_pair.rs`; what the messages carry, in `phone_lines.rs` and
//! `phone_items.rs`.

use serde::{Deserialize, Serialize};

use crate::ids::{ApprovalId, BotId, ChatItemId, CrewId, PostId, QuestionId, RoutineId, TrackerId};
use crate::protocol::{
    ApprovalCard, ApprovalStatus, BotState, ChatLine, DayActivity, PhoneCrew, PhoneFile, PhoneItem,
    PhoneShortcut, PhoneTrackerAct, Post, PostAct, QuestionCard, QuestionStatus, Tracker,
    TrackerUpdate,
};

/// What the computer sends the phone, sealed (spec 28.3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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
    fn the_handshake_has_the_shape_both_sides_read() {
        let hello: FromPhone = serde_json::from_value(serde_json::json!({
            "t": "hello", "caps": ["files", "something-new"], "pin": true,
        }))
        .expect("the phone's hello");
        assert_eq!(
            hello,
            FromPhone::Hello {
                caps: vec!["files".into(), "something-new".into()],
                pin: true,
            }
        );
        let answer = serde_json::to_value(ToPhone::Hello {
            version: "0.25.0".into(),
            caps: vec![],
        })
        .expect("json");
        assert_eq!(
            answer,
            serde_json::json!({ "t": "hello", "version": "0.25.0", "caps": [] })
        );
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
