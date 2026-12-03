//! Every text a card or a document says, for what must pass over all of it,
//! such as hiding the values of an agent's keys (spec 32.6).

use crate::protocol::{CardBlock, CardItem};

/// Calls `f` on the title, the summary and each text of the blocks: the
/// markdown, the cells and what the document blocks say. Labels of
/// buttons, fields and charts are left alone.
pub fn each_text(card: &mut CardItem, mut f: impl FnMut(&mut String)) {
    f(&mut card.title);
    if let Some(document) = &mut card.document {
        f(&mut document.summary);
    }
    for block in &mut card.blocks {
        block_texts(block, &mut f);
    }
}

fn block_texts(block: &mut CardBlock, f: &mut impl FnMut(&mut String)) {
    match block {
        CardBlock::Text { text } | CardBlock::Heading { text } => f(text),
        CardBlock::Table { rows, .. } => rows.iter_mut().flatten().for_each(f),
        CardBlock::Callout { title, text, .. } => {
            title.iter_mut().for_each(&mut *f);
            f(text);
        }
        CardBlock::Stats { items } => {
            for one in items {
                f(&mut one.label);
                f(&mut one.value);
                one.note.iter_mut().for_each(&mut *f);
            }
        }
        CardBlock::Steps { items } => {
            for one in items {
                f(&mut one.title);
                one.text.iter_mut().for_each(&mut *f);
            }
        }
        CardBlock::Checklist { items } => items.iter_mut().for_each(|one| f(&mut one.text)),
        CardBlock::Options { items } => {
            for one in items {
                f(&mut one.title);
                one.text.iter_mut().for_each(&mut *f);
                one.pros.iter_mut().chain(&mut one.cons).for_each(&mut *f);
            }
        }
        CardBlock::Image { caption, .. } => caption.iter_mut().for_each(&mut *f),
        CardBlock::Chart { .. } | CardBlock::Buttons { .. } | CardBlock::Form { .. } => {}
    }
}
