//! Documents a bot shows the owner to read (spec 48): a card with a kind
//! and a summary, opened in its own reading panel, and the blocks made for
//! reading (sections, highlights, key numbers, steps, a checklist and
//! options to decide between), which cards take too.

use serde::{Deserialize, Serialize};

/// The bot's tool that shows a document; also the `tool` of a document's
/// conversation-list line, which tells it from a card's.
pub const SHOW_DOCUMENT_TOOL: &str = "show_document";
/// Largest page `documents.pdf` prints, in bytes: under the 16 MiB a
/// WebSocket frame takes, with room for the request around it.
pub const DOCUMENT_PDF_HTML_MAX: usize = 12 * 1024 * 1024;
/// Most blocks in one document.
pub const DOCUMENT_BLOCKS_MAX: usize = 60;
/// Largest document, as JSON.
pub const DOCUMENT_MAX_BYTES: usize = 64 * 1024;
/// Longest summary, in characters.
pub const DOCUMENT_SUMMARY_MAX_CHARS: usize = 600;
/// Longest callout, step or option text (markdown), in characters.
pub const DOCUMENT_NOTE_MAX_CHARS: usize = 1_000;
/// Longest line: a number's note, a pro, a con or a checklist item.
pub const DOCUMENT_LINE_MAX_CHARS: usize = 200;
/// Longest number in a stats block, as text ("R$ 12.400").
pub const DOCUMENT_STAT_VALUE_MAX_CHARS: usize = 30;
pub const DOCUMENT_STATS_MAX: usize = 6;
pub const DOCUMENT_STEPS_MAX: usize = 20;
pub const DOCUMENT_CHECKLIST_MAX: usize = 30;
/// Fewest and most options to decide between.
pub const DOCUMENT_OPTIONS_MIN: usize = 2;
pub const DOCUMENT_OPTIONS_MAX: usize = 6;
/// Most pictures in one card or document.
pub const DOCUMENT_IMAGES_MAX: usize = 10;
/// Largest picture, in bytes.
pub const DOCUMENT_IMAGE_MAX_BYTES: u64 = 8 * 1024 * 1024;
/// The pictures a card or document shows, by media type.
pub const DOCUMENT_IMAGE_TYPES: [&str; 5] = [
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/svg+xml",
];
/// Most pros, and most cons, of one option.
pub const DOCUMENT_POINTS_MAX: usize = 6;

/// What makes a card a document: what kind it is and what it says in short.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardDocument {
    pub kind: DocumentKind,
    /// One plain paragraph, shown in the chat and on top of the document.
    pub summary: String,
}

text_enum!(
    /// What a document is; it gives the icon, the color and the name.
    DocumentKind, "document kind" {
        Plan => "plan",
        Decision => "decision",
        Report => "report",
        Proposal => "proposal",
        Research => "research",
        Form => "form",
        Other => "other",
    }
);

text_enum!(
    CalloutTone, "callout tone" {
        Info => "info",
        Success => "success",
        Warning => "warning",
        Danger => "danger",
    }
);

/// A highlight without a tone is a plain note.
pub(crate) fn info_tone() -> CalloutTone {
    CalloutTone::Info
}

/// One key number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardStat {
    pub label: String,
    /// The number as text, with its unit: "R$ 12.400", "3 weeks".
    pub value: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub note: Option<String>,
}

text_enum!(
    StepStatus, "step status" {
        Todo => "todo",
        Doing => "doing",
        Done => "done",
    }
);

/// One numbered step of a plan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardStep {
    pub title: String,
    /// Markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub status: Option<StepStatus>,
}

/// One item of a checklist, only to read: the owner does not tick it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardCheck {
    pub text: String,
    #[serde(default)]
    pub done: bool,
}

/// One option of a decision. With an `id`, the owner can choose it: it
/// counts as one of the card's buttons, and the answer is its title.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CardOption {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub id: Option<String>,
    pub title: String,
    /// Markdown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub text: Option<String>,
    #[serde(default)]
    pub pros: Vec<String>,
    #[serde(default)]
    pub cons: Vec<String>,
    /// The bot's pick; one at most.
    #[serde(default)]
    pub recommended: bool,
}

/// `documents.pdf`: the page of a document, as the app built it, to print.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DocumentPdfParams {
    /// A whole HTML page, at most [`DOCUMENT_PDF_HTML_MAX`] bytes.
    pub html: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DocumentPdf {
    /// The PDF, base64.
    pub data: String,
}

/// Most documents `documents.list` gives back.
pub const DOCUMENTS_LIST_MAX: u32 = 50;

/// `documents.list`: a bot's documents, newest first (spec 48.5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DocumentsListParams {
    pub bot_id: crate::ids::BotId,
}
