//! `ask_owner` (spec 23.2): the bot asks the owner something and carries
//! on. The answer comes back later as the owner's message. `tell_owner`
//! (23.10): the bot leaves the owner a note, and asks nothing.

use botloft_core::protocol::{
    NOTES_PER_HOUR, QUESTION_MAX_CHARS, QUESTION_MEANWHILE_MAX_CHARS, QUESTION_OPTION_MAX_CHARS,
    QUESTION_OPTIONS_MAX, QUESTION_OPTIONS_MIN, QuestionKind,
};
use serde::Deserialize;
use serde_json::{Value, json};

use super::calls::explain;
use crate::seat::Seat;
use crate::service::questions::{self, Ask};
use crate::state::Daemon;

pub const ASK_OWNER: &str = "ask_owner";
pub const TELL_OWNER: &str = "tell_owner";

pub(super) fn tool() -> Value {
    json!({
        "name": ASK_OWNER,
        "title": "Ask the owner",
        "description": "Asks the owner what only they can settle: a step they did not ask for \
            that cannot be undone, costs money, reaches other people or deletes something, or \
            what only they know. Decide by yourself what can be found out or undone. Use it \
            instead of writing the question in your reply. It does not wait: the question goes \
            to their question box and your chat, and their answer arrives later as a new \
            message. Until then, get that step ready without taking it and do the rest of the \
            work. Never ask for passwords, codes or card numbers.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "question": {
                    "type": "string",
                    "maxLength": QUESTION_MAX_CHARS,
                    "description": "What they have to decide, first thing, in everyday words \
                        and in the language the owner writes to you in: one question, at most \
                        three short sentences, for someone who was not following your work. No \
                        code or file paths.",
                },
                "options": {
                    "type": "array",
                    "items": { "type": "string", "maxLength": QUESTION_OPTION_MAX_CHARS },
                    "minItems": QUESTION_OPTIONS_MIN,
                    "maxItems": QUESTION_OPTIONS_MAX,
                    "description": "Ready answers the owner picks with one click. Give them \
                        whenever you can guess the likely ones; leave them out only for what \
                        nobody could list, like a date. Each says what happens if they pick it, \
                        like \"Send it now: the client gets it today\". They can still write \
                        something else.",
                },
                "recommended": {
                    "type": "string",
                    "maxLength": QUESTION_OPTION_MAX_CHARS,
                    "description": "The option you would pick, written exactly as in options.",
                },
                "meanwhile": {
                    "type": "string",
                    "maxLength": QUESTION_MEANWHILE_MAX_CHARS,
                    "description": "One short line for the owner, in their language, on how \
                        things stay until they answer, like \"The e-mail is written; nothing was \
                        sent.\"",
                },
            },
            "required": ["question", "meanwhile"],
            "additionalProperties": false,
        },
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct AskArgs {
    question: String,
    #[serde(default)]
    options: Vec<String>,
    #[serde(default)]
    recommended: Option<String>,
    #[serde(default)]
    meanwhile: Option<String>,
}

pub(super) fn ask(daemon: &Daemon, bot: &Seat, args: AskArgs) -> Result<Value, String> {
    let ask = Ask {
        kind: QuestionKind::Question,
        text: args.question,
        options: args.options,
        recommended: args.recommended,
        meanwhile: args.meanwhile,
    };
    let question = questions::ask(daemon, bot, ask).map_err(explain)?;
    Ok(json!({
        "question_id": question.id,
        "note": format!(
            "The owner sees your question in your chat and in their question box. Go on now with \
             everything that does not depend on it, without taking the step you asked about. \
             Their answer arrives later as a new message that starts with \"Answer to your \
             question {}\".",
            question.id
        ),
    }))
}

pub(super) fn note_tool() -> Value {
    json!({
        "name": TELL_OWNER,
        "title": "Tell the owner",
        "description": format!(
            "Leaves the owner a short note they should see soon, when they may not be reading \
             your chat: a routine found what they asked to hear about, long work is done, or \
             something went wrong that they must fix. It goes to their inbox and your chat, with \
             a notice on their computer and phone. It asks nothing: if you need an answer, use \
             ask_owner. Not for every step, and not for what you just answered them in this \
             chat. At most {NOTES_PER_HOUR} an hour."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "note": {
                    "type": "string",
                    "maxLength": QUESTION_MAX_CHARS,
                    "description": "What the owner should know, short and clear on its own, in \
                        the language the owner writes to you in. Markdown is fine; say where \
                        anything you made is.",
                },
            },
            "required": ["note"],
            "additionalProperties": false,
        },
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct TellArgs {
    note: String,
}

pub(super) fn tell(daemon: &Daemon, bot: &Seat, args: TellArgs) -> Result<Value, String> {
    let ask = Ask {
        kind: QuestionKind::Note,
        text: args.note,
        options: Vec::new(),
        recommended: None,
        meanwhile: None,
    };
    let note = questions::ask(daemon, bot, ask).map_err(explain)?;
    Ok(json!({
        "note_id": note.id,
        "note": format!(
            "The owner gets your note in their inbox and in your chat. Don't wait for a reply: \
             if they reply to it, that arrives later as a new message that starts with \"Reply \
             to your note {}\".",
            note.id
        ),
    }))
}
