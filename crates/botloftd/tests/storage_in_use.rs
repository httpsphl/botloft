//! The "Disk space" page with browsers and readers in the way: a profile a
//! browser may be running on keeps its temporary files, two cleanings run
//! one after the other, and tidying a database on a file empties its
//! write-ahead file, or fails while a copy reads and can be tried again.

mod common;

use std::fs;

use botloft_core::ids::BotId;
use botloft_core::protocol::error_code;
use common::TestDaemon;
use common::storage::{bytes, clean, file, part, seeded};
use serde_json::json;

#[tokio::test]
async fn an_agent_in_a_tool_call_keeps_its_temporary_files() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let bot = seeded(&t, &mut app).await;
    let id: BotId = bot["id"].as_str().expect("id").parse().expect("bot id");
    let cache = t
        .paths
        .home
        .join("browsers")
        .join(id.as_str())
        .join("Default")
        .join("Cache")
        .join("data_1");

    // A tool call holds the browser: it may be starting it right now.
    let call = t.daemon.browsers.begin(&id).await;
    let cleaned = clean(&mut app, "browserCache").await;
    assert_eq!(cleaned["skipped"], 1);
    assert_eq!(bytes(&cleaned["freed"]), 0);
    assert!(cache.is_file());

    drop(call);
    let cleaned = clean(&mut app, "browserCache").await;
    assert_eq!(cleaned["skipped"], 0);
    assert_eq!(bytes(&cleaned["freed"]), 3000);
    assert!(!cache.exists());
}

#[tokio::test]
async fn the_logins_profile_in_use_keeps_its_temporary_files() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let logins = t.paths.home.join("browsers").join("logins");
    let cache = logins.join("Default").join("Cache").join("data_1");
    file(&cache, 1000);
    file(&logins.join("Default").join("Network").join("Cookies"), 10);

    // A login being copied out of it, or its window open.
    let hold = t.daemon.logins.hold().expect("free");
    let cleaned = clean(&mut app, "browserCache").await;
    assert_eq!(cleaned["skipped"], 1);
    assert!(cache.is_file());

    drop(hold);
    let cleaned = clean(&mut app, "browserCache").await;
    assert_eq!(cleaned["skipped"], 0);
    assert_eq!(bytes(&cleaned["freed"]), 1000);
    assert!(
        logins
            .join("Default")
            .join("Network")
            .join("Cookies")
            .is_file()
    );
}

#[tokio::test]
async fn two_cleanings_at_once_free_the_files_once() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    seeded(&t, &mut app).await;
    let mut other = t.session().await;

    let (first, second) = tokio::join!(
        clean(&mut app, "browserCache"),
        clean(&mut other, "browserCache")
    );
    assert_eq!(bytes(&first["freed"]) + bytes(&second["freed"]), 3000);
    assert_eq!(first["skipped"], 0);
    assert_eq!(second["skipped"], 0);
}

#[tokio::test]
async fn tidying_a_database_on_a_file_empties_its_write_ahead_file() {
    let t = TestDaemon::start_on_a_file().await;
    let mut app = t.session().await;
    for name in ["Ops", "Dev", "Site"] {
        app.call("crews.create", json!({ "name": name }))
            .await
            .expect("crew");
    }
    let before = app.call("storage.usage", json!({})).await.expect("usage");
    assert!(bytes(&part(&before, "database")["bytes"]) > 0);
    // About the rewritten database's size, plus a margin of 32 MiB.
    let needs = bytes(&before["compactNeeds"]);
    let main = fs::metadata(t.paths.db()).expect("database").len();
    assert!(needs >= 32 * 1024 * 1024, "{needs}");
    assert!(
        needs <= main + main / 20 + 32 * 1024 * 1024,
        "{needs} for {main}"
    );

    let cleaned = clean(&mut app, "database").await;
    let database = part(&cleaned["usage"], "database");
    assert!(bytes(&database["bytes"]) > 0);
    assert_eq!(bytes(&database["reclaimable"]), 0);
    let wal = t.paths.db().with_extension("db-wal");
    assert_eq!(fs::metadata(&wal).map_or(0, |meta| meta.len()), 0);
}

#[tokio::test]
async fn tidying_while_a_copy_reads_fails_and_can_be_tried_again() {
    let t = TestDaemon::start_on_a_file().await;
    let mut app = t.session().await;
    app.call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");

    // A copy being made: a read that started before the tidying.
    let reader = rusqlite::Connection::open_with_flags(
        t.paths.db(),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .expect("reader");
    reader.execute_batch("BEGIN").expect("begin");
    let _: i64 = reader
        .query_row("SELECT COUNT(*) FROM crews", [], |row| row.get(0))
        .expect("read");

    let failed = app
        .call("storage.clean", json!({ "what": "database" }))
        .await
        .expect_err("a reader is in the way");
    assert_eq!(failed.code, i64::from(error_code::CONFLICT));

    reader.execute_batch("COMMIT").expect("end the read");
    drop(reader);
    let cleaned = clean(&mut app, "database").await;
    assert_eq!(
        bytes(&part(&cleaned["usage"], "database")["reclaimable"]),
        0
    );
}
