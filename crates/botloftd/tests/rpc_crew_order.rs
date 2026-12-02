//! The crews' order over RPC (spec 15.1): one order for every app.

mod common;

use common::TestDaemon;
use serde_json::json;

#[tokio::test]
async fn the_order_is_kept_cleaned_and_told_to_every_app() {
    let daemon = TestDaemon::start().await;
    let mut app = daemon.session().await;
    let mut other = daemon.session().await;
    let first = app
        .call("crews.create", json!({ "name": "First" }))
        .await
        .expect("crew");
    let second = app
        .call("crews.create", json!({ "name": "Second" }))
        .await
        .expect("crew");
    other.notification("crew.changed").await;
    other.notification("crew.changed").await;

    let none = app.call("crews.order", json!(null)).await.expect("order");
    assert_eq!(none["crewIds"], json!([]));

    // A crew that does not exist and one named twice are left out.
    let saved = app
        .call(
            "crews.setOrder",
            json!({ "crewIds": [second["id"], "crw_01J0000000000000000000000Z", first["id"], second["id"]] }),
        )
        .await
        .expect("set order");
    assert_eq!(saved["crewIds"], json!([second["id"], first["id"]]));
    assert_eq!(other.notification("crews.ordered").await, saved);

    let read = app.call("crews.order", json!(null)).await.expect("order");
    assert_eq!(read, saved);
}
