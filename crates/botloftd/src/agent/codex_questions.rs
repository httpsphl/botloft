//! Questions Codex asks without waiting (spec 23, 30.3.2): its own tool for
//! them comes as a message with the questions in it. Each is a card, like one
//! of `ask_owner`, and the answer reaches the agent as a message.

use botloft_core::protocol::{
    QUESTION_OPTION_MAX_CHARS, QUESTION_OPTIONS_MAX, QUESTION_OPTIONS_MIN, QuestionKind,
};
use serde_json::Value;

use crate::chat::sink;
use crate::seat::Seat;
use crate::service::questions::{self, Ask};
use crate::state::Daemon;

/// Asks the owner what `item` asks. Whether it asked anything: a message
/// without questions is a reply.
pub(super) fn asked(daemon: &Daemon, bot: &Seat, item: &Value) -> bool {
    let asked = item["questions"].as_array().map_or(&[][..], Vec::as_slice);
    for question in asked {
        let ask = card(question);
        let text = ask.text.clone();
        // One question too many, or one that does not fit in a card, is
        // still something the owner has to read.
        if let Err(err) = questions::ask(daemon, bot, ask) {
            tracing::debug!(bot = %bot, "a question of codex became a reply: {err}");
            sink::reply(daemon, bot, &text);
        }
    }
    !asked.is_empty()
}

fn card(question: &Value) -> Ask {
    let mut text = question["title"].as_str().unwrap_or_default().to_owned();
    let options: Vec<String> = question["options"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|option| option.trim().to_owned())
        .collect();
    let fit = (QUESTION_OPTIONS_MIN..=QUESTION_OPTIONS_MAX).contains(&options.len())
        && options
            .iter()
            .all(|option| option.chars().count() <= QUESTION_OPTION_MAX_CHARS);
    // Answers that cannot be buttons are read with the question.
    if !fit {
        for option in &options {
            text.push_str("\n- ");
            text.push_str(option);
        }
    }
    Ask {
        kind: QuestionKind::Question,
        text,
        options: if fit { options } else { Vec::new() },
        recommended: None,
        meanwhile: None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn short_answers_are_buttons_and_the_others_are_read_with_the_question() {
        let ask = card(&json!({ "title": "Which color?", "options": ["Blue", "Green"] }));
        assert_eq!(ask.text, "Which color?");
        assert_eq!(ask.options, ["Blue", "Green"]);
        let long = "x".repeat(QUESTION_OPTION_MAX_CHARS + 1);
        let ask = card(&json!({ "title": "Which?", "options": ["Blue", long] }));
        assert_eq!(ask.text, format!("Which?\n- Blue\n- {long}"));
        assert!(ask.options.is_empty());
        let ask = card(&json!({ "title": "When?", "options": null }));
        assert_eq!((ask.text.as_str(), ask.options.len()), ("When?", 0));
    }
}
