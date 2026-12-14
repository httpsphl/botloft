//! An agent's list of steps (spec 45): Claude Code's task list read from
//! the calls that change it, live for the app and kept in the turn's line.

mod common;

use botloft_core::protocol::{BotState, TodoState};
use botloftd::state::Event;
use common::context::{bot, settle};
use common::stream;
use common::supervised::setup;
use common::todos::{create, in_turn, last_turn, states, update};
use serde_json::json;

#[tokio::test(start_paused = true)]
async fn the_list_follows_the_calls_and_the_turn_keeps_a_copy() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    assert_eq!(
        process.env("CLAUDE_CODE_ENABLE_TODO_TOOLS").as_deref(),
        Some("1"),
        "every model gets the list"
    );
    in_turn(&s, &process, "session-1").await;
    let mut events = s.daemon.subscribe();
    create(&process, "1", "Read").await;
    create(&process, "2", "Test").await;
    update(&process, "toolu_u1", "1", "in_progress").await;
    settle().await;
    let todos = bot(&s).todos;
    assert_eq!(
        states(&todos),
        [("1", TodoState::InProgress), ("2", TodoState::Pending)]
    );
    assert_eq!(todos[0].active_form.as_deref(), Some("Doing Read"));

    // A call that failed changes nothing.
    let input = json!({ "taskId": "2", "status": "completed" });
    process
        .emit(stream::tool_use("toolu_u2", "TaskUpdate", input))
        .await;
    process
        .emit(stream::tool_result("toolu_u2", "Task not found", true))
        .await;
    update(&process, "toolu_u3", "1", "completed").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;
    settle().await;

    let kept = last_turn(&s).todos.expect("a copy");
    assert_eq!(
        states(&kept),
        [("1", TodoState::Completed), ("2", TodoState::Pending)]
    );
    let mut told = Vec::new();
    while let Ok(event) = events.try_recv() {
        if let Event::BotTodos(changed) = event {
            told.push(changed.todos.len());
        }
    }
    assert_eq!(told, [1, 2, 2, 2], "each change, and only those");

    // A turn that leaves the list alone keeps no copy of it.
    in_turn(&s, &process, "session-1").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;
    assert_eq!(last_turn(&s).todos, None);
    assert_eq!(bot(&s).todos.len(), 2, "the list stays with the session");
}

#[tokio::test(start_paused = true)]
async fn a_new_session_starts_without_the_old_list() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    in_turn(&s, &process, "session-1").await;
    create(&process, "1", "Read").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;
    assert_eq!(bot(&s).todos.len(), 1);

    // Claude Code went on in another session, as after a fresh start.
    in_turn(&s, &process, "session-2").await;
    settle().await;
    assert!(bot(&s).todos.is_empty());
}

#[tokio::test(start_paused = true)]
async fn a_turn_that_changes_the_list_keeps_its_session() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    in_turn(&s, &process, "session-1").await;
    create(&process, "1", "Read").await;
    create(&process, "2", "Test").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;
    assert_eq!(last_turn(&s).session.as_deref(), Some("session-1"));

    // A turn that empties the list keeps it empty, not the older copy.
    in_turn(&s, &process, "session-1").await;
    update(&process, "toolu_d1", "1", "deleted").await;
    update(&process, "toolu_d2", "2", "deleted").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;
    assert_eq!(last_turn(&s).todos, Some(Vec::new()));
}
