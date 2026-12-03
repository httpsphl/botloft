//! What a document holds (spec 48): its summary and the blocks made for
//! reading, which cards take too.

use std::collections::HashSet;

use super::{Shape, check_as, fail, id, label};
use crate::protocol::{
    CARD_BUTTONS_MAX, CARD_LABEL_MAX_CHARS, CARD_TITLE_MAX_CHARS, CardBlock, CardCheck, CardOption,
    CardStat, CardStep, DOCUMENT_CHECKLIST_MAX, DOCUMENT_IMAGES_MAX, DOCUMENT_LINE_MAX_CHARS,
    DOCUMENT_NOTE_MAX_CHARS, DOCUMENT_OPTIONS_MAX, DOCUMENT_OPTIONS_MIN, DOCUMENT_POINTS_MAX,
    DOCUMENT_STAT_VALUE_MAX_CHARS, DOCUMENT_STATS_MAX, DOCUMENT_STEPS_MAX,
    DOCUMENT_SUMMARY_MAX_CHARS,
};

/// Longest path of a picture, in characters.
const IMAGE_PATH_MAX_CHARS: usize = 1_000;
use crate::validate::ValidationError;

/// Checks and tidies a document: the title, the summary and the blocks.
pub fn check_document(
    title: &str,
    summary: &str,
    blocks: Vec<CardBlock>,
) -> Result<(String, String, Vec<CardBlock>), ValidationError> {
    let summary = summary.split_whitespace().collect::<Vec<_>>().join(" ");
    if summary.is_empty() || summary.chars().count() > DOCUMENT_SUMMARY_MAX_CHARS {
        return Err(fail(format!(
            "summary takes 1 to {DOCUMENT_SUMMARY_MAX_CHARS} characters"
        )));
    }
    let (title, blocks) = check_as(Shape::Document, title, blocks)?;
    Ok((title, summary, blocks))
}

/// Markdown of 1 to `max` characters.
fn note(what: &str, value: &str, max: usize) -> Result<String, ValidationError> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max {
        return Err(fail(format!("{what} takes 1 to {max} characters")));
    }
    Ok(value.to_owned())
}

/// Optional markdown: absent or blank is none.
fn maybe_note(what: &str, value: Option<String>) -> Result<Option<String>, ValidationError> {
    match value.as_deref().map(str::trim) {
        None | Some("") => Ok(None),
        Some(text) => note(what, text, DOCUMENT_NOTE_MAX_CHARS).map(Some),
    }
}

/// A list of `min` to `max` entries.
fn count<T>(what: &str, items: &[T], min: usize, max: usize) -> Result<(), ValidationError> {
    if (min..=max).contains(&items.len()) {
        Ok(())
    } else {
        Err(fail(format!("{what} takes {min} to {max} items")))
    }
}

/// One of the blocks made for documents. `buttons` counts the options the
/// owner can choose, which share the card's buttons and ids.
pub(super) fn block(
    block: CardBlock,
    ids: &mut HashSet<String>,
    buttons: &mut usize,
    images: &mut usize,
) -> Result<CardBlock, ValidationError> {
    Ok(match block {
        CardBlock::Heading { text } => CardBlock::Heading {
            text: label("a heading", &text, CARD_TITLE_MAX_CHARS)?,
        },
        CardBlock::Callout { tone, title, text } => CardBlock::Callout {
            tone,
            title: match title.as_deref().map(str::trim) {
                None | Some("") => None,
                Some(title) => Some(label("a callout's title", title, CARD_LABEL_MAX_CHARS)?),
            },
            text: note("a callout", &text, DOCUMENT_NOTE_MAX_CHARS)?,
        },
        CardBlock::Stats { items } => {
            count("stats", &items, 1, DOCUMENT_STATS_MAX)?;
            CardBlock::Stats {
                items: items.into_iter().map(stat).collect::<Result<_, _>>()?,
            }
        }
        CardBlock::Steps { items } => {
            count("steps", &items, 1, DOCUMENT_STEPS_MAX)?;
            CardBlock::Steps {
                items: items.into_iter().map(step).collect::<Result<_, _>>()?,
            }
        }
        CardBlock::Checklist { items } => {
            count("a checklist", &items, 1, DOCUMENT_CHECKLIST_MAX)?;
            let items = items
                .into_iter()
                .map(|one| {
                    Ok(CardCheck {
                        text: label("a checklist item", &one.text, DOCUMENT_LINE_MAX_CHARS)?,
                        done: one.done,
                    })
                })
                .collect::<Result<_, ValidationError>>()?;
            CardBlock::Checklist { items }
        }
        CardBlock::Options { items } => options(items, ids, buttons)?,
        CardBlock::Image { path, caption, .. } => {
            *images += 1;
            if *images > DOCUMENT_IMAGES_MAX {
                return Err(fail(format!("at most {DOCUMENT_IMAGES_MAX} pictures")));
            }
            CardBlock::Image {
                path: label("a picture's path", &path, IMAGE_PATH_MAX_CHARS)?,
                caption: match caption.as_deref().map(str::trim) {
                    None | Some("") => None,
                    Some(text) => Some(label("a caption", text, DOCUMENT_LINE_MAX_CHARS)?),
                },
                // The daemon finds the file; never the bot's word for it.
                file: None,
            }
        }
        other => other,
    })
}

fn stat(stat: CardStat) -> Result<CardStat, ValidationError> {
    Ok(CardStat {
        label: label("a number's label", &stat.label, CARD_LABEL_MAX_CHARS)?,
        value: label("a number", &stat.value, DOCUMENT_STAT_VALUE_MAX_CHARS)?,
        note: match stat.note.as_deref().map(str::trim) {
            None | Some("") => None,
            Some(text) => Some(label("a number's note", text, DOCUMENT_LINE_MAX_CHARS)?),
        },
    })
}

fn step(step: CardStep) -> Result<CardStep, ValidationError> {
    Ok(CardStep {
        title: label("a step's title", &step.title, CARD_TITLE_MAX_CHARS)?,
        text: maybe_note("a step's text", step.text)?,
        status: step.status,
    })
}

fn options(
    items: Vec<CardOption>,
    ids: &mut HashSet<String>,
    buttons: &mut usize,
) -> Result<CardBlock, ValidationError> {
    count(
        "options",
        &items,
        DOCUMENT_OPTIONS_MIN,
        DOCUMENT_OPTIONS_MAX,
    )?;
    if items.iter().filter(|one| one.recommended).count() > 1 {
        return Err(fail("recommend one option at most"));
    }
    let mut kept = Vec::with_capacity(items.len());
    for one in items {
        let id = match one.id.as_deref().map(str::trim) {
            None | Some("") => None,
            Some(value) => {
                *buttons += 1;
                if *buttons > CARD_BUTTONS_MAX {
                    return Err(fail(format!(
                        "at most {CARD_BUTTONS_MAX} buttons, counting the options with an id"
                    )));
                }
                Some(id(value, ids)?)
            }
        };
        let points = |what: &str, list: Vec<String>| {
            if list.len() > DOCUMENT_POINTS_MAX {
                return Err(fail(format!(
                    "an option takes at most {DOCUMENT_POINTS_MAX} {what}"
                )));
            }
            list.iter()
                .map(|line| label(what, line, DOCUMENT_LINE_MAX_CHARS))
                .collect::<Result<Vec<_>, _>>()
        };
        kept.push(CardOption {
            id,
            title: label("an option's title", &one.title, CARD_LABEL_MAX_CHARS)?,
            text: maybe_note("an option's text", one.text)?,
            pros: points("pros", one.pros)?,
            cons: points("cons", one.cons)?,
            recommended: one.recommended,
        });
    }
    Ok(CardBlock::Options { items: kept })
}
