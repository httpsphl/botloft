//! A card as markdown, where it cannot be shown as itself (spec 8.11, 48.4).

use crate::protocol::{CardBlock, CardItem, StepStatus};

/// The card as markdown, for where it cannot be shown as itself (the
/// phone, the bot's history search): the title, a document's summary, the
/// text and the tables, a chart as a table and the document blocks as
/// headings and lists. Its buttons and form are left out. The marks are
/// signs, not words, so they read the same in every language.
pub fn as_markdown(card: &CardItem) -> String {
    let mut parts = vec![format!("**{}**", card.title)];
    if let Some(document) = &card.document {
        parts.push(format!("_{}_", document.summary));
    }
    for block in &card.blocks {
        match block {
            CardBlock::Text { text } => parts.push(text.clone()),
            CardBlock::Table { columns, rows } => parts.push(markdown_table(columns, rows)),
            CardBlock::Chart {
                labels,
                series,
                unit,
                ..
            } => {
                let mut columns = vec![unit.clone().unwrap_or_default()];
                columns.extend(series.iter().map(|one| one.name.clone()));
                let rows: Vec<Vec<String>> = labels
                    .iter()
                    .enumerate()
                    .map(|(at, label)| {
                        let mut row = vec![label.clone()];
                        row.extend(series.iter().map(|one| {
                            one.values
                                .get(at)
                                .copied()
                                .flatten()
                                .map_or_else(String::new, |value| value.to_string())
                        }));
                        row
                    })
                    .collect();
                parts.push(markdown_table(&columns, &rows));
            }
            CardBlock::Buttons { .. } | CardBlock::Form { .. } => {}
            other => parts.push(document_block(other)),
        }
    }
    parts.join("\n\n")
}

/// One of the blocks made for documents (spec 48.3).
fn document_block(block: &CardBlock) -> String {
    match block {
        CardBlock::Heading { text } => format!("### {text}"),
        CardBlock::Callout { title, text, .. } => {
            let text = match title {
                Some(title) => format!("**{title}** {text}"),
                None => text.clone(),
            };
            quoted(&text)
        }
        CardBlock::Stats { items } => items
            .iter()
            .map(|one| match &one.note {
                Some(note) => format!("- **{}:** {} ({note})", one.label, one.value),
                None => format!("- **{}:** {}", one.label, one.value),
            })
            .collect::<Vec<_>>()
            .join("\n"),
        CardBlock::Steps { items } => items
            .iter()
            .enumerate()
            .map(|(at, one)| {
                let done = if one.status == Some(StepStatus::Done) {
                    " ✓"
                } else {
                    ""
                };
                match &one.text {
                    Some(text) => format!("{}. **{}**{done}: {}", at + 1, one.title, flat(text)),
                    None => format!("{}. **{}**{done}", at + 1, one.title),
                }
            })
            .collect::<Vec<_>>()
            .join("\n"),
        CardBlock::Checklist { items } => items
            .iter()
            .map(|one| format!("- [{}] {}", if one.done { "x" } else { " " }, one.text))
            .collect::<Vec<_>>()
            .join("\n"),
        CardBlock::Options { items } => items
            .iter()
            .map(|one| {
                let star = if one.recommended { " ★" } else { "" };
                let mut lines = vec![format!("**{}**{star}", one.title)];
                lines.extend(one.text.iter().map(|text| flat(text)));
                lines.extend(one.pros.iter().map(|pro| format!("- + {pro}")));
                lines.extend(one.cons.iter().map(|con| format!("- − {con}")));
                lines.join("\n")
            })
            .collect::<Vec<_>>()
            .join("\n\n"),
        // The phone cannot open the bot's files: the caption, or the name.
        CardBlock::Image {
            path,
            caption,
            file,
        } => {
            let name = file.as_ref().map_or_else(
                || path.rsplit(['/', '\\']).next().unwrap_or(path).to_owned(),
                |file| file.name.clone(),
            );
            format!("🖼 {}", caption.as_deref().unwrap_or(&name))
        }
        _ => String::new(),
    }
}

/// Text inside a list or a line: its own line breaks as spaces.
fn flat(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn quoted(text: &str) -> String {
    text.lines()
        .map(|line| format!("> {line}"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn markdown_table(columns: &[String], rows: &[Vec<String>]) -> String {
    let cell = |text: &str| text.replace('|', "\\|").replace('\n', " ");
    let line = |cells: Vec<String>| format!("| {} |", cells.join(" | "));
    let mut lines = vec![
        line(columns.iter().map(|one| cell(one)).collect()),
        line(columns.iter().map(|_| "---".to_owned()).collect()),
    ];
    lines.extend(
        rows.iter()
            .map(|row| line(row.iter().map(|one| cell(one)).collect())),
    );
    lines.join("\n")
}
