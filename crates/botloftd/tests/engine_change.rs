//! An agent goes on with another engine (`bots.setAgent`, spec 30.5): its
//! folder, memory, chat and routines stay, its conversations start anew, and
//! nothing of the old engine is left in its way.

mod common;

use std::path::PathBuf;

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotState, EnginesOn};
use common::conversations::{nth_process, replies, resumes, send, turn};
use common::{Client, TestDaemon, codex};
use serde_json::{Value, json};

struct One {
    t: TestDaemon,
    app: Client,
    bot: Value,
}

/// An agent on Claude Code that already talked, with something of its own in
/// its folder and a routine.
async fn one() -> One {
    let t = TestDaemon::start_supervised().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let new = json!({ "name": "Ana", "role": "Helps", "instructions": "Be brief",
        "model": "opus" });
    let bot = app.call("bots.create", new).await.expect("bot");
    let first = nth_process(&t, 0).await;
    t.until_state(&bot, BotState::Idle).await;
    send(&mut app, &bot, "hi", None).await;
    let line = first.wait_lines(1).await.remove(0);
    turn(&first, &line, "claude-1", "Hello!").await;
    t.until_state(&bot, BotState::Idle).await;
    std::fs::write(folder(&bot).join("MEMORY.md"), "Likes tea").expect("memory");
    let routine = json!({ "botId": bot["id"], "name": "Morning", "prompt": "Look",
        "schedule": { "kind": "weekly", "days": [1], "time": "08:00" }, "timezone": "UTC" });
    app.call("routines.create", routine).await.expect("routine");
    One { t, app, bot }
}

fn folder(bot: &Value) -> PathBuf {
    PathBuf::from(bot["workspace"].as_str().expect("workspace"))
}

impl One {
    async fn to(&mut self, agent: &str) -> Result<Value, String> {
        let change = json!({ "botId": self.bot["id"], "agent": agent });
        let changed = self.app.call("bots.setAgent", change).await;
        changed.map_err(|err| format!("{err:?}"))
    }

    fn session(&self) -> Option<String> {
        let id: BotId = self.bot["id"].as_str().expect("id").parse().expect("id");
        let store = self.t.daemon.store();
        let main = botloft_core::ids::ConversationId::main_of(&id);
        let kept = store.conversation(&main).expect("query");
        kept.expect("conversation").session_id
    }

    async fn changes_told(&mut self) -> usize {
        let history = json!({ "botId": self.bot["id"] });
        let chat = self.app.call("chat.history", history).await;
        let chat = chat.expect("history");
        let items = chat.as_array().expect("items").iter();
        items
            .filter(|item| item["body"]["code"] == "engine_changed")
            .count()
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_goes_to_codex_and_comes_back_with_what_is_its_own() {
    let mut one = one().await;
    assert_eq!(one.session().as_deref(), Some("claude-1"));
    let changed = one.to("codex").await.expect("to Codex");
    assert_eq!(changed["agent"], "codex");
    // The model it had stays for the way back; this engine picks its own.
    assert_eq!(changed["model"], "opus");
    assert_eq!(changed["agentModel"], Value::Null);
    assert_eq!(changed["modelVersion"], Value::Null);

    let second = nth_process(&one.t, 1).await;
    assert_eq!(second.spec.cwd, folder(&one.bot));
    codex::handshake(&second, "th-1").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    // A new thread there, which the chat says; the talk is still in it.
    assert!(!codex::methods(&second).contains(&"thread/resume".to_owned()));
    assert_eq!(one.changes_told().await, 1);
    assert_eq!(replies(&mut one.app, &one.bot, None).await, ["Hello!"]);
    let kept = |file: &str| std::fs::read_to_string(folder(&one.bot).join(file));
    assert_eq!(kept("MEMORY.md").expect("memory"), "Likes tea");
    assert!(kept("AGENTS.md").expect("rules").contains("Be brief"));
    let routines = json!({ "botId": one.bot["id"] });
    let routines = one.app.call("routines.list", routines).await;
    assert_eq!(routines.expect("routines")[0]["name"], "Morning");

    let back = one.to("claude").await.expect("back");
    assert_eq!(
        (&back["agent"], &back["model"]),
        (&json!("claude"), &json!("opus"))
    );
    let third = nth_process(&one.t, 2).await;
    assert_eq!(resumes(&third), None);
    assert!(third.args().iter().any(|arg| arg == "opus"));
    // The rules written for Codex are not left for Claude Code to find.
    assert!(!folder(&one.bot).join("AGENTS.md").exists());
}

#[tokio::test(flavor = "multi_thread")]
async fn it_waits_for_the_work_and_for_an_engine_that_can_run() {
    let mut one = one().await;
    send(&mut one.app, &one.bot, "work", None).await;
    one.t.until_state(&one.bot, BotState::Busy).await;
    let refused = one.to("codex").await.expect_err("working");
    assert!(refused.contains("is working"), "{refused}");
    assert_eq!(one.t.runtime.processes().len(), 1);

    let supervisor = &one.t.daemon.supervisor;
    supervisor.set_engines(EnginesOn::default());
    let refused = one.to("codex").await.expect_err("switched off");
    assert!(refused.contains("not available"), "{refused}");
    // The one it is on is no change, whatever it does.
    let same = one.to("claude").await.expect("the same");
    assert_eq!(same["agent"], "claude");
    assert_eq!(one.changes_told().await, 0);
}

/// One that its engine stopped for want of a sign-in runs on the other.
#[tokio::test(flavor = "multi_thread")]
async fn what_stopped_it_on_one_engine_is_not_of_the_other() {
    let mut one = one().await;
    one.to("agy").await.expect("to Antigravity");
    let second = nth_process(&one.t, 1).await;
    common::agy::initialize(&second, "1.6.3").await;
    let new = common::agy::sent(&second, "session/new", 1).await;
    common::agy::refuse(&second, &new, -32000, "Authentication required").await;
    one.t.until_state(&one.bot, BotState::AuthError).await;

    one.to("claude").await.expect("to Claude Code");
    nth_process(&one.t, 2).await;
    one.t.until_state(&one.bot, BotState::Idle).await;
}

#[tokio::test]
async fn a_main_assistant_from_another_engine_gets_opus_on_claude_code() {
    let t = TestDaemon::start().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let new = json!({ "name": "Juno", "role": "Helps", "instructions": "", "agent": "codex" });
    let bot = app.call("bots.create", new).await.expect("bot");
    let main = json!({ "botId": bot["id"] });
    app.call("assistants.setMain", main).await.expect("main");
    common::engines::supervise(&t);
    let first = nth_process(&t, 0).await;
    codex::handshake(&first, "th-1").await;
    let change = json!({ "botId": bot["id"], "agent": "claude" });
    let changed = app.call("bots.setAgent", change).await.expect("changed");
    assert_eq!(
        (&changed["model"], &changed["effort"]),
        (&json!("opus"), &json!("medium"))
    );
}
