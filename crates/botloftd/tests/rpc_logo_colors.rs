//! The agents' colors from their crew's logo over RPC (spec 44.5): the
//! logo's palette, a new agent's color and painting the whole crew.

mod common;

use std::io::Cursor;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use common::{Client, TestDaemon};
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde_json::{Value, json};

/// A PNG logo on a see-through background: a blue mark over 60 rows and an
/// orange one over 40.
fn two_color_logo() -> Value {
    let mut picture = RgbaImage::from_pixel(100, 100, Rgba([0, 0, 0, 0]));
    for y in 0..100 {
        let color = if y < 60 {
            [30, 100, 230, 255]
        } else {
            [250, 130, 30, 255]
        };
        for x in 0..100 {
            picture.put_pixel(x, y, Rgba(color));
        }
    }
    let mut out = Vec::new();
    DynamicImage::ImageRgba8(picture)
        .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
        .expect("png");
    json!({ "mediaType": "image/png", "data": BASE64.encode(out) })
}

async fn crew_with_logo(app: &mut Client, name: &str) -> Value {
    let crew = app
        .call("crews.create", json!({ "name": name }))
        .await
        .expect("create crew");
    app.call(
        "crews.setLogo",
        json!({ "crewId": crew["id"], "image": two_color_logo() }),
    )
    .await
    .expect("set logo")
}

async fn new_bot(app: &mut Client, crew: &Value, name: &str, role: &str) -> Value {
    app.call(
        "bots.create",
        json!({ "crewId": crew["id"], "name": name, "role": role, "instructions": "" }),
    )
    .await
    .expect("create bot")
}

fn palette(crew: &Value) -> Vec<String> {
    serde_json::from_value(crew["logo"]["palette"].clone()).expect("palette")
}

#[tokio::test]
async fn the_logo_gives_its_colors_largest_first() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = crew_with_logo(&mut app, "Bakery").await;
    let colors = palette(&crew);
    assert_eq!(colors.len(), 2, "{colors:?}");
    let blue = u8::from_str_radix(&colors[0][5..7], 16).expect("hex");
    assert!(blue > 200, "blue first: {colors:?}");
    let listed = app.call("crews.list", json!({})).await.expect("list");
    assert!(listed.to_string().contains(&colors[1]), "{listed}");
}

#[tokio::test]
async fn new_agents_take_the_logo_colors_their_shape_has_not_used() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = crew_with_logo(&mut app, "Studio").await;
    let colors = palette(&crew);
    let coder = new_bot(&mut app, &crew, "Leo", "Programador backend").await;
    let designer = new_bot(&mut app, &crew, "Ana", "Designer de interfaces").await;
    let coder2 = new_bot(&mut app, &crew, "Bia", "Programadora frontend").await;
    let coder3 = new_bot(&mut app, &crew, "Caio", "Programador mobile").await;
    assert_eq!(coder["color"], colors[0]);
    // The other color first: nobody has it yet.
    assert_eq!(designer["color"], colors[1]);
    // A second coder never takes the first one's color...
    assert_eq!(coder2["color"], colors[1]);
    // ...and with both on coders, the default palette's next color.
    assert_eq!(coder3["color"], "#9BE564");

    // A crew without a logo goes on with the default palette.
    let plain = app
        .call("crews.create", json!({ "name": "Plain" }))
        .await
        .expect("create crew");
    let first = new_bot(&mut app, &plain, "Zé", "").await;
    assert_eq!(first["color"], "#FF7A59");
}

#[tokio::test]
async fn the_owner_paints_the_crew_with_the_logo_colors() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Shop" }))
        .await
        .expect("create crew");
    let refused = app
        .call("crews.useLogoColors", json!({ "crewId": crew["id"] }))
        .await
        .expect_err("no logo");
    assert_eq!(refused.reason, "logo_no_colors");

    let coder = new_bot(&mut app, &crew, "Leo", "Programador backend").await;
    let designer = new_bot(&mut app, &crew, "Ana", "Designer de interfaces").await;
    assert_eq!(coder["color"], "#FF7A59");
    let crew = app
        .call(
            "crews.setLogo",
            json!({ "crewId": crew["id"], "image": two_color_logo() }),
        )
        .await
        .expect("set logo");
    let colors = palette(&crew);
    let mut watcher = daemon.session().await;
    let painted = app
        .call("crews.useLogoColors", json!({ "crewId": crew["id"] }))
        .await
        .expect("paint");
    let painted = painted.as_array().expect("bots");
    assert_eq!(painted.len(), 2);
    assert_eq!(painted[0]["id"], coder["id"]);
    assert_eq!(painted[0]["color"], colors[0]);
    assert_eq!(painted[1]["id"], designer["id"]);
    assert_eq!(painted[1]["color"], colors[1]);
    let changed = watcher.notification("bot.changed").await;
    assert_eq!(changed["color"], colors[0]);

    // Painted again, nothing changes.
    let again = app
        .call("crews.useLogoColors", json!({ "crewId": crew["id"] }))
        .await
        .expect("paint again");
    assert_eq!(again, json!([]));
}
