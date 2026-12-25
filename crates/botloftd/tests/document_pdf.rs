//! `documents.pdf` (spec 48.6): a document's page printed to PDF by the
//! agents' browser, started just for it. The printing needs a real browser
//! and is skipped where there is none; the limits are checked everywhere.

mod common;

use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use common::TestDaemon;
use serde_json::json;

/// Longer than the daemon itself waits for the browser to start (30 s) and
/// to print: the first start on a new machine is slow, on macOS above all.
const PRINT_WAIT: Duration = Duration::from_secs(90);

const PAGE: &str = r#"<!doctype html>
<html data-theme="light"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>@page { size: A4; margin: 14mm } body { font-family: sans-serif } .band { background: #fde7d9; padding: 12px }</style>
</head><body><h1>Where to sell</h1><p class="band">Two ways; the own shop is cheaper.</p></body></html>"#;

#[tokio::test(flavor = "multi_thread")]
async fn a_page_is_printed_to_pdf() {
    if botloftd::browser::find_program("").is_none() {
        eprintln!("no browser is installed; skipping");
        return;
    }
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    app.wait_up_to(PRINT_WAIT);
    let printed = app
        .call("documents.pdf", json!({ "html": PAGE }))
        .await
        .expect("printed");
    let bytes = BASE64
        .decode(printed["data"].as_str().expect("data"))
        .expect("base64");
    assert!(
        bytes.starts_with(b"%PDF-"),
        "{:?}",
        &bytes[..bytes.len().min(16)]
    );
    // The page's `@page` size: A4 is about 595 by 842 points.
    let text = String::from_utf8_lossy(&bytes);
    let size = media_box(&text).expect("a page size");
    assert!(
        (594.0..596.0).contains(&size.0) && (841.0..843.0).contains(&size.1),
        "{size:?}"
    );

    // The browser is started for each one and closes after it.
    let again = app
        .call("documents.pdf", json!({ "html": PAGE }))
        .await
        .expect("printed again");
    assert!(again["data"].as_str().is_some_and(|data| !data.is_empty()));
}

#[tokio::test]
async fn an_empty_or_huge_page_is_refused() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let empty = app
        .call("documents.pdf", json!({ "html": "  " }))
        .await
        .expect_err("empty");
    assert!(
        empty.message.contains("html takes 1 to 12 MiB"),
        "{}",
        empty.message
    );
    let huge = "a".repeat(12 * 1024 * 1024 + 1);
    let err = app
        .call("documents.pdf", json!({ "html": huge }))
        .await
        .expect_err("huge");
    assert!(
        err.message.contains("html takes 1 to 12 MiB"),
        "{}",
        err.message
    );
}

/// The width and height of the first page, from its `/MediaBox`.
fn media_box(pdf: &str) -> Option<(f64, f64)> {
    let start = pdf.find("/MediaBox")?;
    let open = start + pdf[start..].find('[')? + 1;
    let close = open + pdf[open..].find(']')?;
    let numbers: Vec<f64> = pdf[open..close]
        .split_whitespace()
        .filter_map(|one| one.parse().ok())
        .collect();
    match numbers.as_slice() {
        [x0, y0, x1, y1] => Some((x1 - x0, y1 - y0)),
        _ => None,
    }
}
