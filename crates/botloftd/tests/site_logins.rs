//! Shared site logins with the real Microsoft Edge (spec 35): a login in
//! the logins profile is copied to an agent's browser, whose site then
//! gets the cookie, and taken back. Skipped where Edge is not installed.

mod common;

use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::BotState;
use botloftd::browser::CookieChange;
use common::TestDaemon;
use common::browsing::{Browsing, answer_site, call, pending_approval};
use common::mcp::Mcp;
use serde_json::{Value, json};
use tokio::sync::{Mutex, MutexGuard};

/// Giving or taking a login starts a browser, which has 30 s to come up:
/// the answer may take longer than the client usually waits.
const LOGIN_WAIT: Duration = Duration::from_secs(90);

/// One of these tests at a time: each opens a browser after another, for the
/// logins and for the agent, and three of them together went past the 30 s a
/// browser has to answer on a macOS CI runner.
async fn setup() -> Option<(MutexGuard<'static, ()>, Browsing)> {
    static TURN: Mutex<()> = Mutex::const_new(());
    let turn = TURN.lock().await;
    let mut b = common::browsing::setup().await?;
    b.app.wait_up_to(LOGIN_WAIT);
    Some((turn, b))
}

/// The agent starts again with its new logins (spec 35.3), as its
/// `number`th process, with a new token.
async fn restarted(b: &mut Browsing, number: usize) {
    let process = b.t.runtime.process(number).await;
    b.t.until_state(&b.bot, BotState::Idle).await;
    b.mcp = Mcp::new(b.t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
}

/// What the agent's browser sends to the site's `/whoami`.
async fn cookies_seen(b: &mut Browsing) -> String {
    let url = format!("{}/whoami", b.site);
    b.mcp
        .tool_text("browser_open", json!({ "url": url }))
        .await
        .expect("page")
}

/// The local site's name.
const SITE: &str = "127.0.0.1";

/// What a request for help says about signing in.
fn sign_in(asked: &Value) -> Value {
    let input = asked["input"].as_str().expect("input");
    serde_json::from_str::<Value>(input).expect("json")["signIn"].clone()
}

/// The owner signed in in the window: the site left its cookie there.
async fn owner_cookie(daemon: &botloftd::state::Daemon) {
    let owner = json!({ "name": "session", "value": "owner", "domain": SITE, "path": "/",
        "expires": 4_000_000_000_u64 });
    let profile = daemon.browsers.logins_profile();
    daemon
        .browsers
        .profile_cookies(&profile, Some(CookieChange::Set(vec![owner])))
        .await
        .expect("seed");
}

/// The owner signed in and the login is saved, for no agent yet.
async fn owner_signs_in(daemon: &botloftd::state::Daemon) {
    owner_cookie(daemon).await;
    assert!(
        botloftd::logins::signed_in(daemon, SITE, None)
            .await
            .expect("saved")
    );
}

/// An agent waiting for the owner's help holds its browser for as long as
/// the owner takes, often because it is signed out of this very site. The
/// page has a password field, so the request is one to sign in, and giving
/// the login in Settings answers it (spec 35.7).
#[tokio::test(flavor = "multi_thread")]
async fn an_agent_waiting_for_the_owner_gets_the_login_at_once() {
    let Some((_turn, mut b)) = setup().await else {
        return;
    };
    let daemon = std::sync::Arc::clone(&b.t.daemon);
    owner_signs_in(&daemon).await;
    let url = format!("{}/login", b.site);
    let opening = call(&b.mcp, "browser_open", json!({ "url": url }));
    answer_site(&mut b.app, true, None).await;
    opening.await.expect("task").expect("page");
    let task = json!({ "task": "Sign in to your account" });
    let asking = call(&b.mcp, "browser_ask_owner", task);
    let asked = pending_approval(&mut b.app).await;
    let expected = json!({ "site": SITE, "address": url, "keptOut": false });
    assert_eq!(sign_in(&asked), expected);

    let share = json!({ "site": SITE, "give": [b.bot["id"]] });
    let given = b.app.call("logins.share", share).await.expect("share");
    assert_eq!(given["login"]["botIds"], json!([b.bot["id"]]));
    assert_eq!(given["refused"], json!([]));

    let page = asking.await.expect("task").expect("done");
    assert!(page.contains("saved the login in Botloft"), "{page}");
    assert!(cookies_seen(&mut b).await.contains("session=owner"));
}

/// The owner signs in from the agent's request: the agent gets the login
/// and goes on. A site that asks again right away takes no copy, and the
/// next request says so.
#[tokio::test(flavor = "multi_thread")]
async fn a_login_saved_from_the_agents_request_answers_it() {
    let Some((_turn, mut b)) = setup().await else {
        return;
    };
    let daemon = std::sync::Arc::clone(&b.t.daemon);
    let bot: BotId = serde_json::from_value(b.bot["id"].clone()).expect("id");
    let url = format!("{}/whoami", b.site);
    let opening = call(&b.mcp, "browser_open", json!({ "url": url }));
    answer_site(&mut b.app, true, None).await;
    opening.await.expect("task").expect("page");
    let task = json!({ "task": "Sign in to your account", "sign_in": SITE });
    let asking = call(&b.mcp, "browser_ask_owner", task.clone());
    pending_approval(&mut b.app).await;

    owner_cookie(&daemon).await;
    let found = botloftd::logins::signed_in(&daemon, SITE, Some(&bot)).await;
    assert!(found.expect("saved"));
    let page = asking.await.expect("task").expect("done");
    assert!(page.contains("saved the login in Botloft"), "{page}");
    assert!(page.contains("session=owner"), "not opened again: {page}");
    let list = b.app.call("logins.list", Value::Null).await.expect("list");
    assert_eq!(list["logins"][0]["botIds"], json!([b.bot["id"]]));

    restarted(&mut b, 1).await;
    cookies_seen(&mut b).await;
    let asking = call(&b.mcp, "browser_ask_owner", task);
    let asked = pending_approval(&mut b.app).await;
    assert_eq!(sign_in(&asked)["keptOut"], true);
    let done = json!({ "approvalId": asked["approvalId"], "allow": true });
    b.app.call("approvals.answer", done).await.expect("answer");
    let page = asking.await.expect("task").expect("done");
    assert!(page.contains("gave your browser back"), "{page}");
}

/// With its browser closed, the agent in the middle of a call is waited for,
/// and the connection goes on answering meanwhile: the app takes a quiet one
/// as lost.
#[tokio::test(flavor = "multi_thread")]
async fn the_app_is_answered_while_a_login_waits_for_an_agent() {
    let Some((_turn, mut b)) = setup().await else {
        return;
    };
    let daemon = std::sync::Arc::clone(&b.t.daemon);
    owner_signs_in(&daemon).await;
    let url = format!("{}/login", b.site);
    let opening = call(&b.mcp, "browser_open", json!({ "url": url }));
    let asked = pending_approval(&mut b.app).await;

    let share = json!({ "jsonrpc": "2.0", "id": 9001, "method": "logins.share",
        "params": { "site": SITE, "give": [b.bot["id"]] } });
    b.app.send_raw(&share.to_string()).await;
    // It would fail on the answer to the share, had it come first.
    b.app
        .call("system.status", Value::Null)
        .await
        .expect("status");
    let mut other = b.t.session().await;
    let yes = json!({ "approvalId": asked["approvalId"], "allow": true });
    other.call("approvals.answer", yes).await.expect("answer");
    opening.await.expect("task").expect("page");
    let given = loop {
        let frame = b.app.recv().await.expect("open connection");
        if frame["id"] == 9001 {
            break frame["result"].clone();
        }
    };
    assert_eq!(given["login"]["botIds"], json!([b.bot["id"]]), "{given}");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_login_made_once_is_given_to_an_agent_and_taken_back() {
    let Some((_turn, mut b)) = setup().await else {
        return;
    };
    let daemon = std::sync::Arc::clone(&b.t.daemon);
    let site = SITE;
    let profile = daemon.browsers.logins_profile();
    owner_signs_in(&daemon).await;
    // A site the profile has nothing of is not a login.
    assert!(
        !botloftd::logins::signed_in(&daemon, "example.com", None)
            .await
            .expect("none")
    );

    let list = b.app.call("logins.list", Value::Null).await.expect("list");
    assert_eq!(list["logins"][0]["site"], site);
    assert_eq!(list["logins"][0]["botIds"], json!([]));
    assert_eq!(list["window"], Value::Null);

    let given = b
        .app
        .call(
            "logins.share",
            json!({ "site": site, "give": [b.bot["id"]] }),
        )
        .await
        .expect("share");
    assert_eq!(given["login"]["botIds"], json!([b.bot["id"]]));
    assert_eq!(given["refused"], json!([]));
    restarted(&mut b, 2).await;
    // The browser was closed: it opened for the copy and closed again,
    // keeping the cookie, and the site needs no approval now.
    assert!(
        cookies_seen(&mut b).await.contains("session=owner"),
        "the agent's browser sends the owner's cookie"
    );
    let workspace = std::path::PathBuf::from(b.bot["workspace"].as_str().expect("workspace"));
    let rules = std::fs::read_to_string(workspace.join(".claude/rules/logins.md")).expect("rules");
    assert!(rules.contains("- 127.0.0.1"), "{rules}");

    // Taken back from the open browser: the site gets nothing.
    b.app
        .call(
            "logins.share",
            json!({ "site": site, "take": [b.bot["id"]] }),
        )
        .await
        .expect("take");
    restarted(&mut b, 3).await;
    let seen = cookies_seen(&mut b).await;
    assert!(!seen.contains("session=owner"), "{seen}");
    assert!(!workspace.join(".claude/rules/logins.md").exists());

    let left = b
        .app
        .call("logins.remove", json!({ "site": site }))
        .await
        .expect("remove");
    assert_eq!(left["logins"], json!([]));
    let all = daemon
        .browsers
        .profile_cookies(&profile, None)
        .await
        .expect("read");
    assert!(
        botloftd::browser::cookies_of_site(&all, site).is_empty(),
        "the logins profile is signed out too"
    );
}

#[tokio::test]
async fn a_bad_address_or_an_unknown_login_is_refused() {
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let bad = app
        .call(
            "logins.open",
            json!({ "address": "ftp://files.example.com" }),
        )
        .await
        .expect_err("not the web");
    assert!(bad.message.contains("not a web address"), "{bad:?}");
    let unknown = app
        .call("logins.share", json!({ "site": "reddit.com" }))
        .await
        .expect_err("no such login");
    assert!(unknown.message.contains("reddit.com"), "{unknown:?}");
    let list = app.call("logins.list", Value::Null).await.expect("list");
    assert_eq!(list, json!({ "logins": [], "window": null }));
}
