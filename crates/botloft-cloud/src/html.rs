//! What a page or an e-mail needs of HTML: escaping what a person or the app
//! typed, and Botloft's mark.

use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use axum::response::IntoResponse;

/// Botloft's mark (spec 44.8): the Maker's white sparkle with its soft
/// outline, which reads on the light card and on the dark one.
const MARK: &[u8] = include_bytes!("../assets/mark.png");

/// `text` as it can sit in HTML, in a text or in an attribute.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c => out.push(c),
        }
    }
    out
}

/// `GET /brand/mark.png`: the same image for the pages and the e-mails. It
/// also answers the flame's old address, which e-mails sent before ask for.
pub async fn mark() -> impl IntoResponse {
    (
        [
            (CONTENT_TYPE, "image/png"),
            (CACHE_CONTROL, "public, max-age=86400"),
        ],
        MARK,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_a_person_typed_cannot_become_markup() {
        assert_eq!(
            escape("<b onclick=\"x\">&'"),
            "&lt;b onclick=&quot;x&quot;&gt;&amp;&#39;"
        );
        assert_eq!(escape("PC da Ana"), "PC da Ana");
    }

    #[test]
    fn the_mark_is_a_png() {
        assert_eq!(&MARK[..8], b"\x89PNG\r\n\x1a\n");
    }
}
