//! What a conversation's items are on the phone (spec 28.12): the text cut
//! to fit a sealed message, and never the output of a tool. Files the
//! owner sent or an agent shared say how to ask for them (28.14).

use botloft_core::chat::PICTURE_TOOL;
use botloft_core::ids::BotId;
use botloft_core::protocol::{
    Attachment, BotFile, ChatBody, ChatItem, ITEM_TEXT_MAX, PhoneChatFile, PhoneDocument,
    PhoneFileRef, PhoneItem, QuestionKind, SenderKind, ToolItem, ToolStatus,
};
use botloft_store::Store;

use crate::state::Daemon;
use crate::tools::SHARE_FILE;

/// `text` cut to the phone's limit on a character boundary, and whether it
/// was cut.
pub fn cut(text: &str) -> (String, bool) {
    if text.len() <= ITEM_TEXT_MAX {
        return (text.to_owned(), false);
    }
    let mut end = ITEM_TEXT_MAX;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    (text[..end].to_owned(), true)
}

/// The last `ITEM_TEXT_MAX` bytes of `text`: a reply being written is read
/// at its end.
pub fn tail(text: &str) -> String {
    if text.len() <= ITEM_TEXT_MAX {
        return text.to_owned();
    }
    let mut start = text.len() - ITEM_TEXT_MAX;
    while !text.is_char_boundary(start) {
        start += 1;
    }
    text[start..].to_owned()
}

/// Who wrote a message to a bot: the bot, the routine or the daemon.
fn sender(store: &Store, item: &ChatItem) -> String {
    let ChatBody::Inbound(inbound) = &item.body else {
        return String::new();
    };
    let message = &inbound.message;
    let routine = message
        .routine_id
        .as_ref()
        .and_then(|id| store.routine(id).ok().flatten())
        .map(|routine| routine.name);
    let bot = message
        .from_bot_id
        .as_ref()
        .and_then(|id| store.bot(id).ok().flatten())
        .map(|bot| bot.name);
    routine.or(bot).unwrap_or_else(|| "Botloft".to_owned())
}

/// The item as the phone shows it; `None` for what it does not show (a
/// turn that worked and changed nothing in the list of steps).
pub fn item(daemon: &Daemon, item: &ChatItem) -> Option<PhoneItem> {
    let (id, at) = (item.id.clone(), item.created_at);
    Some(match &item.body {
        ChatBody::Inbound(inbound) => {
            let (text, cut) = cut(&inbound.message.body);
            if inbound.message.from_kind == SenderKind::Owner {
                let sent = &inbound.message.attachments;
                let files: Vec<String> = sent.iter().map(|file| file.name.clone()).collect();
                PhoneItem::You {
                    id,
                    at,
                    text,
                    cut,
                    files: (!files.is_empty()).then_some(files),
                    attachments: (!sent.is_empty()).then(|| sent.iter().map(attached).collect()),
                    reply_to: inbound.message.reply_to.clone(),
                }
            } else {
                let from = sender(&daemon.store(), item);
                PhoneItem::BotMessage {
                    id,
                    at,
                    from,
                    text,
                    cut,
                }
            }
        }
        ChatBody::Reply(reply) => {
            let (text, cut) = cut(&reply.text);
            PhoneItem::Reply {
                id,
                at,
                text,
                cut,
                document: None,
                reaction: None,
                card: None,
                cloud: reply.cloud.clone(),
            }
        }
        ChatBody::Tool(tool) => match shared(tool, &item.bot_id) {
            Some(files) => PhoneItem::Files { id, at, files },
            None => PhoneItem::Tool {
                id,
                at,
                summary: cut(&tool.summary).0,
                name: Some(tool.name.clone()),
                status: Some(tool.status),
                file: tool.file.as_deref().map(|file| cut(file).0),
                lines: tool.lines,
            },
        },
        ChatBody::Approval(shown) => PhoneItem::Approval {
            id,
            at,
            approval_id: shown.approval_id.clone(),
            summary: cut(&shown.summary).0,
            status: shown.status,
        },
        ChatBody::Question(shown) => PhoneItem::Question {
            id,
            at,
            question_id: shown.question.id.clone(),
            note: shown.question.kind == QuestionKind::Note,
            text: cut(&shown.question.text).0,
            status: shown.question.status,
        },
        // Pasting a key is for the computer (spec 32.5).
        ChatBody::KeyRequest(_) => return None,
        // Its buttons and form come beside its text, to answer it here
        // (spec 28.12). A document says what it is, to be shown as one
        // (spec 48.4).
        ChatBody::Card(card) => {
            let (text, cut) = cut(&botloft_core::cards::as_markdown(card));
            let document = card.document.as_ref().map(|document| PhoneDocument {
                kind: document.kind,
                title: card.title.clone(),
                summary: document.summary.clone(),
            });
            PhoneItem::Reply {
                id,
                at,
                text,
                cut,
                document,
                reaction: None,
                card: super::card_act::act_of(card),
                cloud: None,
            }
        }
        ChatBody::Turn(turn) => match turn.error.as_deref() {
            Some(error) => PhoneItem::Failed {
                id,
                at,
                error: Some(cut(error).0),
            },
            // A turn that emptied the list has nothing to sum up.
            None if turn.stopped || turn.todos.as_ref().is_some_and(|t| !t.is_empty()) => {
                PhoneItem::Turn {
                    id,
                    at,
                    duration_ms: turn.duration_ms,
                    stopped: turn.stopped,
                    quiet: turn.quiet,
                    todos: turn
                        .todos
                        .as_deref()
                        .filter(|todos| !todos.is_empty())
                        .map(super::turns::fit_todos),
                }
            }
            None => return None,
        },
        ChatBody::Notice(notice) => PhoneItem::Notice {
            id,
            at,
            level: notice.level,
            code: notice.code,
            text: cut(&notice.text).0,
        },
    })
}

/// A file the owner sent, as the phone asks for it.
fn attached(file: &Attachment) -> PhoneChatFile {
    PhoneChatFile {
        file: PhoneFileRef::Attachment {
            attachment_id: file.id.clone(),
        },
        name: file.name.clone(),
        media_type: file.media_type.clone(),
        size: file.size,
    }
}

/// The files a `share_file` call that worked shared, or the picture an
/// engine made (spec 8.4), as the daemon described them in its answer (the
/// app's `chat/shared.ts`); `None` for any other call, and for one whose answer cannot be read.
fn shared(tool: &ToolItem, bot_id: &BotId) -> Option<Vec<PhoneChatFile>> {
    let name = tool.name.rsplit("__").next().unwrap_or(&tool.name);
    if !matches!(name, SHARE_FILE | PICTURE_TOOL) || tool.status != ToolStatus::Done {
        return None;
    }
    let answer: serde_json::Value = serde_json::from_str(tool.output.as_deref()?).ok()?;
    let shown: Vec<BotFile> = serde_json::from_value(answer.get("shown")?.clone()).ok()?;
    let files: Vec<PhoneChatFile> = shown
        .into_iter()
        .map(|file| PhoneChatFile {
            file: PhoneFileRef::BotFile {
                bot_id: bot_id.clone(),
                path: file.path,
            },
            name: file.name,
            media_type: file.media_type,
            size: file.size,
        })
        .collect();
    (!files.is_empty()).then_some(files)
}

/// What a phone's page understands beyond the first version (28.3).
#[derive(Debug, Clone, Copy, Default)]
pub struct Understands {
    pub files: bool,
    pub todos: bool,
}

/// The item as a phone that understands `what` can show it; `None` for an
/// item it cannot show at all (a turn's end, for a page without `todos`).
pub fn for_phone(item: PhoneItem, what: Understands) -> Option<PhoneItem> {
    let item = if what.files {
        item
    } else {
        without_files(item)
    };
    match item {
        PhoneItem::Turn { .. } if !what.todos => None,
        other => Some(other),
    }
}

/// The item for a phone that cannot ask for files (spec 28.3): shared files
/// are a tool line with their names, and the owner's files only names.
fn without_files(item: PhoneItem) -> PhoneItem {
    match item {
        PhoneItem::Files { id, at, files } => {
            let names: Vec<&str> = files.iter().map(|file| file.name.as_str()).collect();
            PhoneItem::Tool {
                id,
                at,
                summary: cut(&names.join(", ")).0,
                name: None,
                status: None,
                file: None,
                lines: None,
            }
        }
        PhoneItem::You {
            id,
            at,
            text,
            cut,
            files,
            reply_to,
            ..
        } => PhoneItem::You {
            id,
            at,
            text,
            cut,
            files,
            attachments: None,
            reply_to,
        },
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_cut_on_a_character_and_marked() {
        assert_eq!(cut("short"), ("short".to_owned(), false));
        let (text, was_cut) = cut(&"é".repeat(ITEM_TEXT_MAX));
        assert!(was_cut && text.len() <= ITEM_TEXT_MAX && text.chars().all(|c| c == 'é'));
        let end = tail(&format!("{}fim", "é".repeat(ITEM_TEXT_MAX)));
        assert!(end.len() <= ITEM_TEXT_MAX && end.ends_with("fim"));
    }
}
