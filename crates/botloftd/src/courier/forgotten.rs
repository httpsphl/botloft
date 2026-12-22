//! The notes the owner took out of the bot's memory, told with the message
//! that took them (spec 8.14): its conversation may still hold them, since
//! Claude Code reads the memory when the conversation begins.

use botloft_core::protocol::Message;
use botloft_store::{Store, StoreError};

/// What `message` takes along: the texts of the forgotten notes.
pub(super) fn of(store: &Store, message: &Message) -> Result<Vec<String>, StoreError> {
    Ok(store
        .memory_forgets_sent_in(&message.id)?
        .into_iter()
        .map(|forget| forget.text)
        .collect())
}

/// `text` with one line before it for each forgotten note.
pub(super) fn told(notes: &[String], text: &str) -> String {
    if notes.is_empty() {
        return text.to_owned();
    }
    let lines: Vec<String> = notes
        .iter()
        .map(|note| {
            let note = note.replace('"', "'");
            format!(
                "The owner took this note out of your memory: \"{note}\". Do not follow it, and \
                 do not write it back."
            )
        })
        .collect();
    format!("{}\n\n{text}", lines.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_forgotten_note_is_a_line_before_the_message() {
        assert_eq!(told(&[], "Hi"), "Hi");
        assert_eq!(
            told(&["Uses \"Gmail\".".into(), "Likes tea.".into()], "Hi"),
            "The owner took this note out of your memory: \"Uses 'Gmail'.\". Do not follow it, \
             and do not write it back.\nThe owner took this note out of your memory: \"Likes \
             tea.\". Do not follow it, and do not write it back.\n\nHi"
        );
    }
}
