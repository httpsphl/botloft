//! Rows for the tests of deleting a conversation: the fixture's first
//! agent, scout, with an archived conversation.

use botloft_core::ids::{BotId, ChatItemId, ConversationId};
use botloft_core::protocol::{ChatBody, ChatItem, TokenUsage, TurnItem};
use rusqlite::params;

use crate::tests::Fixture;
use crate::{ConversationRecord, Store};

/// The fixture with an archived conversation of its first agent, scout.
pub(super) fn archived(fx: &Fixture) -> ConversationId {
    let other = ConversationRecord::new(&fx.bots[0].id, 5);
    fx.store.insert_conversation(&other).expect("conversation");
    fx.store
        .set_conversation_archived(&other.id, Some(9))
        .expect("archive");
    other.id
}

pub(super) fn main_of(fx: &Fixture) -> ConversationId {
    ConversationId::main_of(&fx.bots[0].id)
}

/// An item of scout in `conversation`, of `kind`.
pub(super) fn item(fx: &Fixture, id: &str, conversation: &ConversationId, kind: &str, text: &str) {
    fx.store
        .conn
        .execute(
            "INSERT INTO chat_items (id, bot_id, kind, data, created_at, updated_at, \
             conversation_id) \
             VALUES (?1, ?2, ?3, json_object('kind', ?3, 'text', ?4), 1, 1, ?5)",
            params![
                id,
                fx.bots[0].id.as_str(),
                kind,
                text,
                conversation.as_str()
            ],
        )
        .expect("item");
}

/// A message to `bot`, read, delivered in `conversation`.
pub(super) fn message(fx: &Fixture, id: &str, bot: &BotId, conversation: &ConversationId) {
    let conn = &fx.store.conn;
    conn.execute(
        "INSERT INTO messages (id, crew_id, from_kind, to_bot_id, kind, body, created_at) \
         VALUES (?1, ?2, 'owner', ?3, 'note', 'body', 1)",
        params![id, fx.crew.id.as_str(), bot.as_str()],
    )
    .expect("message");
    conn.execute(
        "INSERT INTO deliveries (id, message_id, bot_id, state, next_attempt_at, updated_at, \
         read_at, conversation_id) VALUES (?1, ?2, ?3, 'sent', 0, 1, 1, ?4)",
        params![format!("dlv_{id}"), id, bot.as_str(), conversation.as_str()],
    )
    .expect("delivery");
}

/// An open task scout asked of writer (`tsk_1`) and a routine of scout
/// (`rtn_1`), both made in `conversation`.
pub(super) fn task_and_routine(fx: &Fixture, conversation: &ConversationId) {
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    fx.store
        .conn
        .execute_batch(&format!(
            "INSERT INTO tasks (id, crew_id, requester_bot_id, assignee_bot_id, status, \
              deadline_at, hops, created_at, updated_at, requester_conversation_id) \
              VALUES ('tsk_1', '{crew}', '{scout}', '{writer}', 'open', 1000, 1, 1, 1, \
              '{conversation}');
             INSERT INTO routines (id, bot_id, name, prompt, schedule, timezone, overlap, \
              missed, enabled, created_at, updated_at, conversation_id) VALUES ('rtn_1', \
              '{scout}', 'Daily', 'Go', '{{}}', 'UTC', 'skip', 'run_once', 1, 1, 1, \
              '{conversation}');",
            crew = fx.crew.id.as_str()
        ))
        .expect("task and routine");
}

pub(super) fn file(fx: &Fixture, id: &str, message: &str, path: &str) {
    fx.store
        .conn
        .execute(
            "INSERT INTO attachments (id, message_id, name, media_type, size, path, created_at) \
             VALUES (?1, ?2, 'a.pdf', 'application/pdf', 3, ?3, 1)",
            params![id, message, path],
        )
        .expect("attachment");
}

pub(super) fn count(store: &Store, sql: &str) -> i64 {
    store
        .conn
        .query_row(sql, [], |row| row.get(0))
        .expect("count")
}

pub(super) fn dangling(store: &Store) -> usize {
    let mut stmt = store
        .conn
        .prepare("PRAGMA foreign_key_check")
        .expect("check");
    stmt.query_map([], |_| Ok(())).expect("rows").count()
}

/// A turn of scout in `conversation` at `at`, a second long, with `input`
/// tokens read.
pub(super) fn turn(fx: &Fixture, conversation: &ConversationId, input: u64, at: i64) {
    let tokens = TokenUsage {
        input,
        cache_write: 1,
        reloaded: 0,
        cache_read: 2,
        output: 3,
    };
    let body = ChatBody::Turn(TurnItem {
        duration_ms: 1000,
        tokens: Some(tokens),
        cost_micros: None,
        error: None,
        stopped: false,
        quiet: false,
        todos: None,
        session: None,
    });
    let item = ChatItem {
        id: ChatItemId::generate(),
        bot_id: fx.bots[0].id.clone(),
        conversation_id: conversation.clone(),
        body,
        created_at: at,
        updated_at: at,
    };
    fx.store.insert_chat_item(&item).expect("turn");
}
