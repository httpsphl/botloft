//! What a bot leaves running in the background (spec 33.4): the live list
//! Claude Code sends, and stopping one of its tasks.

mod common;

use std::time::Duration;

use botloft_core::protocol::{BackgroundKind, BotState, BotsStopTaskParams, ChatBody};
use botloftd::background;
use botloftd::clock::Clock;
use botloftd::service::ApiError;
use botloftd::state::Event;
use common::context::{bot, settle};
use common::stream;
use common::supervised::{Setup, setup};
use serde_json::{Value, json};

/// `system/background_tasks_changed` as Claude Code 2.1.309 sends it.
fn live(tasks: Value) -> Value {
    json!({ "type": "system", "subtype": "background_tasks_changed", "tasks": tasks })
}

fn command(id: &str) -> Value {
    json!({ "task_id": id, "run_id": format!("run-{id}"), "task_type": "local_bash",
            "description": "Start the dev server" })
}

#[tokio::test(start_paused = true)]
async fn the_live_list_replaces_the_one_before_without_claude_codes_own() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let mut events = s.daemon.subscribe();
    assert!(bot(&s).background.is_empty());

    let watcher = json!({ "task_id": "w1", "task_type": "local_bash",
                          "description": "Watch for updates", "ambient": true });
    process.emit(live(json!([command("b1"), watcher]))).await;
    settle().await;
    let tasks = bot(&s).background;
    assert_eq!(tasks.len(), 1, "Claude Code's own watcher stays out");
    assert_eq!(tasks[0].task_id, "b1");
    assert_eq!(tasks[0].kind, BackgroundKind::Command);
    assert_eq!(tasks[0].description, "Start the dev server");
    let first_seen = tasks[0].seen_at;

    // A subagent joins later; the command keeps the time it was first seen.
    tokio::time::advance(std::time::Duration::from_secs(30)).await;
    let agent = json!({ "task_id": "a1", "task_type": "local_agent",
                        "description": "Review the report" });
    process.emit(live(json!([command("b1"), agent]))).await;
    settle().await;
    let tasks = bot(&s).background;
    assert_eq!(tasks.len(), 2);
    assert_eq!(tasks[0].seen_at, first_seen);
    assert_eq!(tasks[1].kind, BackgroundKind::Agent);

    // The same list again tells the app nothing new.
    process
        .emit(live(json!([command("b1"), {
        "task_id": "a1", "task_type": "local_agent", "description": "Review the report" }])))
        .await;
    settle().await;
    let mut told = Vec::new();
    while let Ok(event) = events.try_recv() {
        if let Event::BotBackground(changed) = event {
            told.push(changed.tasks.len());
        }
    }
    assert_eq!(told, [1, 2]);
}

#[tokio::test(start_paused = true)]
async fn stopping_a_task_asks_claude_code_and_the_list_follows() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    process.emit(live(json!([command("b1")]))).await;
    settle().await;

    let stop = |task: &str| {
        background::stop(
            &s.daemon,
            BotsStopTaskParams {
                bot_id: s.bot.clone(),
                task_id: task.to_owned(),
                conversation_id: None,
            },
        )
    };
    assert!(matches!(stop("nope"), Err(ApiError::NotFound(_))));
    stop("b1").expect("stop");
    let asked: Vec<Value> = process
        .control_lines()
        .into_iter()
        .filter(|line| line["request"]["subtype"] == "stop_task")
        .collect();
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0]["type"], "control_request");
    assert_eq!(asked[0]["request"]["task_id"], "b1");

    // Claude Code ends it and sends the list without it.
    process.emit(live(json!([]))).await;
    settle().await;
    assert!(bot(&s).background.is_empty());
}

/// `sleep 12` left in the background, as Claude Code 2.1.331 sends the call.
fn sleeps(call: &str) -> Value {
    stream::tool_use(
        call,
        "Bash",
        json!({ "command": "sleep 12", "description": "Sleep 12 seconds in background",
                "run_in_background": true }),
    )
}

/// `system/task_started` as Claude Code 2.1.331 sends it.
fn started(task: &str, call: &str, backgrounded: bool) -> Value {
    json!({ "type": "system", "subtype": "task_started", "task_id": task,
            "run_id": format!("run-{task}"), "tool_use_id": call,
            "description": "Sleep 12 seconds in background",
            "is_backgrounded": backgrounded, "task_type": "local_bash" })
}

fn until(s: &Setup) -> Vec<Option<i64>> {
    bot(s).background.iter().map(|task| task.until).collect()
}

#[tokio::test(start_paused = true)]
async fn a_command_that_only_waits_is_due_when_its_wait_is_over() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let mut events = s.daemon.subscribe();

    process.emit(sleeps("toolu_1")).await;
    process.emit(live(json!([command("b1")]))).await;
    settle().await;
    assert_eq!(until(&s), [None]);
    s.clock.advance(Duration::from_millis(1_200));
    let seen = s.clock.now_ms();
    process.emit(started("b1", "toolu_1", true)).await;
    settle().await;
    assert_eq!(until(&s), [Some(seen + 12_000)]);
    let mut told = Vec::new();
    while let Ok(event) = events.try_recv() {
        if let Event::BotBackground(changed) = event {
            told.push(changed.tasks[0].until);
        }
    }
    assert_eq!(told, [None, Some(seen + 12_000)]);

    // The next list keeps it, as it keeps when the task was first seen.
    s.clock.advance(Duration::from_secs(5));
    process
        .emit(live(json!([command("b1"), command("b2")])))
        .await;
    settle().await;
    assert_eq!(until(&s), [Some(seen + 12_000), None]);

    // Once it left the list its time is forgotten: listed again with no
    // new start, it has none.
    process.emit(live(json!([]))).await;
    process.emit(live(json!([command("b1")]))).await;
    settle().await;
    assert_eq!(until(&s), [None]);
}

#[tokio::test(start_paused = true)]
async fn the_task_may_start_before_the_list_has_it() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;

    process.emit(sleeps("toolu_1")).await;
    let seen = s.clock.now_ms();
    process.emit(started("b1", "toolu_1", true)).await;
    settle().await;
    assert!(bot(&s).background.is_empty());
    s.clock.advance(Duration::from_millis(300));
    process.emit(live(json!([command("b1")]))).await;
    settle().await;
    assert_eq!(until(&s), [Some(seen + 12_000)]);
}

#[tokio::test(start_paused = true)]
async fn a_command_that_does_more_than_wait_has_no_end_time() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;

    let builds = json!({ "command": "sleep 5; npm run build", "run_in_background": true });
    process
        .emit(stream::tool_use("toolu_1", "Bash", builds))
        .await;
    let watches = json!({ "command": "sleep 5", "description": "Watch" });
    process
        .emit(stream::tool_use("toolu_2", "Monitor", watches))
        .await;
    process
        .emit(live(json!([command("b1"), command("b2")])))
        .await;
    process.emit(started("b1", "toolu_1", true)).await;
    process.emit(started("b2", "toolu_2", true)).await;
    settle().await;
    assert_eq!(until(&s), [None, None]);

    // A wait the bot sits through in its turn is not left in the background.
    process.emit(sleeps("toolu_3")).await;
    process.emit(started("f1", "toolu_3", false)).await;
    process
        .emit(live(json!([command("b1"), command("b2"), command("f1")])))
        .await;
    settle().await;
    assert_eq!(until(&s), [None, None, None]);
    // Its call is spent: a task that names it later has no time either.
    process.emit(started("f2", "toolu_3", true)).await;
    process
        .emit(live(json!([command("b1"), command("b2"), command("f2")])))
        .await;
    settle().await;
    assert_eq!(until(&s), [None, None, None]);
}

#[tokio::test(start_paused = true)]
async fn the_wait_ends_with_the_process() {
    let s = setup().await;
    let first = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    first.emit(sleeps("toolu_1")).await;
    first.emit(live(json!([command("b1")]))).await;
    first.emit(started("b1", "toolu_1", true)).await;
    // A call whose task had not started yet.
    first.emit(sleeps("toolu_2")).await;
    settle().await;
    assert!(until(&s)[0].is_some());

    first.exit(1).await;
    settle().await;
    assert!(bot(&s).background.is_empty());
    let second = s.runtime.process(2).await;
    s.until(BotState::Idle).await;
    second.emit(started("b2", "toolu_2", true)).await;
    second.emit(live(json!([command("b2")]))).await;
    settle().await;
    assert_eq!(until(&s), [None]);
}

/// How long the chat says tool call `call` waits.
fn wait_of(s: &Setup, call: &str) -> Option<u64> {
    let item = s.daemon.store().tool_item(&s.bot, call).expect("store");
    match item.expect("item").body {
        ChatBody::Tool(tool) => tool.wait_ms,
        _ => panic!("not a tool call"),
    }
}

#[tokio::test(start_paused = true)]
async fn a_wait_inside_the_turn_says_for_how_long_in_the_chat() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;

    // As Claude Code 2.1.331 sent it when asked to wait about 10 seconds.
    let waits = json!({ "command": "Start-Sleep -Seconds 10; Get-Date -Format \"HH:mm\"",
                        "description": "Wait 10 seconds, then print the time" });
    process
        .emit(stream::tool_use("toolu_1", "PowerShell", waits))
        .await;
    // In the background the call returns at once: the wait is the task's.
    process.emit(sleeps("toolu_2")).await;
    let tests = json!({ "command": "npm test" });
    process
        .emit(stream::tool_use("toolu_3", "Bash", tests))
        .await;
    settle().await;

    assert_eq!(wait_of(&s, "toolu_1"), Some(10_000));
    assert_eq!(wait_of(&s, "toolu_2"), None);
    assert_eq!(wait_of(&s, "toolu_3"), None);
}

#[tokio::test(start_paused = true)]
async fn the_list_ends_with_the_process() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    process.emit(live(json!([command("b1")]))).await;
    settle().await;
    assert_eq!(bot(&s).background.len(), 1);

    process.exit(1).await;
    settle().await;
    assert!(bot(&s).background.is_empty());
}
