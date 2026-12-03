//! The account's name and picture (spec 47.6), against the real account
//! server running in this process.

mod common;

use std::io::Cursor;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use common::cloud_server::{cloud_server, sign_in, signed_in};
use common::{Client, TestDaemon};
use serde_json::{Value, json};

/// A small opaque PNG, as the app sends a picture.
fn png() -> String {
    let picture = image::RgbaImage::from_pixel(8, 8, image::Rgba([200, 60, 40, 255]));
    let mut bytes = Vec::new();
    picture
        .write_to(&mut Cursor::new(&mut bytes), image::ImageFormat::Png)
        .expect("png");
    STANDARD.encode(bytes)
}

async fn photo(app: &mut Client) -> Value {
    app.call("cloud.photo", Value::Null).await.expect("photo")["url"].clone()
}

async fn owner(app: &mut Client) -> Value {
    app.call("system.status", Value::Null)
        .await
        .expect("status")["account"]["name"]
        .clone()
}

#[tokio::test]
async fn the_owner_names_the_account_and_gives_it_a_picture() {
    let cloud = cloud_server().await;
    let (_t, mut app) = signed_in(&cloud).await;
    let status = app.call("cloud.status", Value::Null).await.expect("status");
    assert!(status.get("name").is_none());
    let windows_name = owner(&mut app).await;

    app.call("cloud.profile_set", json!({ "name": "  Ana Lima " }))
        .await
        .expect("name");
    let told = app.notification("cloud.profile").await;
    assert_eq!(told["name"], "Ana Lima");
    assert_eq!(
        app.call("cloud.status", Value::Null).await.expect("status")["name"],
        "Ana Lima"
    );
    assert_eq!(
        owner(&mut app).await,
        "Ana Lima",
        "the rail says the account's name"
    );

    assert!(photo(&mut app).await.is_null());
    app.call(
        "cloud.photo_set",
        json!({ "image": { "mediaType": "image/png", "data": png() } }),
    )
    .await
    .expect("picture");
    let told = app.notification("cloud.profile").await;
    assert!(told["photoAt"].as_i64().is_some());
    let url = photo(&mut app).await;
    assert!(
        url.as_str()
            .is_some_and(|url| url.starts_with("data:image/png;base64,"))
    );

    let refused = app
        .call(
            "cloud.photo_set",
            json!({ "image": { "mediaType": "image/png", "data": STANDARD.encode("<svg/>") } }),
        )
        .await
        .expect_err("not a picture");
    assert_eq!(refused.reason, "bad_photo");

    app.call("cloud.photo_clear", Value::Null)
        .await
        .expect("clear");
    assert!(photo(&mut app).await.is_null());

    // Leaving the account forgets the profile here; the rail goes back to
    // the computer's own name.
    app.call("cloud.signout", Value::Null)
        .await
        .expect("sign out");
    // The apps hear of it, and the gate comes back (spec 47.7).
    app.notification("cloud.signed_out").await;
    assert!(photo(&mut app).await.is_null());
    assert_eq!(owner(&mut app).await, windows_name);
}

#[tokio::test]
async fn another_computer_of_the_account_gets_the_name_and_picture() {
    let cloud = cloud_server().await;
    let (_first, mut one) = signed_in(&cloud).await;
    one.call("cloud.profile_set", json!({ "name": "Ana" }))
        .await
        .expect("name");
    one.call(
        "cloud.photo_set",
        json!({ "image": { "mediaType": "image/png", "data": png() } }),
    )
    .await
    .expect("picture");

    cloud.clock.advance(61_000);
    let second = TestDaemon::start_with_cloud(&cloud.url).await;
    let mut two = second.session().await;
    sign_in(&cloud, &mut two).await;
    assert!(photo(&mut two).await.is_null(), "not before it asked");
    let status = two.call("cloud.status", Value::Null).await.expect("status");
    assert_eq!(status["name"], "Ana");
    let told = two.notification("cloud.profile").await;
    assert_eq!(told["name"], "Ana");
    assert!(photo(&mut two).await.as_str().is_some());
    assert_eq!(owner(&mut two).await, "Ana");
}
