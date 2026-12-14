//! What the tests of an agent's list of steps share (spec 45): Claude
//! Code's task calls as the fake process sends them.

use botloft_core::protocol::{ChatBody, TodoItem, TodoState, TurnItem};
use botloftd::runtime::fake::FakeProcess;
use serde_json::{Value, json};

use super::stream;
use super::supervised::Setup;

/// How Claude Code 2.1.331 answers `TaskCreate`: the line it prints and its
/// own record of the call.
pub fn created(id: &str, subject: &str) -> Value {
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

pub async fn create(process: &FakeProcess, id: &str, subject: &str) {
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

pub async fn update(process: &FakeProcess, call: &str, id: &str, status: &str) {
    let input = json!({ "taskId": id, "status": status });
    process
        .emit(stream::tool_use(call, "TaskUpdate", input))
        .await;
    let printed = format!("Updated task #{id} status");
    process
        .emit(stream::tool_result(call, &printed, false))
        .await;
}

pub fn states(todos: &[TodoItem]) -> Vec<(&str, TodoState)> {
    todos
        .iter()
        .map(|todo| (todo.id.as_str(), todo.state))
        .collect()
}

/// The line that closed the last turn; the history comes newest first.
pub fn last_turn(s: &Setup) -> TurnItem {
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
pub async fn in_turn(s: &Setup, process: &FakeProcess, session: &str) {
    s.message("hi");
    process.emit(stream::began(session)).await;
}
