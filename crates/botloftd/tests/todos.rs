//! An agent's list of steps (spec 45): Claude Code's task list read from
//! the calls that change it, live for the app and kept in the turn's line.

mod common;

use botloft_core::protocol::{BotState, ChatBody, TodoItem, TodoState, TurnItem};
use botloftd::runtime::fake::FakeProcess;
use botloftd::state::Event;
use common::context::{bot, settle};
use common::stream;
use common::supervised::{Setup, setup};
use serde_json::{Value, json};

/// How Claude Code 2.1.331 answers `TaskCreate`: the line it prints and its
/// own record of the call.
fn created(id: &str, subject: &str) -> Value {
    json!({
        "type": "user",
        "message": { "role": "user", "content": [
            { "type": "tool_result", "tool_use_id": format!("toolu_c{id}"),
              "content": format!("Task #{id} created successfully: {subject}") }
        ] },
        "tool_use_result": { "task": { "id": id, "subject": subject } },
        "parent_tool_use_id": null,
    })
}

async fn create(process: &FakeProcess, id: &str, subject: &str) {
    let input = json!({ "subject": subject, "description": "…",
                        "activeForm": format!("Doing {subject}") });
    process
        .emit(stream::tool_use(
            &format!("toolu_c{id}"),
            "TaskCreate",
            input,
        ))
        .await;
    process.emit(created(id, subject)).await;
}

async fn update(process: &FakeProcess, call: &str, id: &str, status: &str) {
    let input = json!({ "taskId": id, "status": status });
    process
        .emit(stream::tool_use(call, "TaskUpdate", input))
        .await;
    let printed = format!("Updated task #{id} status");
    process
        .emit(stream::tool_result(call, &printed, false))
        .await;
}

fn states(todos: &[TodoItem]) -> Vec<(&str, TodoState)> {
    todos
        .iter()
        .map(|todo| (todo.id.as_str(), todo.state))
        .collect()
}

/// The line that closed the last turn; the history comes newest first.
fn last_turn(s: &Setup) -> TurnItem {
    s.daemon
        .store()
        .chat_history(&s.bot, None, 100)
        .expect("history")
        .into_iter()
        .find_map(|item| match item.body {
            ChatBody::Turn(turn) => Some(turn),
            _ => None,
        })
        .expect("a turn")
}

/// The bot in a turn of `session`.
async fn in_turn(s: &Setup, process: &FakeProcess, session: &str) {
    s.message("hi");
    process.emit(stream::began(session)).await;
}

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
