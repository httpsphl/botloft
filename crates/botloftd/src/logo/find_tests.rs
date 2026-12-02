use axum::Router;
use axum::http::header;
use axum::response::IntoResponse;
use axum::routing::get;
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};

use super::*;

fn png(side: u32) -> Vec<u8> {
    let picture = RgbaImage::from_pixel(side, side, Rgba([20, 40, 200, 255]));
    let mut out = Vec::new();
    DynamicImage::ImageRgba8(picture)
        .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
        .expect("png");
    out
}

fn page() -> Url {
    Url::parse("https://example.com/about/").expect("url")
}

#[test]
fn an_address_without_a_scheme_is_https() {
    assert_eq!(
        address_url(" example.com ").map(String::from),
        Ok("https://example.com/".to_owned())
    );
    assert_eq!(address_url("ftp://example.com"), Err(FindError::BadAddress));
    assert_eq!(address_url(""), Err(FindError::BadAddress));
}

#[test]
fn the_page_names_its_icons_and_manifest() {
    let html = r#"<html><head>
        <LINK REL="apple-touch-icon" href="/touch.png">
        <link rel='icon' sizes='16x16 48x48' href='icons/small.png?v=1&amp;b=2'>
        <link rel="icon" type="image/svg+xml" href="https://cdn.example.com/mark.svg" />
        <link rel=icon href=/plain.ico/>
        <link rel="stylesheet" href="/site.css">
        <link rel="manifest" href="/site.webmanifest">
        </head></html>"#;
    let named = icons_of(html, &page());
    let urls: Vec<(String, u32)> = named
        .iter()
        .map(|icon| (icon.url.to_string(), icon.side))
        .collect();
    assert_eq!(
        urls,
        vec![
            ("https://example.com/touch.png".to_owned(), 180),
            (
                "https://example.com/about/icons/small.png?v=1&b=2".to_owned(),
                48
            ),
            ("https://cdn.example.com/mark.svg".to_owned(), 512),
            ("https://example.com/plain.ico".to_owned(), 32),
        ]
    );
    assert_eq!(
        manifest_of(html, &page()).map(String::from),
        Some("https://example.com/site.webmanifest".to_owned())
    );
}

#[test]
fn a_manifest_lists_its_icons() {
    let manifest = Url::parse("https://example.com/app/site.webmanifest").expect("url");
    let text = r#"{"icons":[{"src":"icon-512.png","sizes":"512x512"},{"src":"/any.png"},{"sizes":"1x1"}]}"#;
    let named = manifest_icons(text, &manifest);
    assert_eq!(
        named,
        vec![
            Named {
                url: Url::parse("https://example.com/app/icon-512.png").expect("url"),
                side: 512
            },
            Named {
                url: Url::parse("https://example.com/any.png").expect("url"),
                side: 192
            },
        ]
    );
    assert!(manifest_icons("not json", &manifest).is_empty());
}

/// A site on this computer: a page, a manifest and its pictures.
async fn site(page: &'static str) -> String {
    let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1 1\"/>";
    let app = Router::new()
        .route(
            "/",
            get(move || async move { ([(header::CONTENT_TYPE, "text/html")], page) }),
        )
        .route(
            "/site.webmanifest",
            get(|| async { r#"{"icons":[{"src":"/big.png","sizes":"512x512"}]}"# }),
        )
        .route("/big.png", get(|| async { png(300).into_response() }))
        .route("/touch.png", get(|| async { png(180).into_response() }))
        .route("/mark.svg", get(move || async move { svg }))
        .route("/favicon.ico", get(|| async { png(16).into_response() }))
        .route("/dot.png", get(|| async { png(4).into_response() }));
    serve(app).await
}

/// `app` on a free port of this computer; its address.
async fn serve(app: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind");
    let address = listener.local_addr().expect("address");
    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    format!("http://{address}/")
}

#[tokio::test]
async fn the_sites_pictures_come_biggest_first_and_dots_are_left_out() {
    let address = site(
        r#"<link rel="apple-touch-icon" href="/touch.png">
           <link rel="icon" href="/mark.svg">
           <link rel="icon" href="/dot.png">
           <link rel="icon" href="/missing.png">
           <link rel="manifest" href="/site.webmanifest">"#,
    )
    .await;
    let found = find(&address).await.expect("found");
    let seen: Vec<(&str, u32)> = found
        .iter()
        .map(|picture| (picture.media_type.as_str(), picture.width))
        .collect();
    assert_eq!(
        seen,
        vec![
            ("image/svg+xml", 0),
            ("image/png", 300),
            ("image/png", 180),
            ("image/png", 16),
        ]
    );
}

#[tokio::test]
async fn a_page_past_the_limit_is_read_from_its_start() {
    // Site builders put a lot in the page (one seen at 1.4 MiB); its icons
    // come first, in its head.
    let page = format!(
        r#"<head><link rel="apple-touch-icon" href="/touch.png">{}"#,
        "<script>x</script>".repeat(PAGE_MAX_BYTES / 16)
    );
    assert!(page.len() > PAGE_MAX_BYTES);
    let address = site(Box::leak(page.into_boxed_str())).await;
    let found = find(&address).await.expect("found");
    let sides: Vec<u32> = found.iter().map(|picture| picture.width).collect();
    assert_eq!(sides, vec![180, 16]);
}

#[tokio::test]
async fn a_site_without_pictures_or_a_server_is_told_apart() {
    let bare = Router::new().route("/", get(|| async { "<p>No icons here</p>" }));
    let address = serve(bare).await;
    assert_eq!(find(&address).await.map(|_| ()), Err(FindError::Nothing));
    let closed = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        listener.local_addr().expect("address")
    };
    assert_eq!(
        find(&format!("http://{closed}/")).await.map(|_| ()),
        Err(FindError::Unreachable)
    );
}
