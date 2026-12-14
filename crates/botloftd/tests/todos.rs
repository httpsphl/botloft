//! An agent's list of steps (spec 45): Claude Code's task list read from
//! the calls that change it, live for the app and kept in the turn's line.

mod common;

use botloft_core::ids::{ChatItemId, ConversationId};
use botloft_core::protocol::{BotState, ChatBody, ChatItem, TodoItem, TodoState, TurnItem};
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

#[tokio::test(start_paused = true)]
async fn the_copy_a_turn_saved_is_the_list_a_restart_brings_back() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    in_turn(&s, &process, "session-1").await;
    create(&process, "1", "Read").await;
    create(&process, "2", "Test").await;
    process.emit(stream::result(false)).await;
    s.until(BotState::Idle).await;

    // A turn the restart cuts: what it did to the list is not in any copy.
    in_turn(&s, &process, "session-1").await;
    create(&process, "3", "Ship").await;
    settle().await;
    assert_eq!(bot(&s).todos.len(), 3);
    botloftd::todos::restore(&s.daemon);
    assert_eq!(
        states(&bot(&s).todos),
        [("1", TodoState::Pending), ("2", TodoState::Pending)],
        "the copy the last finished turn saved"
    );

    // Claude Code's ids still find the steps.
    update(&process, "toolu_u1", "2", "in_progress").await;
    settle().await;
    assert_eq!(
        states(&bot(&s).todos),
        [("1", TodoState::Pending), ("2", TodoState::InProgress)]
    );
}

/// What a daemon that starts again finds: only the copy saved at the end
/// of a turn of `copied`, while the conversation resumes `resumes`.
fn restarted(s: &Setup, todos: Vec<TodoItem>, copied: &str, resumes: Option<&str>) {
    let turn = TurnItem {
        duration_ms: 1000,
        tokens: None,
        cost_micros: None,
        error: None,
        stopped: false,
        quiet: false,
        todos: Some(todos),
        session: Some(copied.to_owned()),
    };
    let store = s.daemon.store();
    store
        .insert_chat_item(&ChatItem {
            id: ChatItemId::generate(),
            bot_id: s.bot.clone(),
            conversation_id: ConversationId::main_of(&s.bot),
            body: ChatBody::Turn(turn),
            created_at: 1,
            updated_at: 1,
        })
        .expect("copy");
    store.set_session_id(&s.bot, resumes).expect("session");
    drop(store);
    botloftd::todos::restore(&s.daemon);
}

fn step(id: &str, state: TodoState) -> TodoItem {
    TodoItem {
        id: id.to_owned(),
        subject: format!("Step {id}"),
        active_form: None,
        state,
    }
}

#[tokio::test(start_paused = true)]
async fn a_restarted_daemon_shows_the_list_of_the_same_session() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let list = vec![
        step("1", TodoState::InProgress),
        step("2", TodoState::Pending),
    ];
    restarted(&s, list, "session-1", Some("session-1"));
    assert_eq!(
        states(&bot(&s).todos),
        [("1", TodoState::InProgress), ("2", TodoState::Pending)],
        "before the agent touches it"
    );

    // Later calls find the steps by Claude Code's ids.
    in_turn(&s, &process, "session-1").await;
    update(&process, "toolu_u1", "1", "completed").await;
    create(&process, "3", "Ship").await;
    settle().await;
    assert_eq!(
        states(&bot(&s).todos),
        [
            ("1", TodoState::Completed),
            ("2", TodoState::Pending),
            ("3", TodoState::Pending)
        ]
    );
}

#[tokio::test(start_paused = true)]
async fn a_restarted_daemon_leaves_a_list_of_another_session_behind() {
    for resumes in [Some("session-2"), None] {
        let s = setup().await;
        s.runtime.process(1).await;
        s.until(BotState::Idle).await;
        restarted(
            &s,
            vec![step("1", TodoState::Pending)],
            "session-1",
            resumes,
        );
        assert!(bot(&s).todos.is_empty(), "resuming {resumes:?}");
    }
    // A list the last turn emptied stays empty.
    let s = setup().await;
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    restarted(&s, Vec::new(), "session-1", Some("session-1"));
    assert!(bot(&s).todos.is_empty());
}

#[tokio::test(start_paused = true)]
async fn a_list_brought_back_goes_when_claude_code_lost_the_session() {
    let s = setup().await;
    let process = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    restarted(
        &s,
        vec![step("1", TodoState::Pending)],
        "session-1",
        Some("session-1"),
    );
    let mut events = s.daemon.subscribe();
    process.emit(stream::no_conversation("session-1")).await;
    settle().await;
    assert!(bot(&s).todos.is_empty());
    let mut told = Vec::new();
    while let Ok(event) = events.try_recv() {
        if let Event::BotTodos(changed) = event {
            told.push(changed.todos.len());
        }
    }
    assert_eq!(told, [0]);
}
