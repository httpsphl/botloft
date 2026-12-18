//! Questions a bot asks the owner without waiting (spec 23), and notes it
//! leaves them (23.10): asking or telling, from the bot's tools, and
//! `questions.*`, from the app.

use botloft_core::ids::{BotId, ChatItemId, MessageId, QuestionId};
use botloft_core::protocol::{
    ChatBody, ChatItem, Message, MessageKind, NOTES_PER_HOUR, OPEN_QUESTIONS_MAX,
    QUESTION_MAX_CHARS, QUESTION_MEANWHILE_MAX_CHARS, QUESTION_OPTION_MAX_CHARS,
    QUESTION_OPTIONS_MAX, QUESTION_OPTIONS_MIN, Question, QuestionIdParams, QuestionItem,
    QuestionKind, QuestionStatus, QuestionsAnswerParams, QuestionsListParams, SenderKind,
};
use botloft_core::validate;
use botloft_store::Store;
use tracing::warn;

use super::{ApiError, ApiResult, bots, lessons, messages, reactions};
use crate::chat::items;
use crate::seat::Seat;
use crate::state::{Daemon, Event};
use crate::versions;

const HOUR_MS: i64 = 60 * 60_000;

/// What a bot asks, or tells: the text and, for a question, the ready
/// answers, the one it would pick and what it does meanwhile.
pub struct Ask {
    pub kind: QuestionKind,
    pub text: String,
    pub options: Vec<String>,
    pub recommended: Option<String>,
    pub meanwhile: Option<String>,
}

/// Checks and keeps a bot's question or note, and shows it in its chat and
/// the owner's box.
pub fn ask(daemon: &Daemon, bot: &Seat, ask: Ask) -> ApiResult<Question> {
    let text = ask.text.trim();
    if text.is_empty() {
        return Err(ApiError::validation("question must not be empty"));
    }
    if text.chars().count() > QUESTION_MAX_CHARS {
        return Err(ApiError::validation(format!(
            "question must be at most {QUESTION_MAX_CHARS} characters"
        )));
    }
    let (options, pick, meanwhile) = match ask.kind {
        QuestionKind::Question => {
            let options = options(ask.options)?;
            let pick = recommended(ask.recommended, &options)?;
            (options, pick, meanwhile(ask.meanwhile)?)
        }
        QuestionKind::Note => (Vec::new(), None, None),
    };
    let store = daemon.store();
    let (crew, record) = bots::active(&store, bot)?;
    let now = daemon.clock.now_ms();
    match ask.kind {
        QuestionKind::Question if store.open_questions(bot)? >= OPEN_QUESTIONS_MAX => {
            return Err(ApiError::Conflict(format!(
                "you already have {OPEN_QUESTIONS_MAX} questions the owner has not answered; \
                 decide by yourself what can be undone, go on with the rest, and ask again after \
                 an answer arrives"
            )));
        }
        QuestionKind::Note if store.notes_since(bot, now - HOUR_MS)? >= NOTES_PER_HOUR => {
            return Err(ApiError::Conflict(format!(
                "you already left the owner {NOTES_PER_HOUR} notes in the last hour; put what \
                 else they should know in one note later, or in your reply"
            )));
        }
        _ => {}
    }
    let question = Question {
        id: QuestionId::generate(),
        crew_id: crew.id,
        bot_id: record.id,
        kind: ask.kind,
        text: text.to_owned(),
        options,
        recommended: pick,
        meanwhile,
        status: QuestionStatus::Open,
        answer: None,
        lesson: None,
        created_at: now,
        answered_at: None,
    };
    let item = ChatItem {
        id: ChatItemId::generate(),
        bot_id: bot.bot.clone(),
        conversation_id: bot.conversation.clone(),
        body: ChatBody::Question(QuestionItem {
            question: question.clone(),
        }),
        created_at: now,
        updated_at: now,
    };
    store.insert_question(&question, &item)?;
    drop(store);
    items::announce(daemon, item);
    daemon.emit(Event::QuestionChanged(question.clone()));
    Ok(question)
}

/// None, or 2 to 5 distinct one-line answers.
fn options(options: Vec<String>) -> ApiResult<Vec<String>> {
    if options.is_empty() {
        return Ok(options);
    }
    if !(QUESTION_OPTIONS_MIN..=QUESTION_OPTIONS_MAX).contains(&options.len()) {
        return Err(ApiError::validation(format!(
            "options takes {QUESTION_OPTIONS_MIN} to {QUESTION_OPTIONS_MAX} answers, or none"
        )));
    }
    let mut kept: Vec<String> = Vec::with_capacity(options.len());
    for option in options {
        let option = option.trim();
        if option.is_empty() {
            return Err(ApiError::validation("options must not be empty"));
        }
        if option.chars().count() > QUESTION_OPTION_MAX_CHARS
            || option.chars().any(char::is_control)
        {
            return Err(ApiError::validation(format!(
                "each option must be one line of at most {QUESTION_OPTION_MAX_CHARS} characters"
            )));
        }
        if kept.iter().any(|seen| seen.eq_ignore_ascii_case(option)) {
            return Err(ApiError::validation(format!(
                "the option \"{option}\" is repeated"
            )));
        }
        kept.push(option.to_owned());
    }
    Ok(kept)
}

/// The option the bot would pick, spelled as in `options`.
fn recommended(pick: Option<String>, options: &[String]) -> ApiResult<Option<String>> {
    let Some(pick) = pick.map(|pick| pick.trim().to_owned()) else {
        return Ok(None);
    };
    if pick.is_empty() {
        return Ok(None);
    }
    match options
        .iter()
        .find(|option| option.to_lowercase() == pick.to_lowercase())
    {
        Some(option) => Ok(Some(option.clone())),
        None => Err(ApiError::validation(
            "recommended must be one of options, written the same way",
        )),
    }
}

/// One line on what the bot does until the owner answers.
fn meanwhile(line: Option<String>) -> ApiResult<Option<String>> {
    let Some(line) = line.map(|line| line.trim().to_owned()) else {
        return Ok(None);
    };
    if line.is_empty() {
        return Ok(None);
    }
    if line.chars().count() > QUESTION_MEANWHILE_MAX_CHARS || line.chars().any(char::is_control) {
        return Err(ApiError::validation(format!(
            "meanwhile must be one line of at most {QUESTION_MEANWHILE_MAX_CHARS} characters"
        )));
    }
    Ok(Some(line))
}

pub fn list(daemon: &Daemon, params: QuestionsListParams) -> ApiResult<Vec<Question>> {
    let status = params.status.unwrap_or(QuestionStatus::Open);
    Ok(daemon.store().questions(status)?)
}

/// The owner answers: the question closes and the answer goes to the bot
/// as the owner's message, and what they teach with it to the bot's memory.
pub fn answer(daemon: &Daemon, params: QuestionsAnswerParams) -> ApiResult<Question> {
    let body = validate::message("answer", &params.answer)?;
    let lesson = params.lesson.as_deref().map(lessons::checked).transpose()?;
    let question = open(&daemon.store(), &params.question_id)?;
    if lesson.is_some() && question.kind == QuestionKind::Note {
        return Err(ApiError::validation("a note asks nothing to teach"));
    }
    let memory = lesson
        .as_ref()
        .and_then(|_| lessons::memory(daemon, &question.bot_id));
    let store = daemon.store();
    let (crew, bot) = bots::active(&store, &question.bot_id)?;
    let message = Message {
        id: MessageId::generate(),
        crew_id: crew.id,
        from_kind: SenderKind::Owner,
        from_bot_id: None,
        to_bot_id: bot.id,
        kind: MessageKind::Note,
        body,
        task_id: None,
        routine_id: None,
        question_id: Some(question.id.clone()),
        reply_to: None,
        attachments: Vec::new(),
        created_at: daemon.clock.now_ms(),
    };
    // Back to the conversation that asked (spec 40.2).
    let to = super::replies::or_main(
        store.question_conversation(&question.id),
        &message.to_bot_id,
    );
    let delivery = messages::pending_delivery(&message, to);
    let mut answered = store
        .answer_question(&question.id, &message, &delivery, lesson.as_deref())?
        .ok_or_else(|| already_closed(&question.id))?;
    // Only now, for the answer that counts; and before the store is let go,
    // since the answer tells the bot that its memory has it.
    if lesson.is_some() {
        lessons::keep(&store, memory.as_deref(), &mut answered);
    }
    let reactions = reactions::sent_with(&store, &message)?;
    drop(store);
    if answered.question.lesson.is_some() {
        versions::the_owner_wrote(daemon, &answered.question.bot_id);
    }
    items::changed(daemon, answered.question_item);
    messages::announce(daemon, None, &message, delivery, answered.answer_item);
    reactions::announce_sent(daemon, reactions);
    daemon.emit(Event::QuestionChanged(answered.question.clone()));
    close_notes(daemon, &answered.question.bot_id);
    Ok(answered.question)
}

/// The owner wrote to `bot`: the notes it left them were seen (spec
/// 23.10), and close as if dismissed. Its questions stay open.
pub fn close_notes(daemon: &Daemon, bot: &BotId) {
    let closed = match daemon.store().close_notes(bot, daemon.clock.now_ms()) {
        Ok(closed) => closed,
        Err(err) => {
            warn!(bot = %bot, "could not close the notes the owner saw: {err}");
            return;
        }
    };
    for (note, item) in closed {
        items::changed(daemon, item);
        daemon.emit(Event::QuestionChanged(note));
    }
}

/// The owner closes a question without answering; the bot is not told.
pub fn dismiss(daemon: &Daemon, params: QuestionIdParams) -> ApiResult<Question> {
    let store = daemon.store();
    let question = open(&store, &params.question_id)?;
    bots::active(&store, &question.bot_id)?;
    let (question, item) = store
        .dismiss_question(&question.id, daemon.clock.now_ms())?
        .ok_or_else(|| already_closed(&question.id))?;
    drop(store);
    items::changed(daemon, item);
    daemon.emit(Event::QuestionChanged(question.clone()));
    Ok(question)
}

/// The question, if it is still open.
fn open(store: &Store, id: &QuestionId) -> ApiResult<Question> {
    let record = store
        .question(id)?
        .ok_or_else(|| ApiError::NotFound(format!("question {id} does not exist")))?;
    if record.question.status != QuestionStatus::Open {
        return Err(already_closed(id));
    }
    Ok(record.question)
}

fn already_closed(id: &QuestionId) -> ApiError {
    ApiError::Conflict(format!("question {id} was already answered or dismissed"))
}
