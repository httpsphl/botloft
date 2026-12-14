//! The "Disk space" page, end to end: `storage.usage` measures what
//! Botloft keeps on disk by kind, by agent and the folders of agents that
//! no longer exist; `storage.clean` clears the browsers' temporary files
//! and compacts the database.

mod common;

use std::path::Path;
use std::time::Duration;

use common::TestDaemon;
use common::storage::{bytes, file, part, seeded};
use serde_json::json;

#[tokio::test]
async fn the_disk_space_is_measured_by_kind_by_agent_and_leftover() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let bot = seeded(&t, &mut app).await;

    let usage = app.call("storage.usage", json!({})).await.expect("usage");

    let kinds: Vec<&str> = usage["parts"]
        .as_array()
        .expect("parts")
        .iter()
        .map(|part| part["kind"].as_str().expect("kind"))
        .collect();
    assert_eq!(
        kinds,
        [
            "browsers", "folders", "database", "copies", "restores", "other"
        ]
    );
    let browsers = part(&usage, "browsers");
    assert_eq!(bytes(&browsers["bytes"]), 3100);
    assert_eq!(bytes(&browsers["reclaimable"]), 3000);
    let folders = part(&usage, "folders");
    assert!(bytes(&folders["bytes"]) >= 2500, "{folders}");
    assert_eq!(bytes(&folders["reclaimable"]), 0);
    // The store of the tests lives in memory: no file, nothing to free.
    assert_eq!(bytes(&part(&usage, "database")["bytes"]), 0);
    assert_eq!(bytes(&part(&usage, "copies")["bytes"]), 40);
    assert_eq!(bytes(&part(&usage, "restores")["bytes"]), 750);
    assert!(bytes(&part(&usage, "other")["bytes"]) >= 30);

    let agents = usage["agents"].as_array().expect("agents");
    let agent = agents
        .iter()
        .find(|agent| agent["botId"] == bot["id"])
        .expect("the agent");
    assert_eq!(agent["name"], "Scout");
    assert_eq!(agent["archived"], false);
    assert!(bytes(&agent["folder"]) >= 2000, "{agent}");
    assert_eq!(bytes(&agent["browser"]), 3100);

    let leftovers = usage["leftovers"].as_array().expect("leftovers");
    assert_eq!(leftovers.len(), 1, "{leftovers:?}");
    let leftover = Path::new(leftovers[0]["path"].as_str().expect("path"));
    assert_eq!(leftover, t.paths.workspaces_root.join("gone-crew"));
    assert_eq!(bytes(&leftovers[0]["bytes"]), 500);
    assert!(usage["disk"].is_null() || bytes(&usage["disk"]["total"]) > 0);
}

#[tokio::test]
async fn a_measurement_is_kept_until_a_fresh_one_is_asked_for() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    seeded(&t, &mut app).await;

    let first = app.call("storage.usage", json!({})).await.expect("first");
    t.clock.advance(Duration::from_secs(60));
    file(&t.paths.home.join("exports").join("another.botloft"), 60);

    let kept = app
        .call("storage.usage", json!({ "fresh": false }))
        .await
        .expect("kept");
    assert_eq!(kept["measuredAt"], first["measuredAt"]);
    assert_eq!(bytes(&part(&kept, "copies")["bytes"]), 40);

    let fresh = app
        .call("storage.usage", json!({ "fresh": true }))
        .await
        .expect("fresh");
    assert_ne!(fresh["measuredAt"], first["measuredAt"]);
    assert_eq!(bytes(&part(&fresh, "copies")["bytes"]), 100);

    // Ten minutes later, the page measures again by itself.
    t.clock.advance(Duration::from_secs(11 * 60));
    let later = app.call("storage.usage", json!({})).await.expect("later");
    assert_ne!(later["measuredAt"], fresh["measuredAt"]);
}

#[tokio::test]
async fn clearing_the_browsers_keeps_the_logins_and_measures_again() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let bot = seeded(&t, &mut app).await;
    let before = app.call("storage.usage", json!({})).await.expect("usage");

    let cleaned = app
        .call("storage.clean", json!({ "what": "browserCache" }))
        .await
        .expect("clean");

    assert_eq!(bytes(&cleaned["freed"]), 3000);
    assert_eq!(cleaned["skipped"], 0);
    let profile = t
        .paths
        .home
        .join("browsers")
        .join(bot["id"].as_str().expect("id"));
    assert!(
        profile
            .join("Default")
            .join("Network")
            .join("Cookies")
            .is_file()
    );
    assert!(!profile.join("Default").join("Cache").exists());
    let after = &cleaned["usage"];
    assert_eq!(bytes(&part(after, "browsers")["bytes"]), 100);
    assert_eq!(bytes(&part(after, "browsers")["reclaimable"]), 0);
    assert!(bytes(&part(after, "browsers")["bytes"]) < bytes(&part(&before, "browsers")["bytes"]));
}

#[tokio::test]
async fn tidying_a_database_in_memory_frees_nothing() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let cleaned = app
        .call("storage.clean", json!({ "what": "database" }))
        .await
        .expect("clean");
    assert_eq!(cleaned["freed"], 0);
    assert_eq!(cleaned["skipped"], 0);
    assert_eq!(
        cleaned["usage"]["parts"].as_array().expect("parts").len(),
        6
    );
}

#[tokio::test]
async fn a_server_measures_and_cleans_too() {
    let t = TestDaemon::start_on_a_server().await;
    let mut app = t.session().await;
    app.call("storage.usage", json!({})).await.expect("usage");
    app.call("storage.clean", json!({ "what": "browserCache" }))
        .await
        .expect("clean");
}
