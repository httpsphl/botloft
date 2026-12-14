//! A document printed to PDF (spec 48.6): the page the app built, in the
//! agents' browser (21.2) started just for it, without a window, on a
//! profile of its own. One at a time; the browser closes when it is done.
//! Nothing of the page or the PDF goes to the log.

use serde_json::{Value, json};
use tracing::debug;

use super::cdp::Cdp;
use super::{BrowserError, Browsers, launch, program};

/// The profile the printing browser uses, beside the agents' ones (theirs
/// are named by bot id, which never starts with `_`).
pub(super) const PROFILE: &str = "_pdf";

impl Browsers {
    /// `html` printed to PDF, base64.
    pub async fn pdf(&self, html: &str) -> Result<String, BrowserError> {
        let program = program::find(&self.settings.path).ok_or(BrowserError::NotFound)?;
        let _one_at_a_time = self.printing.lock().await;
        let (process, url) = launch::launch(&program, &self.profiles.join(PROFILE)).await?;
        let printed = print(&url, html).await;
        // The process ends with it.
        drop(process);
        debug!(ok = printed.is_ok(), "browser: printed a document");
        printed
    }
}

async fn print(url: &str, html: &str) -> Result<String, BrowserError> {
    // Kept until the end, so the connection keeps somewhere to put events.
    let (cdp, _events) = Cdp::connect(url).await?;
    let target = cdp
        .call(None, "Target.createTarget", json!({ "url": "about:blank" }))
        .await?;
    let target = text(&target, "targetId")?;
    let attached = cdp
        .call(
            None,
            "Target.attachToTarget",
            json!({ "targetId": target, "flatten": true }),
        )
        .await?;
    let session = text(&attached, "sessionId")?;
    let page = Some(session.as_str());
    let tree = cdp.call(page, "Page.getFrameTree", json!({})).await?;
    let frame = tree
        .pointer("/frameTree/frame/id")
        .and_then(Value::as_str)
        .ok_or_else(|| BrowserError::Page("the page has no frame".to_owned()))?;
    cdp.call(
        page,
        "Page.setDocumentContent",
        json!({ "frameId": frame, "html": html }),
    )
    .await?;
    // The fonts inside the page, before it prints.
    cdp.call(
        page,
        "Runtime.evaluate",
        json!({ "expression": "document.fonts.ready.then(() => true)", "awaitPromise": true }),
    )
    .await?;
    let printed = cdp
        .call(
            page,
            "Page.printToPDF",
            json!({
                "printBackground": true,
                "preferCSSPageSize": true,
                "displayHeaderFooter": false,
            }),
        )
        .await?;
    let data = text(&printed, "data")?;
    if data.is_empty() {
        return Err(BrowserError::Page("the browser printed nothing".to_owned()));
    }
    Ok(data)
}

fn text(value: &Value, key: &str) -> Result<String, BrowserError> {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| BrowserError::Page(format!("the browser gave no {key}")))
}
