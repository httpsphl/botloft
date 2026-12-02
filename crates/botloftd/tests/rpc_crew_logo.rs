//! A crew's logo over RPC (spec 43): set, read, background, removed; and
//! its icon, which takes the logo's place (43.8).

mod common;

use std::io::Cursor;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use common::TestDaemon;
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde_json::{Value, json};

/// A JPEG twice as wide as it is high, in one color.
fn jpeg() -> String {
    let picture = RgbaImage::from_pixel(600, 300, Rgba([30, 90, 200, 255]));
    let mut out = Vec::new();
    DynamicImage::ImageRgba8(picture)
        .to_rgb8()
        .write_to(&mut Cursor::new(&mut out), ImageFormat::Jpeg)
        .expect("jpeg");
    BASE64.encode(out)
}

#[tokio::test]
async fn a_crew_gets_a_logo_and_a_background_and_loses_them() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let mut watcher = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Bakery" }))
        .await
        .expect("create crew");
    watcher.notification("crew.changed").await;
    assert_eq!(crew["logo"], Value::Null);
    assert_eq!(crew["logoBackground"], Value::Null);
    let id = &crew["id"];

    let logo = json!({ "mediaType": "image/jpeg", "data": jpeg() });
    let saved = app
        .call("crews.setLogo", json!({ "crewId": id, "image": logo }))
        .await
        .expect("set logo");
    assert_eq!(saved["logo"]["tone"], "opaque");
    assert!(saved["logo"]["updatedAt"].as_i64().is_some_and(|at| at > 0));
    // The picture is not in the crew every connection hears about.
    assert_eq!(watcher.notification("crew.changed").await, saved);
    assert!(!saved.to_string().contains("data"));

    let read = app
        .call("crews.logo", json!({ "crewId": id }))
        .await
        .expect("read logo");
    assert_eq!(read["mediaType"], "image/png");
    let bytes = BASE64
        .decode(read["data"].as_str().expect("data"))
        .expect("base64");
    let picture = image::load_from_memory_with_format(&bytes, ImageFormat::Png).expect("png");
    assert_eq!((picture.width(), picture.height()), (256, 128));

    let background = app
        .call(
            "crews.setLogoBackground",
            json!({ "crewId": id, "background": "crew" }),
        )
        .await
        .expect("background");
    assert_eq!(background["logoBackground"], "crew");
    app.call(
        "crews.setLogoBackground",
        json!({ "crewId": id, "background": "pink" }),
    )
    .await
    .expect_err("not a background");

    let refused = app
        .call(
            "crews.setLogo",
            json!({ "crewId": id, "image": { "mediaType": "image/png", "data": BASE64.encode("nope") } }),
        )
        .await
        .expect_err("not a picture");
    assert_eq!(refused.reason, "logo_not_a_picture");
    let svg = BASE64.encode("<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
    let refused = app
        .call(
            "crews.setLogo",
            json!({ "crewId": id, "image": { "mediaType": "image/svg+xml", "data": svg } }),
        )
        .await
        .expect_err("svg");
    assert_eq!(refused.reason, "logo_svg");

    let removed = app
        .call("crews.setLogo", json!({ "crewId": id, "image": null }))
        .await
        .expect("remove logo");
    assert_eq!(removed["logo"], Value::Null);
    let read = app
        .call("crews.logo", json!({ "crewId": id }))
        .await
        .expect("read nothing");
    assert_eq!(read, Value::Null);
}

#[tokio::test]
async fn an_icon_takes_the_logos_place_and_the_logo_the_icons() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let mut watcher = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Channel" }))
        .await
        .expect("create crew");
    watcher.notification("crew.changed").await;
    assert_eq!(crew["icon"], Value::Null);
    let id = &crew["id"];

    let iconed = app
        .call(
            "crews.setIcon",
            json!({ "crewId": id, "icon": "clapperboard" }),
        )
        .await
        .expect("set icon");
    assert_eq!(iconed["icon"], "clapperboard");
    assert_eq!(watcher.notification("crew.changed").await, iconed);
    app.call("crews.setIcon", json!({ "crewId": id, "icon": "unicorn" }))
        .await
        .expect_err("not one of the icons");

    // A logo takes the icon's place...
    let logo = json!({ "mediaType": "image/jpeg", "data": jpeg() });
    let logoed = app
        .call("crews.setLogo", json!({ "crewId": id, "image": logo }))
        .await
        .expect("set logo");
    assert_eq!(logoed["icon"], Value::Null);
    assert_eq!(logoed["logo"]["tone"], "opaque");

    // ...and an icon the logo's.
    let iconed = app
        .call("crews.setIcon", json!({ "crewId": id, "icon": "rocket" }))
        .await
        .expect("icon again");
    assert_eq!(iconed["icon"], "rocket");
    assert_eq!(iconed["logo"], Value::Null);
    let read = app
        .call("crews.logo", json!({ "crewId": id }))
        .await
        .expect("read logo");
    assert_eq!(read, Value::Null);

    let initial = app
        .call("crews.setIcon", json!({ "crewId": id, "icon": null }))
        .await
        .expect("back to the initial");
    assert_eq!(initial["icon"], Value::Null);

    app.call("crews.archive", json!({ "crewId": id }))
        .await
        .expect("archive");
    app.call("crews.setIcon", json!({ "crewId": id, "icon": "rocket" }))
        .await
        .expect_err("an archived crew keeps its mark");
}
