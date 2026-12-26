//! The app's Settings (spec 11.2): read and changed over RPC, applied at
//! once. The test daemon has no scheduled task and no `config.toml`, so
//! only the values and the sign-in record change.

mod common;

use common::TestDaemon;
use serde_json::json;

#[tokio::test]
async fn settings_are_read_and_changed_one_at_a_time() {
    let t = TestDaemon::start().await;
    std::fs::create_dir_all(&t.paths.home).expect("home");
    let mut app = t.session().await;
    let settings = app.call("settings.get", json!(null)).await.expect("get");
    assert_eq!(
        settings,
        json!({ "startWithWindows": true, "keepAwake": true, "approvalWaitMinutes": 0, "sleepAfterMinutes": 0, "defaultAgent": "claude", "engines": { "claude": true, "agy": false, "codex": false }, "makerBuildsWithoutAsking": false, "historyDays": 0, "maxRunning": 0, "updateClaude": true, "updateCodex": true })
    );

    let changed = app
        .call("settings.update", json!({ "keepAwake": false }))
        .await
        .expect("update");
    assert_eq!(
        changed,
        json!({ "startWithWindows": true, "keepAwake": false, "approvalWaitMinutes": 0, "sleepAfterMinutes": 0, "defaultAgent": "claude", "engines": { "claude": true, "agy": false, "codex": false }, "makerBuildsWithoutAsking": false, "historyDays": 0, "maxRunning": 0, "updateClaude": true, "updateCodex": true })
    );
    assert!(!*t.daemon.settings.keep_awake().borrow());

    let changed = app
        .call("settings.update", json!({ "startWithWindows": false }))
        .await
        .expect("update");
    assert_eq!(
        changed,
        json!({ "startWithWindows": false, "keepAwake": false, "approvalWaitMinutes": 0, "sleepAfterMinutes": 0, "defaultAgent": "claude", "engines": { "claude": true, "agy": false, "codex": false }, "makerBuildsWithoutAsking": false, "historyDays": 0, "maxRunning": 0, "updateClaude": true, "updateCodex": true })
    );
    assert_eq!(
        app.call("settings.get", json!(null)).await.expect("get"),
        changed
    );
    if botloftd::platform::sign_in_id().is_some() {
        assert!(
            t.paths.home.join("signin").is_file(),
            "the daemon runs in this sign-in"
        );
    }

    // How long agents stay idle before they sleep (spec 7.7): 0 is never,
    // and more than a day is refused.
    let changed = app
        .call("settings.update", json!({ "sleepAfterMinutes": 60 }))
        .await
        .expect("update");
    assert_eq!(changed["sleepAfterMinutes"], 60);
    assert_eq!(
        t.daemon.settings.sleep_after(),
        Some(std::time::Duration::from_secs(3600))
    );
    let refused = app
        .call("settings.update", json!({ "sleepAfterMinutes": 1441 }))
        .await;
    assert!(refused.is_err());
    app.call("settings.update", json!({ "sleepAfterMinutes": 0 }))
        .await
        .expect("never");
    assert_eq!(t.daemon.settings.sleep_after(), None);
}

/// Which engines the status says are on.
async fn engines_on(app: &mut common::Client) -> serde_json::Value {
    let status = app.call("system.status", json!(null)).await;
    status.expect("status")["enabledAgents"].clone()
}

/// The owner picks the engines one by one, and Claude Code may be off
/// (spec 30.6).
#[tokio::test]
async fn each_engine_is_switched_on_and_off_in_settings() {
    let t = TestDaemon::start().await;
    std::fs::create_dir_all(&t.paths.home).expect("home");
    let mut app = t.session().await;
    assert_eq!(engines_on(&mut app).await, json!(["claude"]));

    let both = json!({ "claude": true, "agy": false, "codex": true });
    let on = app
        .call("settings.update", json!({ "engines": both }))
        .await
        .expect("on");
    assert_eq!(on["engines"], both);
    assert_eq!(on["defaultAgent"], "claude", "still one that is on");
    assert_eq!(engines_on(&mut app).await, json!(["claude", "codex"]));

    app.call("settings.update", json!({ "defaultAgent": "codex" }))
        .await
        .expect("default");
    let agy = json!({ "claude": false, "agy": true, "codex": false });
    let only = app
        .call("settings.update", json!({ "engines": agy }))
        .await
        .expect("only Antigravity");
    assert_eq!(only["defaultAgent"], "agy", "none that cannot be chosen");
    assert_eq!(engines_on(&mut app).await, json!(["agy"]));

    // A new crew's chief runs on what is on.
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let crew = crew.expect("crew");
    let new = json!({ "crewId": crew["id"], "name": "Lia", "role": "Chief", "instructions": "" });
    let bot = app.call("bots.create", new.clone()).await.expect("bot");
    assert_eq!(bot["agent"], "agy");
    let mut claude = new;
    claude["name"] = json!("Bruno");
    claude["agent"] = json!("claude");
    let refused = app.call("bots.create", claude).await.expect_err("off");
    assert!(refused.message.contains("not available"), "{refused:?}");

    let none = json!({ "claude": false, "agy": false, "codex": false });
    let refused = app
        .call("settings.update", json!({ "engines": none }))
        .await;
    assert!(refused.is_err(), "one stays on");
    assert_eq!(engines_on(&mut app).await, json!(["agy"]));
}

#[tokio::test]
async fn the_owner_tells_where_an_agents_program_is() {
    let t = TestDaemon::start().await;
    std::fs::create_dir_all(&t.paths.home).expect("home");
    let mut app = t.session().await;
    let on = json!({ "claude": true, "agy": false, "codex": true });
    app.call("settings.update", json!({ "engines": on }))
        .await
        .expect("on");

    // A file that is not there is refused.
    let missing = app
        .call(
            "agents.setPath",
            json!({ "agent": "codex", "path": "C:/nowhere/codex.exe" }),
        )
        .await;
    assert!(missing.is_err(), "no file, no path");
    let claude = app
        .call("agents.setPath", json!({ "agent": "claude", "path": "x" }))
        .await;
    assert!(claude.is_err());

    let program = t.paths.home.join("my-codex.exe");
    std::fs::write(&program, b"").expect("file");
    let check = app
        .call(
            "agents.setPath",
            json!({ "agent": "codex", "path": program.display().to_string() }),
        )
        .await
        .expect("set");
    assert_eq!(check["agent"], json!("codex"));
    assert_eq!(check["path"], json!(program.display().to_string()));
    assert_eq!(
        t.daemon
            .supervisor
            .program_setting(botloft_core::protocol::AgentKind::Codex),
        program.display().to_string()
    );

    // The status shows it at once, not after the minute of its cache.
    let status = app
        .call("system.status", json!(null))
        .await
        .expect("status");
    let codex = status["agentChecks"]
        .as_array()
        .expect("checks")
        .iter()
        .find(|check| check["agent"] == json!("codex"))
        .expect("codex check")
        .clone();
    assert_eq!(codex["path"], json!(program.display().to_string()));

    // Empty goes back to looking for it.
    app.call("agents.setPath", json!({ "agent": "codex", "path": "" }))
        .await
        .expect("clear");
    assert_eq!(
        t.daemon
            .supervisor
            .program_setting(botloft_core::protocol::AgentKind::Codex),
        ""
    );
}

/// How many chat items `bot` has.
async fn items(app: &mut common::Client, bot: &serde_json::Value) -> usize {
    app.call("chat.history", json!({ "botId": bot["id"] }))
        .await
        .expect("history")
        .as_array()
        .expect("items")
        .len()
}

/// The history stays for good unless the owner picks how many days
/// (spec 12.1); then what is older goes, and what is newer stays.
#[tokio::test]
async fn the_history_older_than_the_days_kept_goes() {
    let mut c = common::bots::two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    c.app
        .call(
            "messages.send",
            json!({ "botId": lead["id"], "body": "An old question" }),
        )
        .await
        .expect("send");
    let line = c.lead_process.wait_lines(1).await[0].clone();
    common::stream::answer(&c.lead_process, &line, "An old answer").await;
    c.t.until_state(&lead, botloft_core::protocol::BotState::Idle)
        .await;
    assert!(
        items(&mut c.app, &lead).await >= 3,
        "message, reply and turn"
    );

    // Kept for good, a month later nothing has gone.
    c.t.clock
        .advance(std::time::Duration::from_secs(31 * 24 * 60 * 60));
    assert!(botloftd::history::prune(&c.t.daemon).is_empty());

    let refused = c
        .app
        .call("settings.update", json!({ "historyDays": 4000 }))
        .await
        .expect_err("ten years at most");
    assert!(
        refused.message.contains("historyDays"),
        "{}",
        refused.message
    );
    let changed = c
        .app
        .call("settings.update", json!({ "historyDays": 30 }))
        .await
        .expect("thirty days");
    assert_eq!(changed["historyDays"], 30);
    let pruned = botloftd::history::prune(&c.t.daemon);
    assert!(pruned.chat_items >= 3, "{pruned:?}");
    assert_eq!(pruned.messages, 1);
    assert_eq!(items(&mut c.app, &lead).await, 0);

    // What came after the days kept stays.
    c.app
        .call(
            "messages.send",
            json!({ "botId": lead["id"], "body": "A new question" }),
        )
        .await
        .expect("send");
    c.lead_process.wait_lines(2).await;
    assert!(botloftd::history::prune(&c.t.daemon).is_empty());
    assert_eq!(items(&mut c.app, &lead).await, 1);
}
