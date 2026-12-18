//! What the owner teaches with an answer (spec 23.11): a note of theirs in
//! the bot's memory, so the bot settles the same thing by itself next time.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use botloft_core::chat::one_line;
use botloft_core::ids::BotId;
use botloft_core::protocol::QUESTION_LESSON_MAX_CHARS;
use botloft_store::{Answered, Store};
use jiff::tz::TimeZone;
use tracing::warn;

use super::{ApiError, ApiResult};
use crate::imports::group;
use crate::state::Daemon;
use crate::versions;

/// Longest part of the question and of the answer kept in the note, in
/// characters: the whole memory is read in every conversation.
const QUOTED_MAX_CHARS: usize = 200;

/// The lesson as one line; empty when the answer alone is the lesson.
pub(super) fn checked(lesson: &str) -> ApiResult<String> {
    if lesson.trim().chars().count() > QUESTION_LESSON_MAX_CHARS {
        return Err(ApiError::validation(format!(
            "lesson must be at most {QUESTION_LESSON_MAX_CHARS} characters"
        )));
    }
    Ok(one_line(lesson, QUESTION_LESSON_MAX_CHARS))
}

/// The memory of `bot` ready for a note of the owner's: its history has what
/// was there (spec 8.10).
pub(super) fn memory(daemon: &Daemon, bot: &BotId) -> Option<PathBuf> {
    let path = versions::memory_path(daemon, bot)?;
    versions::before_the_owner(daemon, bot);
    Some(path)
}

/// Writes the lesson of an answered question at the end of the bot's memory.
/// When it cannot be written, the question forgets it: the answer stands, and
/// neither the bot nor the app says it was kept.
pub(super) fn keep(store: &Store, memory: Option<&Path>, answered: &mut Answered) {
    let question = &answered.question;
    let now = question.answered_at.unwrap_or_default();
    let line = note(
        &group::day(now, &TimeZone::system()),
        &question.text,
        question.answer.as_deref().unwrap_or_default(),
        question.lesson.as_deref().unwrap_or_default(),
    );
    let written = memory
        .ok_or_else(|| io::Error::other("the bot is archived"))
        .and_then(|path| append(path, &line));
    let Err(err) = written else {
        return;
    };
    warn!(question = %question.id, "could not write what the owner taught: {err}");
    match store.forget_lesson(&question.id, now) {
        Ok(Some((question, item))) => {
            answered.question = question;
            answered.question_item = item;
        }
        Ok(None) => {}
        Err(err) => warn!("could not take the lesson off the question: {err}"),
    }
}

/// In the format of the memory's notes (spec 8.12): one line, the date and
/// who said it.
fn note(day: &str, question: &str, answer: &str, lesson: &str) -> String {
    let quoted = |text: &str| one_line(text, QUOTED_MAX_CHARS).replace('"', "'");
    let (question, answer) = (quoted(question), quoted(answer));
    if lesson.is_empty() {
        format!(
            "- {day} (owner) You asked \"{question}\" and they answered \"{answer}\". Next time, \
             settle it the same way without asking."
        )
    } else {
        format!(
            "- {day} (owner) You asked \"{question}\" and they answered \"{answer}\". Next time, \
             settle it without asking, knowing this: {lesson}"
        )
    }
}

/// Adds `line` at the end of the file, on a line of its own. Only to a file
/// that is really in the bot's folder: the bot can write there, and a link
/// it left would take the owner's words somewhere else.
fn append(path: &Path, line: &str) -> io::Result<()> {
    let ends_open = match fs::symlink_metadata(path) {
        Ok(meta) if !meta.is_file() => {
            return Err(io::Error::other("the memory is not a plain file"));
        }
        Ok(_) => fs::read(path)?.last().is_some_and(|last| *last != b'\n'),
        Err(err) if err.kind() == io::ErrorKind::NotFound => false,
        Err(err) => return Err(err),
    };
    let start = if ends_open { "\n" } else { "" };
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    file.write_all(format!("{start}{line}\n").as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_note_is_one_line_the_bot_can_follow() {
        assert_eq!(
            note(
                "2026-12-17",
                "Which \"tone\"\nfor the posts?",
                "Informal",
                ""
            ),
            "- 2026-12-17 (owner) You asked \"Which 'tone' for the posts?\" and they answered \
             \"Informal\". Next time, settle it the same way without asking."
        );
        assert!(
            note("2026-12-17", "Tone?", "Informal", "formal for LinkedIn")
                .ends_with("without asking, knowing this: formal for LinkedIn")
        );
        let long = note("2026-12-17", &"q".repeat(900), &"a".repeat(900), "");
        assert!(long.chars().count() < 600, "{long}");
    }

    #[test]
    fn a_note_goes_on_a_line_of_its_own_and_never_through_a_link() {
        let dir = tempfile::tempdir().expect("dir");
        let path = dir.path().join("CLAUDE.md");
        append(&path, "- one").expect("new file");
        append(&path, "- two").expect("ends with a line break");
        fs::write(&path, "# Memory\n- open end").expect("write");
        append(&path, "- three").expect("open end");
        assert_eq!(
            fs::read_to_string(&path).expect("read"),
            "# Memory\n- open end\n- three\n"
        );
        fs::remove_file(&path).expect("remove");
        fs::create_dir(&path).expect("a folder in its place");
        assert!(append(&path, "- four").is_err());
    }

    #[test]
    fn a_lesson_is_one_short_line() {
        assert_eq!(
            checked(" always\n informal ").expect("fine"),
            "always informal"
        );
        assert_eq!(checked("  ").expect("the answer alone"), "");
        assert!(checked(&"x".repeat(501)).is_err());
    }
}
