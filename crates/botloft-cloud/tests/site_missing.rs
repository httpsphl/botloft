//! The site's "not found" page (spec 39.5): what a browser gets for a page
//! the site does not have, and what everything else still gets.

mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use botloft_cloud::Site;
use common::server_with;

/// A built site with its pages and, with `missing`, its "not found" pages.
fn folder(missing: bool) -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("dir");
    let mut files = vec![
        ("index.html", "<p>en"),
        ("es/index.html", "<p>es"),
        ("assets/site-abc123.js", "console.log(1)"),
    ];
    if missing {
        files.extend([
            ("404.html", "<p>missing en"),
            ("pt-BR/404.html", "<p>missing pt-BR"),
            ("es/404.html", "<p>missing es"),
        ]);
    }
    for (path, text) in files {
        let file = dir.path().join(path);
        std::fs::create_dir_all(file.parent().expect("parent")).expect("folders");
        std::fs::write(file, text).expect("file");
    }
    dir
}

fn site(dir: &tempfile::TempDir) -> Site {
    Site {
        dir: dir.path().to_path_buf(),
        releases: "https://example.com/releases".to_owned(),
    }
}

fn header_of(reply: &common::Reply, name: header::HeaderName) -> String {
    reply
        .headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned()
}

/// A page the site does not have: its own "not found" page in the language
/// of the address, as a 404 that no cache keeps, saying nothing of the
/// address. What has answers of its own answers as before.
#[tokio::test]
async fn an_unknown_page_gets_the_sites_not_found_page() {
    let dir = folder(true);
    let s = server_with(|c| c.site = Some(site(&dir)));

    for (address, language) in [
        ("/nothing", "en"),
        ("/fr/", "en"),
        ("/old.html", "en"),
        ("/404.html", "en"),
        ("/404.html/", "en"),
        ("/404.html/.", "en"),
        ("/pt-BR/nada", "pt-BR"),
        ("/pt-BR/a/b/", "pt-BR"),
        ("/pt-BR/404.html", "pt-BR"),
        ("/pt-BR/404.html/", "pt-BR"),
        ("/pt-BR/404.html/./", "pt-BR"),
        ("/es/nada", "es"),
        ("/%3Cb%3Eechoed", "en"),
    ] {
        let page = s.get(address).await;
        assert_eq!(page.status, StatusCode::NOT_FOUND, "{address}");
        assert!(
            page.body.ends_with(&format!("<p>missing {language}")),
            "{address}"
        );
        // Nothing of the address comes back.
        assert!(!page.body.contains("nada"));
        assert!(!page.body.contains("echoed"));
        assert_eq!(
            header_of(&page, header::CONTENT_TYPE),
            "text/html; charset=utf-8"
        );
        assert_eq!(header_of(&page, header::CACHE_CONTROL), "no-store");
        let policy = header_of(&page, header::CONTENT_SECURITY_POLICY);
        assert!(policy.contains("default-src 'none'") && policy.contains("script-src 'self'"));
        assert_eq!(header_of(&page, header::X_CONTENT_TYPE_OPTIONS), "nosniff");
        assert_eq!(header_of(&page, header::REFERRER_POLICY), "no-referrer");
    }

    // A known page is still the page.
    let known = s.get("/es/").await;
    assert_eq!(known.status, StatusCode::OK);
    assert!(known.body.ends_with("<p>es"));
    // The API, the phone's page, the downloads, the files and other methods
    // answer as before: a bare 404.
    for missing in [
        "/v1/nothing",
        "/v1",
        "/m/nothing.js",
        "/download",
        "/brand/x",
        "/health/x",
        "/assets/nothing.js",
    ] {
        let reply = s.get(missing).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{missing}");
        assert_eq!(reply.body, "", "{missing}");
    }
    for method in ["HEAD", "POST"] {
        let request = Request::builder()
            .method(method)
            .uri("/nothing")
            .body(Body::empty())
            .expect("request");
        let reply = s.send(request).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{method}");
        assert_eq!(reply.body, "", "{method}");
    }
}

/// A site built before it had the page: a bare 404, as before.
#[tokio::test]
async fn a_site_without_the_page_answers_a_bare_404() {
    let dir = folder(false);
    let s = server_with(|c| c.site = Some(site(&dir)));
    for address in ["/nothing", "/pt-BR/nada"] {
        let reply = s.get(address).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{address}");
        assert_eq!(reply.body, "", "{address}");
    }
    assert_eq!(s.get("/").await.status, StatusCode::OK);
}
