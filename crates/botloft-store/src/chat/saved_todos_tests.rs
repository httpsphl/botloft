use botloft_core::ids::{BotId, ChatItemId, ConversationId};
use botloft_core::protocol::{ChatBody, ChatItem, ReplyItem, TodoItem, TodoState, TurnItem};

use crate::tests::Fixture;

fn step(id: &str) -> TodoItem {
    TodoItem {
        id: id.to_owned(),
        subject: format!("Step {id}"),
        active_form: None,
        state: TodoState::Pending,
    }
}

fn turn(todos: Option<Vec<TodoItem>>, session: Option<&str>) -> ChatBody {
    ChatBody::Turn(TurnItem {
        duration_ms: 1000,
        tokens: None,
        cost_micros: None,
        error: None,
        stopped: false,
        quiet: false,
        todos,
        session: session.map(str::to_owned),
    })
}

fn add(fx: &Fixture, bot: &BotId, body: ChatBody) {
    add_at(fx, bot, body, 10);
}

/// A chat item whose clock said `at` when it was written.
fn add_at(fx: &Fixture, bot: &BotId, body: ChatBody, at: i64) {
    fx.store
        .insert_chat_item(&ChatItem {
            id: ChatItemId::generate(),
            bot_id: bot.clone(),
            conversation_id: ConversationId::main_of(bot),
            body,
            created_at: at,
            updated_at: at,
        })
        .expect("insert");
}

fn ids(saved: &[(ConversationId, Vec<TodoItem>)], bot: &BotId) -> Option<Vec<String>> {
    saved
        .iter()
        .find(|(conversation, _)| *conversation == ConversationId::main_of(bot))
        .map(|(_, todos)| todos.iter().map(|todo| todo.id.clone()).collect())
}

#[test]
fn the_last_copy_of_the_session_still_resumed_comes_back() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    fx.store.set_session_id(bot, Some("s1")).expect("session");
    add(&fx, bot, turn(Some(vec![step("1")]), Some("s1")));
    add(&fx, bot, turn(Some(vec![step("1"), step("2")]), Some("s1")));
    // A turn that left the list alone has no copy and is skipped.
    add(&fx, bot, turn(None, None));
    add(
        &fx,
        bot,
        ChatBody::Reply(ReplyItem {
            text: "Done.".into(),
            cloud: None,
        }),
    );
    let saved = fx.store.saved_todos().expect("saved");
    assert_eq!(saved.len(), 1);
    assert_eq!(ids(&saved, bot), Some(vec!["1".into(), "2".into()]));
}

#[test]
fn a_copy_of_another_session_or_without_one_stays_behind() {
    let fx = Fixture::new();
    let (old, unmarked) = (&fx.bots[0].id, &fx.bots[1].id);
    fx.store.set_session_id(old, Some("s2")).expect("session");
    add(&fx, old, turn(Some(vec![step("1")]), Some("s1")));
    // A copy from before copies said their session.
    fx.store
        .set_session_id(unmarked, Some("s1"))
        .expect("session");
    add(&fx, unmarked, turn(Some(vec![step("1")]), None));
    assert!(fx.store.saved_todos().expect("saved").is_empty());
}

#[test]
fn a_list_the_last_turn_emptied_stays_empty() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    fx.store.set_session_id(bot, Some("s1")).expect("session");
    add(&fx, bot, turn(Some(vec![step("1")]), Some("s1")));
    add(&fx, bot, turn(Some(Vec::new()), Some("s1")));
    assert!(fx.store.saved_todos().expect("saved").is_empty());
}

#[test]
fn the_copy_written_last_wins_whatever_the_clock_said() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    fx.store.set_session_id(bot, Some("s1")).expect("session");
    add_at(&fx, bot, turn(Some(vec![step("1")]), Some("s1")), 30);
    // The computer's clock went back before the turn that emptied the list.
    add_at(&fx, bot, turn(Some(Vec::new()), Some("s1")), 20);
    assert!(fx.store.saved_todos().expect("saved").is_empty());
    add_at(&fx, bot, turn(Some(vec![step("2")]), Some("s1")), 10);
    let saved = fx.store.saved_todos().expect("saved");
    assert_eq!(ids(&saved, bot), Some(vec!["2".into()]));
}

#[test]
fn a_conversation_that_starts_anew_has_no_list() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    fx.store.set_session_id(bot, Some("s1")).expect("session");
    add(&fx, bot, turn(Some(vec![step("1")]), Some("s1")));
    fx.store.set_session_id(bot, None).expect("fresh start");
    assert!(fx.store.saved_todos().expect("saved").is_empty());
}

#[test]
fn an_archived_conversation_keeps_its_list() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    fx.store.set_session_id(bot, Some("s1")).expect("session");
    add(&fx, bot, turn(Some(vec![step("1")]), Some("s1")));
    fx.store
        .set_conversation_archived(&ConversationId::main_of(bot), Some(20))
        .expect("archive");
    let saved = fx.store.saved_todos().expect("saved");
    assert_eq!(ids(&saved, bot), Some(vec!["1".into()]));
}
