//! A bot's documents (spec 48): `documents.list`, to find one again, and
//! `documents.pdf`, a document's page, as the app built it, printed to PDF
//! by the agents' browser. That one waits for the browser: the connection
//! answers it aside.

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    CardBlock, ChatItem, DOCUMENT_IMAGE_MAX_BYTES, DOCUMENT_IMAGE_TYPES, DOCUMENT_PDF_HTML_MAX,
    DOCUMENTS_LIST_MAX, DocumentPdf, DocumentPdfParams, DocumentsListParams,
};
use botloft_core::validate::ValidationError;

use super::{ApiError, ApiResult, bots, files};
use crate::browser::BrowserError;
use crate::state::Daemon;

pub fn pdf(daemon: &Daemon, params: DocumentPdfParams) -> ApiResult<DocumentPdf> {
    if params.html.trim().is_empty() || params.html.len() > DOCUMENT_PDF_HTML_MAX {
        return Err(ApiError::Validation(ValidationError(format!(
            "html takes 1 to {} MiB",
            DOCUMENT_PDF_HTML_MAX / (1024 * 1024)
        ))));
    }
    let printed = tokio::runtime::Handle::current().block_on(daemon.browsers.pdf(&params.html));
    match printed {
        Ok(data) => Ok(DocumentPdf { data }),
        // The app offers the page instead (spec 48.6).
        Err(err @ BrowserError::NotFound) => Err(ApiError::Rule {
            reason: "no_browser",
            message: err.to_string(),
        }),
        Err(err) => Err(ApiError::Conflict(format!(
            "could not print the document: {err}"
        ))),
    }
}

/// The bot's documents, newest first, at most [`DOCUMENTS_LIST_MAX`]; also
/// an archived bot's, whose chat stays readable.
pub fn list(daemon: &Daemon, params: DocumentsListParams) -> ApiResult<Vec<ChatItem>> {
    let store = daemon.store();
    bots::find(&store, &params.bot_id)?;
    Ok(store.documents(&params.bot_id, DOCUMENTS_LIST_MAX)?)
}

/// The pictures of a card or document (spec 48.3): each must be a file the
/// bot could share (`share_file`'s rule), a picture, and at most
/// [`DOCUMENT_IMAGE_MAX_BYTES`]. The block keeps the file as found here.
pub(crate) fn pictures(
    daemon: &Daemon,
    bot: &BotId,
    blocks: Vec<CardBlock>,
) -> ApiResult<Vec<CardBlock>> {
    blocks
        .into_iter()
        .map(|block| {
            let CardBlock::Image { path, caption, .. } = block else {
                return Ok(block);
            };
            let refused = |why: String| ApiError::Validation(ValidationError(why));
            let file = files::shared(daemon, bot, &path)
                .map_err(|err| refused(format!("the picture {path}: {err}")))?;
            if !DOCUMENT_IMAGE_TYPES.contains(&file.media_type.as_str()) {
                return Err(refused(format!(
                    "{} is not a picture: use a PNG, JPEG, GIF, WebP or SVG file",
                    file.name
                )));
            }
            if file.size > DOCUMENT_IMAGE_MAX_BYTES {
                return Err(refused(format!(
                    "{} is too big: keep pictures under {} MB",
                    file.name,
                    DOCUMENT_IMAGE_MAX_BYTES / (1024 * 1024)
                )));
            }
            Ok(CardBlock::Image {
                path: file.path.clone(),
                caption,
                file: Some(file),
            })
        })
        .collect()
}
