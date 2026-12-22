//! The message a bot was working on when it asked the owner (spec 10.7):
//! the daemon finds it, so the card says what the request came from
//! without taking the model's word for it.

use botloft_core::chat::one_line;
use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{
    ApprovalOrigin, Message, MessageKind, ORIGIN_TEXT_MAX, OriginFrom, SenderKind,
};
use botloft_store::Store;
use tracing::warn;

/// What `conversation` of `bot` took up last, as its requests show it;
/// `None` when it took up nothing yet or it cannot be read.
pub(super) fn origin_of(
    store: &Store,
    bot: &BotId,
    conversation: &ConversationId,
) -> Option<ApprovalOrigin> {
    let message = store
        .last_read_message_in(bot, conversation)
        .and_then(|id| match id {
            Some(id) => store.message(&id),
            None => Ok(None),
        });
    match message {
        Ok(message) => message.map(|message| of_message(store, &message)),
        Err(err) => {
            warn!(bot = %bot, "could not read what a request came from: {err}");
            None
        }
    }
}

/// What `message` looks like on a request or an action: who sent it, by
/// name, and its words on one line.
pub(crate) fn of_message(store: &Store, message: &Message) -> ApprovalOrigin {
    let (from, name) = match message.from_kind {
        SenderKind::Owner => (OriginFrom::Owner, None),
        SenderKind::Bot => {
            let from = match message.kind {
                MessageKind::Task => OriginFrom::Task,
                MessageKind::Result => OriginFrom::Result,
                _ => OriginFrom::Note,
            };
            let name = message
                .from_bot_id
                .as_ref()
                .and_then(|id| store.bot(id).ok().flatten())
                .map(|bot| bot.name);
            (from, name)
        }
        SenderKind::System => match &message.routine_id {
            Some(routine) => (
                OriginFrom::Routine,
                store
                    .routine(routine)
                    .ok()
                    .flatten()
                    .map(|routine| routine.name),
            ),
            // Its words are Botloft's own, in English.
            None => (OriginFrom::Botloft, None),
        },
    };
    let text = Some(from)
        .filter(|from| *from != OriginFrom::Botloft)
        .map(|_| one_line(&message.body, ORIGIN_TEXT_MAX))
        .filter(|text| !text.is_empty());
    ApprovalOrigin {
        from,
        name,
        text,
        message_id: message.id.clone(),
    }
}
