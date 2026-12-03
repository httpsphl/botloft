//! `documents.pdf` (spec 48.6): a document's page, as the app built it,
//! printed to PDF by the agents' browser. It waits for the browser: the
//! connection answers it aside.

use botloft_core::protocol::{DOCUMENT_PDF_HTML_MAX, DocumentPdf, DocumentPdfParams};
use botloft_core::validate::ValidationError;

use super::{ApiError, ApiResult};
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
