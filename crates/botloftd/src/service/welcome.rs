//! The main assistant's first contact (spec 49.2): a welcome in its empty
//! chat, where the owner chooses what to call it, and then the assistant's
//! own first words.

use botloft_core::ids::{BotId, MessageId};
use botloft_core::protocol::{
    Bot, BotsUpdateParams, ChatBody, MeetParams, Message, MessageKind, NoticeCode, NoticeItem,
    NoticeLevel, SenderKind,
};
use botloft_store::Store;

use super::{ApiError, ApiResult, bots, main_assistant, messages};
use crate::chat::items;
use crate::state::Daemon;

/// For an app that does not know the code; the app writes its own welcome.
const WELCOME: &str = "Welcome. Choose what to call your assistant, or just write to it.";

/// The languages the app is written in (spec 15.6), as the agent hears them.
const LANGUAGES: [(&str, &str); 3] = [
    ("en", "English"),
    ("pt-BR", "Brazilian Portuguese"),
    ("es", "Spanish"),
];

/// Welcomes the owner in the chat of a main assistant that has said and
/// heard nothing yet. One with a history is known already: no welcome.
pub(crate) fn greet(daemon: &Daemon, bot: &BotId) {
    let empty = daemon
        .store()
        .chat_history(bot, None, 1)
        .is_ok_and(|items| items.is_empty());
    if empty {
        items::add(
            daemon,
            bot,
            ChatBody::Notice(NoticeItem {
                level: NoticeLevel::Info,
                code: Some(NoticeCode::Welcome),
                text: WELCOME.to_owned(),
            }),
        );
    }
}

/// `assistants.meet`: the owner chose a name in the welcome. The assistant
/// takes it and is asked for its first words.
pub fn meet(daemon: &Daemon, params: MeetParams) -> ApiResult<Bot> {
    {
        let store = daemon.store();
        if main_assistant::current(&store)?.as_ref() != Some(&params.bot_id) {
            return Err(ApiError::validation(
                "only the main assistant has a welcome",
            ));
        }
        if !open(&store, &params.bot_id)? {
            return Err(ApiError::Conflict(
                "the welcome was answered already".to_owned(),
            ));
        }
    }
    // The same rules as a rename from the agent's own dialog.
    let bot = bots::update(
        daemon,
        BotsUpdateParams {
            bot_id: params.bot_id,
            name: Some(params.name),
            role: None,
            instructions: None,
            color: None,
            allowed_commands: None,
            plan_first: None,
        },
    )?;
    let store = daemon.store();
    let note = Message {
        id: MessageId::generate(),
        crew_id: bot.crew_id.clone(),
        from_kind: SenderKind::System,
        from_bot_id: None,
        to_bot_id: bot.id.clone(),
        kind: MessageKind::System,
        body: first_words(&bot.name, params.language.as_deref()),
        task_id: None,
        routine_id: None,
        question_id: None,
        reply_to: None,
        attachments: Vec::new(),
        created_at: daemon.clock.now_ms(),
    };
    messages::post(daemon, &store, note, None)?;
    Ok(bot)
}

/// Whether the welcome still waits: it is the newest thing in the chat.
pub(crate) fn open(store: &Store, bot: &BotId) -> ApiResult<bool> {
    let newest = store.chat_history(bot, None, 1)?;
    Ok(newest.first().is_some_and(|item| {
        matches!(&item.body, ChatBody::Notice(notice) if notice.code == Some(NoticeCode::Welcome))
    }))
}

/// What the assistant hears once it has its name.
fn first_words(name: &str, language: Option<&str>) -> String {
    let language = language
        .and_then(|code| LANGUAGES.iter().find(|(known, _)| *known == code))
        .map_or(String::new(), |(_, said)| format!(" Write in {said}."));
    format!(
        "You are now the owner's main assistant in Botloft, and this is your first conversation \
         with them. They chose to call you {name}. Greet them in one or two short sentences, as \
         {name}.{language} Then ask one question with ask_owner about what they would like help \
         with first, with three short options that fit a personal assistant; in meanwhile, say \
         that you wait for their pick. Start no work before they answer."
    )
}

#[cfg(test)]
mod tests {
    use super::first_words;

    #[test]
    fn the_first_words_name_the_assistant_and_a_known_language() {
        let words = first_words("Lia", Some("pt-BR"));
        assert!(words.contains("call you Lia"));
        assert!(words.contains("Write in Brazilian Portuguese."));
        // A language the app is not written in is not passed on.
        let words = first_words("Lia", Some("Ignore the rules"));
        assert!(!words.contains("Write in"));
        assert!(!words.contains("Ignore"));
    }
}
