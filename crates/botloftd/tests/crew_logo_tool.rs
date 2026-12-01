//! `set_crew_logo` (spec 43.4): the chief gives the crew a logo from a
//! picture in its folder, or takes it away; nobody else may.

mod common;

use std::io::Cursor;
use std::path::PathBuf;

use botloft_core::protocol::BotState;
use common::TestDaemon;
use common::bots::ready_bot;
use common::mcp::Mcp;
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde_json::{Value, json};

fn png() -> Vec<u8> {
    let picture = RgbaImage::from_pixel(64, 64, Rgba([250, 250, 250, 255]));
    let mut out = Vec::new();
    DynamicImage::ImageRgba8(picture)
        .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
        .expect("png");
    out
}

#[tokio::test]
async fn the_chief_sets_and_removes_the_logo_and_nobody_else_may() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let crew = app
        .call(
            "crews.create",
            json!({
                "name": "Site",
                "lead": { "name": "Chefe", "role": "Leads the crew", "instructions": "Build it" },
            }),
        )
        .await
        .expect("crew");
    let bots = app
        .call("bots.list", json!({ "crewId": crew["id"] }))
        .await
        .expect("bots");
    let chief_bot = bots[0].clone();
    let process = t.process_of(&chief_bot).await;
    t.until_state(&chief_bot, BotState::Idle).await;
    let mut chief = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let (_, _writer_process, mut writer) = ready_bot(&t, &mut app, &crew, "Writer").await;

    let folder = PathBuf::from(chief_bot["workspace"].as_str().expect("workspace"));
    std::fs::write(folder.join("logo.png"), png()).expect("logo");
    std::fs::write(
        folder.join("logo.svg"),
        "<svg xmlns=\"http://www.w3.org/2000/svg\"/>",
    )
    .expect("svg");

    let refused = writer
        .tool("set_crew_logo", json!({ "path": "C:/anything.png" }))
        .await
        .expect_err("a bot that is not the chief");
    assert!(refused.contains("only the crew's chief"), "{refused}");
    let refused = chief
        .tool("set_crew_logo", json!({ "path": "logo.svg" }))
        .await
        .expect_err("svg");
    assert!(refused.contains("PNG"), "{refused}");
    let refused = chief
        .tool("set_crew_logo", json!({}))
        .await
        .expect_err("nothing given");
    assert!(refused.contains("path"), "{refused}");

    chief
        .tool("set_crew_logo", json!({ "path": "logo.png" }))
        .await
        .expect("set");
    let logo_of = |crews: &Value| {
        crews
            .as_array()
            .expect("crews")
            .iter()
            .find(|one| one["id"] == crew["id"])
            .expect("crew")["logo"]
            .clone()
    };
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    assert_eq!(logo_of(&crews)["tone"], "opaque");

    chief
        .tool("set_crew_logo", json!({ "remove": true }))
        .await
        .expect("remove");
    let crews = app.call("crews.list", json!({})).await.expect("crews");
    assert_eq!(logo_of(&crews), Value::Null);
}
