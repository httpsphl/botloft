//! The notes of a memory file, in the format its rules teach (spec 8.12):
//! `- 2026-11-13 (owner) Prefers short replies.`, with `until` and a day
//! when it stops being true. Anything else on a line is not a note.

use botloft_core::protocol::NoteFrom;
use jiff::civil::Date;

/// One note as the file has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Note {
    /// The line without its line break.
    pub line: String,
    pub day: String,
    pub until: Option<String>,
    pub from: NoteFrom,
    pub handle: Option<String>,
    pub text: String,
}

/// The notes of `text`, in its order, and how many other lines have text.
pub(crate) fn notes(text: &str) -> (Vec<Note>, u32) {
    let mut notes = Vec::new();
    let mut other = 0u32;
    for line in text.lines() {
        match note(line) {
            Some(note) => notes.push(note),
            None if !line.trim().is_empty() => other = other.saturating_add(1),
            None => {}
        }
    }
    (notes, other)
}

/// The line as a note, when it is one.
pub(crate) fn note(line: &str) -> Option<Note> {
    let rest = line.trim_start();
    let rest = rest
        .strip_prefix("- ")
        .or_else(|| rest.strip_prefix("* "))?
        .trim_start();
    let (day, rest) = rest.split_at_checked(10)?;
    day.parse::<Date>().ok()?;
    let rest = rest.trim_start().strip_prefix('(')?;
    let (inside, text) = rest.split_once(')')?;
    let text = text.trim();
    if text.is_empty() {
        return None;
    }
    let mut parts = inside.split(',').map(str::trim);
    let (from, handle) = origin(parts.next()?)?;
    let until = parts.find_map(|part| {
        let day = part.strip_prefix("until")?.trim();
        day.parse::<Date>().ok().map(|_| day.to_owned())
    });
    Some(Note {
        line: line.to_owned(),
        day: day.to_owned(),
        until,
        from,
        handle,
        text: text.to_owned(),
    })
}

fn origin(word: &str) -> Option<(NoteFrom, Option<String>)> {
    if word.is_empty() {
        return None;
    }
    if let Some(handle) = word.strip_prefix('@') {
        return Some((NoteFrom::Agent, Some(handle.to_owned())));
    }
    let from = match word.to_ascii_lowercase().as_str() {
        "owner" => NoteFrom::Owner,
        "me" => NoteFrom::Me,
        "page" => NoteFrom::Page,
        _ => NoteFrom::Other,
    };
    Some((from, None))
}

#[cfg(test)]
mod tests;
