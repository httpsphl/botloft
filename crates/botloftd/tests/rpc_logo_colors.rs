//! The agents' colors from their crew's logo over RPC (spec 44.5): the
//! logo's palette with its shades, a new agent's color and painting the
//! whole crew with the logo's colors or varied ones.

mod common;

use std::collections::HashSet;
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

async fn paint(app: &mut Client, crew: &Value, colors: &str) -> Vec<Value> {
    let painted = app
        .call(
            "crews.paintAgents",
            json!({ "crewId": crew["id"], "colors": colors }),
        )
        .await
        .expect("paint");
    painted.as_array().expect("bots").clone()
}

fn palette(crew: &Value) -> Vec<String> {
    serde_json::from_value(crew["logo"]["palette"].clone()).expect("palette")
}

#[tokio::test]
async fn the_logo_gives_its_colors_largest_first_and_shades_of_them() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = crew_with_logo(&mut app, "Bakery").await;
    let colors = palette(&crew);
    assert_eq!(colors.len(), 5, "two colors and three shades: {colors:?}");
    let channel = |color: &str, at: usize| u8::from_str_radix(&color[at..at + 2], 16).expect("hex");
    assert!(channel(&colors[0], 5) > 200, "blue first: {colors:?}");
    assert!(channel(&colors[1], 1) > 200, "then orange: {colors:?}");
    let listed = app.call("crews.list", json!({})).await.expect("list");
    assert!(listed.to_string().contains(&colors[4]), "{listed}");
}

#[tokio::test]
async fn new_agents_take_the_logo_colors_their_shape_has_not_used() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = crew_with_logo(&mut app, "Studio").await;
    let colors = palette(&crew);
    let coder = new_bot(&mut app, &crew, "Leo", "Programador backend").await;
    let designer = new_bot(&mut app, &crew, "Ana", "Designer de interfaces").await;
    assert_eq!(coder["color"], colors[0]);
    // The next color first: nobody has it yet.
    assert_eq!(designer["color"], colors[1]);
    // Coders never share a color, while the logo's last...
    let mut coders = vec![coder["color"].as_str().expect("color").to_owned()];
    for name in ["Bia", "Caio", "Davi", "Eva", "Fabi"] {
        let bot = new_bot(&mut app, &crew, name, "Programadora").await;
        coders.push(bot["color"].as_str().expect("color").to_owned());
    }
    let distinct: HashSet<_> = coders.iter().collect();
    assert_eq!(distinct.len(), coders.len(), "{coders:?}");
    // ...and the sixth coder, with all five on coders, takes the default palette's.
    assert!(!colors.contains(&coders[5]), "{coders:?}");

    // A crew without a logo goes on with the default palette.
    let plain = app
        .call("crews.create", json!({ "name": "Plain" }))
        .await
        .expect("create crew");
    let first = new_bot(&mut app, &plain, "Zé", "").await;
    assert_eq!(first["color"], "#FF7A59");
}

#[tokio::test]
async fn the_owner_paints_the_crew_with_the_logo_colors_and_back_to_varied_ones() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Shop" }))
        .await
        .expect("create crew");
    let refused = app
        .call(
            "crews.paintAgents",
            json!({ "crewId": crew["id"], "colors": "logo" }),
        )
        .await
        .expect_err("no logo");
    assert_eq!(refused.reason, "logo_no_colors");

    let coder = new_bot(&mut app, &crew, "Leo", "Programador backend").await;
    let designer = new_bot(&mut app, &crew, "Ana", "Designer de interfaces").await;
    assert_eq!(coder["color"], "#FF7A59");
    assert_eq!(designer["color"], "#5EC8FF");
    let crew = app
        .call(
            "crews.setLogo",
            json!({ "crewId": crew["id"], "image": two_color_logo() }),
        )
        .await
        .expect("set logo");
    let colors = palette(&crew);
    let mut watcher = daemon.session().await;
    let painted = paint(&mut app, &crew, "logo").await;
    assert_eq!(painted.len(), 2);
    assert_eq!(painted[0]["id"], coder["id"]);
    assert_eq!(painted[0]["color"], colors[0]);
    assert_eq!(painted[1]["id"], designer["id"]);
    assert_eq!(painted[1]["color"], colors[1]);
    let changed = watcher.notification("bot.changed").await;
    assert_eq!(changed["color"], colors[0]);
    // Painted again, nothing changes.
    assert!(paint(&mut app, &crew, "logo").await.is_empty());

    // Varied again: the default palette, as when they were made.
    let varied = paint(&mut app, &crew, "varied").await;
    let back: Vec<_> = varied.iter().map(|bot| bot["color"].clone()).collect();
    assert_eq!(back, [json!("#FF7A59"), json!("#5EC8FF")]);
}

#[tokio::test]
async fn painting_never_gives_two_agents_of_one_shape_the_same_color() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Code" }))
        .await
        .expect("create crew");
    for name in ["A1", "A2", "A3", "A4", "A5", "A6", "A7"] {
        new_bot(&mut app, &crew, name, "Programador").await;
    }
    let crew = app
        .call(
            "crews.setLogo",
            json!({ "crewId": crew["id"], "image": two_color_logo() }),
        )
        .await
        .expect("set logo");
    paint(&mut app, &crew, "logo").await;
    let bots = app
        .call("bots.list", json!({ "crewId": crew["id"] }))
        .await
        .expect("list");
    let colors: Vec<_> = bots
        .as_array()
        .expect("bots")
        .iter()
        .map(|bot| bot["color"].as_str().expect("color").to_owned())
        .collect();
    let distinct: HashSet<_> = colors.iter().collect();
    assert_eq!(distinct.len(), 7, "{colors:?}");
    let logo = palette(&crew);
    assert_eq!(
        colors.iter().filter(|color| logo.contains(color)).count(),
        5
    );
}
