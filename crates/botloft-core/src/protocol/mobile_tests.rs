//! The shape of the sealed messages, as both sides read them (spec 28.3).

use super::*;
use crate::ids::ChatItemId;
use crate::protocol::{FromPhone, PhoneChatFile, PhoneFileRef, TodoState, ToolStatus};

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
        powers: false,
    })
    .expect("json");
    assert_eq!(
        answer,
        serde_json::json!({ "t": "hello", "version": "0.25.0", "caps": [] }),
        "the powers are said only when they are on"
    );
    let powers = serde_json::to_value(ToPhone::Hello {
        version: "0.26.0".into(),
        caps: vec!["powers".into()],
        powers: true,
    })
    .expect("json");
    assert_eq!(powers["powers"], true);
    // An older page's answer still reads: neither for good nor for the turn.
    let plain: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "approval.answer", "approvalId": ApprovalId::generate(), "allow": true,
    }))
    .expect("an older page's answer");
    assert!(matches!(
        plain,
        FromPhone::ApprovalAnswer {
            always: false,
            once: false,
            ..
        }
    ));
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
    assert!(matches!(
        watch,
        FromPhone::Watch {
            bot_id: None,
            conversation_id: None
        }
    ));
    // A page that knows conversations names the one it opens (spec 40).
    let other = crate::ids::ConversationId::generate();
    let watch: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "watch", "botId": bot, "conversationId": other
    }))
    .expect("one open");
    assert!(matches!(
        watch,
        FromPhone::Watch { conversation_id: Some(asked), .. } if asked == other
    ));
    let send = serde_json::to_value(FromPhone::Send {
        client_id: "c1".into(),
        bot_id: bot.clone(),
        text: "oi".into(),
        files: None,
        reply_to: None,
        conversation_id: None,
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
    let shown = serde_json::to_value(ToPhone::Item {
        bot_id: bot,
        item,
        conversation_id: None,
    })
    .expect("json");
    assert!(shown.get("conversationId").is_none());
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

#[test]
fn the_file_messages_have_the_shape_the_phone_reads() {
    let asked: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "file.get", "req": 4,
        "file": { "kind": "bot_file", "botId": BotId::generate(), "path": "C:/work/a.png" },
        "thumb": true,
    }))
    .expect("a file asked for");
    assert!(matches!(
        asked,
        FromPhone::FileGet { req: 4, file: PhoneFileRef::BotFile { ref path, .. }, thumb: Some(true) }
            if path == "C:/work/a.png"
    ));
    let whole: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "file.get", "req": 5,
        "file": { "kind": "attachment", "attachmentId": crate::ids::AttachmentId::generate() },
    }))
    .expect("the file itself");
    assert!(matches!(whole, FromPhone::FileGet { thumb: None, .. }));
    let answer = serde_json::to_value(ToPhone::File {
        req: 5,
        ok: true,
        reason: None,
        thumb: None,
        file: Some(PhoneFile {
            id: "fil_a".into(),
            key: "k".into(),
            name: "a.pdf".into(),
            media_type: "application/pdf".into(),
            size: 9,
        }),
    })
    .expect("json");
    assert_eq!(
        answer,
        serde_json::json!({
            "t": "file", "req": 5, "ok": true,
            "file": { "id": "fil_a", "key": "k", "name": "a.pdf", "mediaType": "application/pdf", "size": 9 },
        })
    );
    let shared = serde_json::to_value(PhoneItem::Files {
        id: ChatItemId::generate(),
        at: 1,
        files: vec![PhoneChatFile {
            file: PhoneFileRef::Attachment {
                attachment_id: crate::ids::AttachmentId::generate(),
            },
            name: "a.png".into(),
            media_type: "image/png".into(),
            size: 3,
        }],
    })
    .expect("json");
    assert_eq!(shared["kind"], "files");
    assert_eq!(shared["files"][0]["file"]["kind"], "attachment");
    assert!(shared["files"][0]["file"]["attachmentId"].is_string());
}

#[test]
fn the_turn_messages_have_the_shape_the_phone_reads() {
    let id = ChatItemId::generate();
    let ask: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "tool.detail", "req": 2, "itemId": id.as_str(),
    }))
    .expect("tool.detail");
    assert_eq!(
        ask,
        FromPhone::ToolDetail {
            req: 2,
            item_id: id.clone()
        }
    );
    let stop: FromPhone = serde_json::from_value(serde_json::json!({
        "t": "stop", "clientId": "c1", "botId": BotId::generate().as_str(),
    }))
    .expect("stop");
    assert!(matches!(stop, FromPhone::Stop { .. }));

    let tool = serde_json::to_value(PhoneItem::Tool {
        id: id.clone(),
        at: 1,
        summary: "src/a.rs".into(),
        name: Some("Edit".into()),
        status: Some(ToolStatus::Done),
        file: Some("/w/src/a.rs".into()),
        lines: Some(crate::protocol::EditLines {
            added: 2,
            removed: 1,
        }),
    })
    .expect("json");
    assert_eq!(tool["status"], "done");
    assert_eq!(
        tool["lines"],
        serde_json::json!({ "added": 2, "removed": 1 })
    );
    // An older computer's line still reads.
    let old: PhoneItem = serde_json::from_value(serde_json::json!({
        "kind": "tool", "id": id.as_str(), "at": 1, "summary": "ls",
    }))
    .expect("old tool");
    assert!(matches!(
        old,
        PhoneItem::Tool {
            name: None,
            status: None,
            ..
        }
    ));

    let turn = serde_json::to_value(PhoneItem::Turn {
        id,
        at: 2,
        duration_ms: 1500,
        stopped: true,
        quiet: false,
        todos: Some(vec![TodoItem {
            id: "1".into(),
            subject: "Read the brief".into(),
            active_form: None,
            state: TodoState::Completed,
        }]),
    })
    .expect("json");
    assert_eq!(turn["kind"], "turn");
    assert_eq!(turn["durationMs"], 1500);
    assert_eq!(turn["todos"][0]["state"], "completed");
    let acted = serde_json::to_value(ToPhone::ChatActed {
        client_id: "c1".into(),
        ok: false,
        reason: Some("invalid".into()),
        conversation_id: None,
        bot_id: None,
    })
    .expect("json");
    assert_eq!(
        acted,
        serde_json::json!({ "t": "chat.acted", "clientId": "c1", "ok": false, "reason": "invalid" })
    );
}
