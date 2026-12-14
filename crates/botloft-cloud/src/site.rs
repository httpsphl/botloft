//! The public site (spec 39): the files of `app/dist-site`, served at `/`.
//! Each language is a page made when the site is built (`/`, `/pt-BR/`,
//! `/es/`), so the server only hands out files, under a policy that lets
//! the page load nothing but its own.

use std::path::{Path, PathBuf};

use axum::extract::State;
use axum::http::{HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use crate::app::AppState;
use crate::statics::{found, send};

/// `[site]` in `cloud.toml`. Without it there is no site at `/` and no
/// `/download`.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Site {
    /// The built files of `app/dist-site`.
    pub dir: PathBuf,
    /// The releases page whose newest installers `/download/<system>` hands
    /// out (download.rs).
    #[serde(default = "default_releases")]
    pub releases: String,
}

fn default_releases() -> String {
    "https://github.com/httpsphl/botloft/releases".to_owned()
}

/// What the site may load: its own files. It talks to no one.
const POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self'; \
img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; \
base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

fn dir(state: &AppState) -> Option<&Path> {
    state.config.site.as_ref().map(|site| site.dir.as_path())
}

/// `GET /`
pub async fn index(State(state): State<AppState>) -> Response {
    send(dir(&state), "index.html", POLICY).await
}

/// Any other address no route took: a file of the site, where a path with
/// no file extension is a folder with its page (`/pt-BR/` is
/// `pt-BR/index.html`). An escaped character never names one of its files.
/// A page the site does not have gets its "not found" page (`missing`).
pub async fn other(State(state): State<AppState>, method: Method, uri: Uri) -> Response {
    if method != Method::GET && method != Method::HEAD {
        return StatusCode::NOT_FOUND.into_response();
    }
    let path = uri.path().trim_start_matches('/');
    let relative = page_of(path);
    if !path.contains('%')
        && !is_missing_page(&relative)
        && let Some(file) = found(dir(&state), &relative, POLICY).await
    {
        return file;
    }
    if method == Method::GET
        && is_page(path)
        && let Some(page) = missing(dir(&state), path).await
    {
        return page;
    }
    StatusCode::NOT_FOUND.into_response()
}

/// The first part of an address that has answers of its own (the account's
/// API, the phone's page, the downloads, the mark, `/health`): what they do
/// not know stays a bare 404, never the site's page.
const OWN: &[&str] = &["v1", "m", "download", "brand", "health"];

/// The name of the "not found" page in each language's folder.
const MISSING: &str = "404.html";

/// Whether `path` is an address of a page, as a browser asks for one: not
/// under a part with its own answers, and with no file extension but `.html`
/// (`/assets/x.js` missing stays a bare 404).
fn is_page(path: &str) -> bool {
    let first = path.split('/').next().unwrap_or("");
    if OWN.contains(&first) {
        return false;
    }
    Path::new(path)
        .extension()
        .is_none_or(|extension| extension == "html")
}

/// The "not found" page itself is never served as a page that was found.
/// The address is read as the file's path is built from it (`statics`): a
/// slash or a `.` part after the name reads the same file (`404.html/`,
/// `404.html/.`).
fn is_missing_page(relative: &str) -> bool {
    Path::new(relative)
        .components()
        .next_back()
        .is_some_and(|last| last.as_os_str() == MISSING)
}

/// The site's "not found" page (spec 39.5), in the language of the
/// address's folder as the site picks it (`/pt-BR/...`, `/es/...`, English
/// for the rest), with status 404, the site's policy and no cache. It is a
/// file of the built site, the same for every address: nothing of what was
/// asked for goes into it. `None` when the site has no such page.
async fn missing(dir: Option<&Path>, path: &str) -> Option<Response> {
    let folder = match path.split('/').next().unwrap_or("") {
        "pt-BR" => "pt-BR/",
        "es" => "es/",
        _ => "",
    };
    let mut page = match found(dir, &format!("{folder}{MISSING}"), POLICY).await {
        Some(page) => page,
        None => found(dir, MISSING, POLICY).await?,
    };
    *page.status_mut() = StatusCode::NOT_FOUND;
    let headers = page.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Some(page)
}

/// The file an address names: a folder stands for its `index.html`.
fn page_of(path: &str) -> String {
    if Path::new(path).extension().is_some() {
        return path.to_owned();
    }
    match path.trim_end_matches('/') {
        "" => "index.html".to_owned(),
        folder => format!("{folder}/index.html"),
    }
}

#[cfg(test)]
mod tests {
    use super::{is_missing_page, is_page, page_of};

    #[test]
    fn only_a_page_address_gets_the_missing_page() {
        for page in ["nothing", "fr/", "pt-BR/nada", "es/a/b/", "old.html"] {
            assert!(is_page(page), "{page}");
        }
        for not in [
            "v1/nothing",
            "v1",
            "m/x",
            "download",
            "download/a/b",
            "brand/x",
            "health/x",
            "assets/nothing.js",
            "nothing.png",
        ] {
            assert!(!is_page(not), "{not}");
        }
        assert!(is_missing_page("404.html"));
        assert!(is_missing_page("pt-BR/404.html"));
        assert!(is_missing_page("404.html/"));
        assert!(is_missing_page("pt-BR/404.html/"));
        assert!(is_missing_page("404.html/."));
        assert!(is_missing_page("pt-BR/404.html/./"));
        assert!(is_missing_page("pt-BR/./404.html"));
        assert!(!is_missing_page("x404.html"));
        assert!(!is_missing_page("pt-BR/index.html"));
    }

    #[test]
    fn a_folder_stands_for_its_page() {
        assert_eq!(page_of("pt-BR/"), "pt-BR/index.html");
        assert_eq!(page_of("es"), "es/index.html");
        assert_eq!(page_of("assets/index-abc.js"), "assets/index-abc.js");
        assert_eq!(page_of("og.png"), "og.png");
        assert_eq!(page_of(""), "index.html");
    }
}
