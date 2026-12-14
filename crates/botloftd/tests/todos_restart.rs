//! An agent's list of steps across a restart of the daemon (spec 45.3):
//! the copy the last finished turn saved comes back, for the same session.

mod common;

use botloft_core::ids::{ChatItemId, ConversationId};
use botloft_core::protocol::{BotState, ChatBody, ChatItem, TodoItem, TodoState, TurnItem};
use botloftd::state::Event;
use common::context::{bot, settle};
use common::stream;
use common::supervised::{Setup, setup};
use common::todos::{create, in_turn, states, update};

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
    restarted_after(s, vec![todos], copied, resumes);
}

/// The same after several turns of `copied`, each with its copy, oldest first.
fn restarted_after(s: &Setup, copies: Vec<Vec<TodoItem>>, copied: &str, resumes: Option<&str>) {
    let store = s.daemon.store();
    for todos in copies {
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
    }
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
}

#[tokio::test(start_paused = true)]
async fn a_restarted_daemon_keeps_a_list_the_last_turn_emptied_empty() {
    let s = setup().await;
    s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    // The copy of the turn before still holds a step: it must not come back.
    restarted_after(
        &s,
        vec![vec![step("1", TodoState::Pending)], Vec::new()],
        "session-1",
        Some("session-1"),
    );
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
