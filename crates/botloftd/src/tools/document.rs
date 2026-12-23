//! `show_document` (spec 48): the bot shows the owner something to read, a
//! plan, a decision, a report, as a document the app draws in its own look
//! and opens in a reading panel, or shows one again, changed. It is a card
//! (spec 8.11) with a kind and a summary, so answers work the same.

use botloft_core::ids::ChatItemId;
use botloft_core::protocol::{
    CARD_BUTTONS_MAX, CARD_TITLE_MAX_CHARS, CardBlock, CardDocument, DOCUMENT_BLOCKS_MAX,
    DOCUMENT_SUMMARY_MAX_CHARS, DocumentKind, SHOW_DOCUMENT_TOOL,
};
use serde::Deserialize;
use serde_json::{Value, json};

use super::calls::explain;
use super::card::cells_as_text;
use crate::seat::Seat;
use crate::service::cards::{self, Show};
use crate::state::Daemon;

pub const SHOW_DOCUMENT: &str = SHOW_DOCUMENT_TOOL;

pub(super) fn tool() -> Value {
    let text = json!({ "type": "string" });
    json!({
        "name": SHOW_DOCUMENT,
        "title": "Show a document",
        "description": format!(
            "Shows the owner a document to read: a plan, a decision between options, a \
             report, a proposal, research or a form to fill in. Botloft draws it in its own \
             clean look and the owner reads it in a panel beside your chat, so use it instead \
             of a markdown file and instead of a long reply: an answer that would need \
             headings, a table or more than a few short paragraphs is a document, and your \
             reply then says in a line what you showed. Begin with the summary; then use heading \
             blocks for the sections, stats for the numbers that matter, steps for a plan, \
             options for a decision (mark the one you recommend, and give each an id so the \
             owner can choose it), a callout for a risk or a warning, image for a picture \
             you made or saved (a screenshot, a design), and checklist, table, chart or text \
             (markdown) where they fit. A button, a chosen option or the form \
             sent arrives later as the owner's message that starts with \"Answer on your \
             card <id>\"; each version takes one answer. Don't wait for it: carry on or end \
             your turn. To change a document, call it again with `document` and the whole \
             new content. At most {DOCUMENT_BLOCKS_MAX} blocks, {CARD_BUTTONS_MAX} buttons \
             (options with an id count) and one form."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "document": {
                    "type": "string",
                    "description": "The card_id of a document you showed, to show it again \
                        changed. Leave it out for a new document.",
                },
                "kind": {
                    "type": "string",
                    "enum": ["plan", "decision", "report", "proposal", "research", "form", "other"],
                },
                "title": {
                    "type": "string",
                    "maxLength": CARD_TITLE_MAX_CHARS,
                    "description": "One line, in the language the owner writes to you in.",
                },
                "summary": {
                    "type": "string",
                    "maxLength": DOCUMENT_SUMMARY_MAX_CHARS,
                    "description": "One short paragraph of plain text, in the owner's \
                        language: what this is and what matters most.",
                },
                "blocks": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": DOCUMENT_BLOCKS_MAX,
                    "description": "The document's parts, top to bottom. Each has a `type`: \
                        heading {text}; text {text} (markdown); callout {tone: \
                        info|success|warning|danger, title?, text}; stats {items: [{label, \
                        value, note?}]} (1 to 6 key numbers, value as short text like \
                        \"R$ 12.400\"); steps {items: [{title, text?, status?: \
                        todo|doing|done}]}; checklist {items: [{text, done?}]}; options \
                        {items: [{id?, title, text?, pros?: [..], cons?: [..], \
                        recommended?}]} (2 to 6); image {path, caption?} (a PNG, JPEG, GIF, \
                        WebP or SVG in the work folder or your own folder, as for share_file, \
                        up to 8 MB; up to 10); table {columns, rows}; chart {kind: \
                        bar|line, labels, series: [{name, values}], unit?}; buttons \
                        {buttons: [{id, label}]}; form {fields: [{id, label, kind: \
                        text|long_text|number|choice|check, options?, required?}], \
                        submit?}. Ids are short: letters, digits, - and _.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "type": {
                                "type": "string",
                                "enum": [
                                    "heading", "text", "callout", "stats", "steps",
                                    "checklist", "options", "image", "table", "chart", "buttons",
                                    "form",
                                ],
                            },
                            "text": text,
                            "tone": text,
                            "title": text,
                            "items": { "type": "array", "items": { "type": "object" } },
                            "path": text,
                            "caption": text,
                            "columns": { "type": "array", "items": text },
                            "rows": { "type": "array", "items": { "type": "array", "items": text } },
                            "kind": text,
                            "labels": { "type": "array", "items": text },
                            "series": { "type": "array", "items": { "type": "object" } },
                            "unit": text,
                            "buttons": { "type": "array", "items": { "type": "object" } },
                            "fields": { "type": "array", "items": { "type": "object" } },
                            "submit": text,
                        },
                        "required": ["type"],
                    },
                },
            },
            "required": ["kind", "title", "summary", "blocks"],
            "additionalProperties": false,
        },
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct DocumentArgs {
    #[serde(default)]
    document: Option<String>,
    kind: DocumentKind,
    title: String,
    summary: String,
    blocks: Vec<Value>,
}

pub(super) fn show(daemon: &Daemon, bot: &Seat, args: DocumentArgs) -> Result<Value, String> {
    let card = match args.document.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(id) => Some(id.parse::<ChatItemId>().map_err(|_| {
            format!("document must be the card_id show_document gave you, not \"{id}\"")
        })?),
    };
    let blocks = args
        .blocks
        .into_iter()
        .enumerate()
        .map(|(at, block)| {
            serde_json::from_value::<CardBlock>(cells_as_text(block))
                .map_err(|err| format!("block {}: {err}", at + 1))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let (id, version) = cards::show(
        daemon,
        bot,
        Show {
            card,
            title: args.title,
            blocks,
            document: Some(CardDocument {
                kind: args.kind,
                summary: args.summary,
            }),
        },
    )
    .map_err(explain)?;
    Ok(json!({
        "card_id": id,
        "version": version,
        "note": format!(
            "The owner sees the document in your chat and reads it in its own panel. A button \
             pressed, an option chosen or the form sent arrives later as their message that \
             starts with \"Answer on your card {id}\". To change it, call show_document again \
             with document \"{id}\"."
        ),
    }))
}
