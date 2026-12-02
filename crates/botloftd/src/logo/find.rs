//! Finding a crew's logo on its company's website (spec 43.4): the icons the
//! page names, the icons of its web app manifest and `/favicon.ico`, each
//! read with limits and kept only when it is a picture. The owner picks one.
//! Of the page only the start is read: site builders put a lot in it, and its
//! icons come first, in its head.

use std::io::Cursor;
use std::time::Duration;

use image::ImageReader;
use reqwest::redirect::Policy;
use reqwest::{Client, Url};
use serde_json::Value;

use super::{FORMATS, INPUT_MAX_BYTES, looks_like_svg};

const TIMEOUT: Duration = Duration::from_secs(10);
const REDIRECTS_MAX: usize = 3;
/// How much of the page is read.
const PAGE_MAX_BYTES: usize = 1024 * 1024;
const MANIFEST_MAX_BYTES: usize = 256 * 1024;
/// Icons tried, and kept, at most.
const TRIED_MAX: usize = 10;
pub const FOUND_MAX: usize = 6;
/// Smaller than this is a dot, not a logo.
const SIDE_MIN: u32 = 16;
/// How an SVG, which has no pixels, ranks among the others.
const SVG_SIDE: u32 = 512;

/// A picture found on the site, as it came.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Found {
    pub media_type: String,
    pub bytes: Vec<u8>,
    /// `0` for an SVG.
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum FindError {
    #[error("not a website address")]
    BadAddress,
    #[error("the website could not be opened")]
    Unreachable,
    #[error("no logo was found on the website")]
    Nothing,
}

/// How much of an answer is read.
#[derive(Debug, Clone, Copy)]
enum Limit {
    /// Its first bytes, up to this many; the rest is left unread.
    Start(usize),
    /// All of it, or nothing when it is longer: a cut picture or manifest
    /// is no use.
    Whole(usize),
}

/// An icon the page or its manifest names, with the size it says it has.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Named {
    url: Url,
    side: u32,
}

/// The pictures the site at `address` shows as its icon, biggest first.
pub async fn find(address: &str) -> Result<Vec<Found>, FindError> {
    let page = address_url(address)?;
    let client = Client::builder()
        .timeout(TIMEOUT)
        .redirect(Policy::limited(REDIRECTS_MAX))
        .user_agent(concat!("botloftd/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| FindError::Unreachable)?;
    let (page, html) = fetch(&client, page, Limit::Start(PAGE_MAX_BYTES))
        .await
        .ok_or(FindError::Unreachable)?;
    let html = String::from_utf8_lossy(&html);
    let mut named = icons_of(&html, &page);
    if let Some(manifest) = manifest_of(&html, &page)
        && let Some((manifest, text)) =
            fetch(&client, manifest, Limit::Whole(MANIFEST_MAX_BYTES)).await
    {
        named.extend(manifest_icons(&String::from_utf8_lossy(&text), &manifest));
    }
    if let Ok(favicon) = page.join("/favicon.ico") {
        named.push(Named {
            url: favicon,
            side: 16,
        });
    }
    named.sort_by_key(|icon| std::cmp::Reverse(icon.side));
    let mut seen = Vec::new();
    named.retain(|icon| {
        let new = !seen.contains(&icon.url);
        seen.push(icon.url.clone());
        new
    });

    let mut found = Vec::new();
    for icon in named.into_iter().take(TRIED_MAX) {
        if found.len() == FOUND_MAX {
            break;
        }
        let Some((_, bytes)) = fetch(&client, icon.url, Limit::Whole(INPUT_MAX_BYTES)).await else {
            continue;
        };
        if let Some(picture) = probe(bytes)
            && !found.iter().any(|kept: &Found| kept.bytes == picture.bytes)
        {
            found.push(picture);
        }
    }
    if found.is_empty() {
        return Err(FindError::Nothing);
    }
    found.sort_by_key(|picture| std::cmp::Reverse(side_of(picture)));
    Ok(found)
}

/// The page of `address`, `https://` when it says no scheme.
fn address_url(address: &str) -> Result<Url, FindError> {
    let address = address.trim();
    let full = if address.contains("://") {
        address.to_owned()
    } else {
        format!("https://{address}")
    };
    let url = Url::parse(&full).map_err(|_| FindError::BadAddress)?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none_or(str::is_empty) {
        return Err(FindError::BadAddress);
    }
    Ok(url)
}

/// One GET with `limit`: where it ended, after redirects, and its bytes,
/// or `None` when it failed or was longer than a `Whole` limit.
async fn fetch(client: &Client, url: Url, limit: Limit) -> Option<(Url, Vec<u8>)> {
    let mut response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let at = response.url().clone();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        bytes.extend_from_slice(&chunk);
        match limit {
            Limit::Start(max) if bytes.len() >= max => {
                bytes.truncate(max);
                break;
            }
            Limit::Whole(max) if bytes.len() > max => return None,
            _ => {}
        }
    }
    Some((at, bytes))
}

/// The picture, if `bytes` are one Botloft reads, at least 16 px wide.
fn probe(bytes: Vec<u8>) -> Option<Found> {
    if looks_like_svg(&bytes) {
        return Some(Found {
            media_type: "image/svg+xml".to_owned(),
            bytes,
            width: 0,
            height: 0,
        });
    }
    let reader = ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .ok()?;
    let format = reader.format().filter(|format| FORMATS.contains(format))?;
    let (width, height) = reader.into_dimensions().ok()?;
    (width.max(height) >= SIDE_MIN).then(|| Found {
        media_type: format.to_mime_type().to_owned(),
        bytes,
        width,
        height,
    })
}

fn side_of(picture: &Found) -> u32 {
    if picture.width == 0 {
        SVG_SIDE
    } else {
        picture.width.max(picture.height)
    }
}

/// Each `<link ...>` tag's attributes, names lowercased.
fn links(html: &str) -> Vec<Vec<(String, String)>> {
    let lower = html.to_ascii_lowercase();
    let mut tags = Vec::new();
    let mut at = 0;
    while let Some(open) = lower[at..].find("<link").map(|found| at + found) {
        let Some(close) = lower[open..].find('>').map(|found| open + found) else {
            break;
        };
        tags.push(attributes(&html[open + 5..close]));
        at = close + 1;
    }
    tags
}

/// `name="value"` pairs of a tag, quoted or not.
fn attributes(tag: &str) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    let mut rest = tag;
    while let Some(eq) = rest.find('=') {
        let name = rest[..eq]
            .rsplit(|c: char| c.is_whitespace() || c == '"' || c == '\'')
            .next()
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let after = rest[eq + 1..].trim_start();
        let (value, next) = match after.chars().next() {
            Some(quote @ ('"' | '\'')) => match after[1..].find(quote) {
                Some(end) => (&after[1..=end], &after[end + 2..]),
                None => (&after[1..], ""),
            },
            _ => {
                let end = after.find(char::is_whitespace).unwrap_or(after.len());
                let value = &after[..end];
                // `href=/x.ico/>`: the slash that closes the tag is not the address's.
                let value = match value.strip_suffix('/') {
                    Some(cut) if end == after.len() && !cut.is_empty() => cut,
                    _ => value,
                };
                (value, &after[end..])
            }
        };
        pairs.push((name, value.replace("&amp;", "&")));
        rest = next;
    }
    pairs
}

fn value<'a>(tag: &'a [(String, String)], name: &str) -> Option<&'a str> {
    tag.iter()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.as_str())
}

/// The biggest side a `sizes` value names (`"180x180"`, `"16x16 32x32"`).
fn largest(sizes: &str) -> Option<u32> {
    sizes
        .split_whitespace()
        .filter_map(|size| size.to_ascii_lowercase().split('x').next()?.parse().ok())
        .max()
}

/// The icons the page's `<link>` tags name.
fn icons_of(html: &str, page: &Url) -> Vec<Named> {
    links(html)
        .iter()
        .filter_map(|tag| {
            let rel = value(tag, "rel")?.to_ascii_lowercase();
            let rels: Vec<&str> = rel.split_whitespace().collect();
            let touch = rels.iter().any(|one| one.starts_with("apple-touch-icon"));
            if !touch && !rels.contains(&"icon") {
                return None;
            }
            let url = page.join(value(tag, "href")?.trim()).ok()?;
            let svg = url.path().to_ascii_lowercase().ends_with(".svg");
            let named = value(tag, "sizes").and_then(largest);
            let side = named.unwrap_or(if svg {
                SVG_SIDE
            } else if touch {
                180
            } else {
                32
            });
            Some(Named { url, side })
        })
        .collect()
}

/// The page's web app manifest, if it names one.
fn manifest_of(html: &str, page: &Url) -> Option<Url> {
    links(html).iter().find_map(|tag| {
        let rel = value(tag, "rel")?.to_ascii_lowercase();
        rel.split_whitespace()
            .any(|one| one == "manifest")
            .then(|| page.join(value(tag, "href")?.trim()).ok())
            .flatten()
    })
}

/// The icons a web app manifest lists.
fn manifest_icons(text: &str, manifest: &Url) -> Vec<Named> {
    let Ok(parsed) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let Some(icons) = parsed.get("icons").and_then(Value::as_array) else {
        return Vec::new();
    };
    icons
        .iter()
        .filter_map(|icon| {
            let url = manifest.join(icon.get("src")?.as_str()?.trim()).ok()?;
            let side = icon
                .get("sizes")
                .and_then(Value::as_str)
                .and_then(largest)
                .unwrap_or(192);
            Some(Named { url, side })
        })
        .collect()
}

#[cfg(test)]
#[path = "find_tests.rs"]
mod tests;
