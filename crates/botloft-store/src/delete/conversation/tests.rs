//! Tests for deleting an archived conversation (spec 40.3).

use botloft_core::ids::{ChatItemId, ConversationId};

use super::fixture::{
    archived, count, dangling, file, item, main_of, message, task_and_routine, turn,
};
use crate::tests::Fixture;
use crate::{ConversationRecord, SearchFilter, Store, fts_query};

#[test]
fn a_main_or_open_conversation_is_not_deleted() {
    let fx = Fixture::new();
    let open = ConversationRecord::new(&fx.bots[0].id, 5);
    fx.store.insert_conversation(&open).expect("conversation");
    item(&fx, "itm_open", &open.id, "reply", "hello");
    item(&fx, "itm_main", &main_of(&fx), "reply", "hello");
    let unknown = ConversationRecord::new(&fx.bots[0].id, 5).id;
    for id in [&open.id, &main_of(&fx), &unknown] {
        assert_eq!(fx.store.delete_conversation(id).expect("delete"), None);
    }
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM conversations"), 3);
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM chat_items"), 2);
}

#[test]
fn a_deleted_conversation_takes_its_items_questions_approvals_reactions_and_cards() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let bot = fx.bots[0].id.as_str();
    item(&fx, "itm_reply", &gone, "reply", "Here is the plan");
    item(&fx, "itm_question", &gone, "question", "Which one?");
    item(&fx, "itm_approval", &gone, "approval", "ls");
    item(&fx, "itm_card", &gone, "card", "Report");
    message(&fx, "msg_1", &fx.bots[0].id, &gone);
    file(&fx, "att_1", "msg_1", "attachments/2026-12-14/a.pdf");
    let conn = &fx.store.conn;
    conn.execute_batch(&format!(
        "INSERT INTO questions (id, crew_id, bot_id, chat_item_id, text, options, status, \
          answer, created_at) VALUES ('qst_1', '{crew}', '{bot}', 'itm_question', 'Which one?', \
          '[]', 'answered', 'A', 1);
         UPDATE messages SET question_id = 'qst_1' WHERE id = 'msg_1';
         INSERT INTO approvals (id, bot_id, chat_item_id, tool_use_id, tool_name, summary, \
          input, status, created_at) VALUES ('apr_1', '{bot}', 'itm_approval', 't', 'Bash', \
          'ls', '{{}}', 'expired', 1);
         INSERT INTO reactions (item_id, bot_id, emoji, quote, created_at, sent_in) \
          VALUES ('itm_reply', '{bot}', '+1', 'Here', 1, 'msg_1');
         INSERT INTO posts (id, bot_id, title, body, icon, card_id, source, created_at, \
          updated_at) VALUES ('pst_1', '{bot}', 'News', 'Read it', 'news', 'itm_card', \
          'agent', 1, 1);",
        crew = fx.crew.id.as_str()
    ))
    .expect("rows");

    let deleted = fx
        .store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    assert_eq!(deleted, fx.bots[0].id);
    // The rows of its files go; the files stay in the agent's folder.
    for table in [
        "chat_items",
        "questions",
        "approvals",
        "reactions",
        "messages",
        "deliveries",
        "attachments",
    ] {
        let rows = count(&fx.store, &format!("SELECT COUNT(*) FROM {table}"));
        assert_eq!(rows, 0, "{table}");
    }
    assert_eq!(fx.store.conversation(&gone).expect("read"), None);
    // The news keeps its post, without the document.
    let unlinked = "SELECT COUNT(*) FROM posts WHERE card_id IS NULL AND body = 'Read it'";
    assert_eq!(count(&fx.store, unlinked), 1);
    assert_eq!(dangling(&fx.store), 0);
    assert_eq!(fx.store.delete_conversation(&gone).expect("again"), None);
}

#[test]
fn what_others_use_stays() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    item(&fx, "itm_gone", &gone, "reply", "bye");
    item(&fx, "itm_main", &main_of(&fx), "reply", "kept");
    message(&fx, "msg_gone", scout, &gone);
    message(&fx, "msg_main", scout, &main_of(&fx));
    // What scout sent to writer is writer's.
    message(&fx, "msg_sent", writer, &ConversationId::main_of(writer));
    task_and_routine(&fx, &gone);
    let conn = &fx.store.conn;
    conn.execute_batch(&format!(
        "UPDATE messages SET from_kind = 'bot', from_bot_id = '{scout}' WHERE id = 'msg_sent';
         INSERT INTO turn_costs (bot_id, at, cost) VALUES ('{scout}', 1, 0.5);"
    ))
    .expect("rows");

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    let ids = |table: &str| -> Vec<String> {
        let mut stmt = conn
            .prepare(&format!("SELECT id FROM {table} ORDER BY id"))
            .expect("ids");
        let rows = stmt.query_map([], |row| row.get(0)).expect("rows");
        rows.collect::<rusqlite::Result<_>>().expect("ids")
    };
    assert_eq!(ids("chat_items"), ["itm_main"]);
    assert_eq!(ids("messages"), ["msg_main", "msg_sent"]);
    assert_eq!(ids("deliveries"), ["dlv_msg_main", "dlv_msg_sent"]);
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM turn_costs"), 1);
    let main_now = "SELECT COUNT(*) FROM tasks WHERE requester_conversation_id IS NULL";
    assert_eq!(count(&fx.store, main_now), 1);
    let main_now = "SELECT COUNT(*) FROM routines WHERE conversation_id IS NULL";
    assert_eq!(count(&fx.store, main_now), 1);
    assert_eq!(fx.store.conversations(Some(scout)).expect("list").len(), 1);
    assert_eq!(dangling(&fx.store), 0);
}

#[test]
fn a_message_moved_to_the_main_one_stays_without_its_item() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    message(&fx, "msg_late", &fx.bots[0].id, &gone);
    item(&fx, "itm_inbound", &gone, "inbound", "late");
    // Not yet taken up when the owner archived it.
    fx.store
        .conn
        .execute(
            "UPDATE deliveries SET state = 'pending', read_at = NULL",
            [],
        )
        .expect("pending");
    fx.store
        .move_deliveries(&gone, &main_of(&fx))
        .expect("moved");

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM chat_items"), 0);
    let kept = format!(
        "SELECT COUNT(*) FROM deliveries WHERE message_id = 'msg_late' \
         AND conversation_id = '{}'",
        main_of(&fx)
    );
    assert_eq!(count(&fx.store, &kept), 1);
}

#[test]
fn a_message_that_carried_a_reaction_from_another_conversation_stays() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    item(&fx, "itm_main", &main_of(&fx), "reply", "Done");
    message(&fx, "msg_took", &fx.bots[0].id, &gone);
    fx.store
        .conn
        .execute(
            "INSERT INTO reactions (item_id, bot_id, emoji, quote, created_at, sent_in) \
             VALUES ('itm_main', ?1, '+1', 'Done', 1, 'msg_took')",
            [fx.bots[0].id.as_str()],
        )
        .expect("reaction");

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM reactions"), 1);
    // Its delivery has nowhere else to be but the main one.
    let kept = format!(
        "SELECT COUNT(*) FROM deliveries WHERE message_id = 'msg_took' \
         AND conversation_id = '{}'",
        main_of(&fx)
    );
    assert_eq!(count(&fx.store, &kept), 1);
    assert_eq!(dangling(&fx.store), 0);
}

#[test]
fn a_message_not_yet_delivered_or_read_stays_and_goes_to_the_main_one() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let scout = &fx.bots[0].id;
    // A task's result that came after the archiving, and one written to
    // the process but whose turn has not begun.
    message(&fx, "msg_result", scout, &gone);
    message(&fx, "msg_unread", scout, &gone);
    file(&fx, "att_result", "msg_result", "attachments/d/result.pdf");
    let conn = &fx.store.conn;
    conn.execute_batch(
        "UPDATE deliveries SET state = 'pending', read_at = NULL WHERE message_id = 'msg_result';
         UPDATE deliveries SET read_at = NULL WHERE message_id = 'msg_unread';",
    )
    .expect("waiting");

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    let in_main = format!(
        "SELECT COUNT(*) FROM deliveries WHERE conversation_id = '{}' \
         AND message_id IN ('msg_result', 'msg_unread')",
        main_of(&fx)
    );
    assert_eq!(count(&fx.store, &in_main), 2);
    let pending = "SELECT COUNT(*) FROM deliveries WHERE message_id = 'msg_result' \
         AND state = 'pending'";
    assert_eq!(count(&fx.store, pending), 1);
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM messages"), 2);
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM attachments"), 1);
    assert_eq!(dangling(&fx.store), 0);
}

#[test]
fn a_message_of_an_open_task_or_of_a_queued_run_stays() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let scout = &fx.bots[0].id;
    task_and_routine(&fx, &gone);
    // All three read and delivered there: only what two of them belong to
    // holds them.
    message(&fx, "msg_task", scout, &gone);
    message(&fx, "msg_run", scout, &gone);
    message(&fx, "msg_done", scout, &gone);
    fx.store
        .conn
        .execute_batch(
            "UPDATE messages SET task_id = 'tsk_1' WHERE id = 'msg_task';
             INSERT INTO routine_runs (id, routine_id, scheduled_for, status, message_id, \
              created_at) VALUES ('run_1', 'rtn_1', 1, 'queued', 'msg_run', 1);",
        )
        .expect("held");

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    let in_main = format!(
        "SELECT COUNT(*) FROM deliveries WHERE conversation_id = '{}' \
         AND message_id IN ('msg_task', 'msg_run')",
        main_of(&fx)
    );
    assert_eq!(count(&fx.store, &in_main), 2);
    assert_eq!(count(&fx.store, "SELECT COUNT(*) FROM messages"), 2);
    let run = "SELECT COUNT(*) FROM routine_runs WHERE message_id = 'msg_run'";
    assert_eq!(count(&fx.store, run), 1);
    assert_eq!(dangling(&fx.store), 0);
}

#[test]
fn its_turns_leave_the_usage_as_with_the_history_limit() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let scout = &fx.bots[0].id;
    turn(&fx, &gone, 10, 5);
    turn(&fx, &main_of(&fx), 30, 50);
    let usage = || {
        let all = fx.store.bot_usage(0).expect("usage");
        let scout = all.iter().find(|b| &b.bot_id == scout).expect("scout");
        (scout.turns, scout.tokens.input)
    };
    assert_eq!(usage(), (2, 40));

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    // Only the turns of the conversations that stay still count (spec 40.3).
    assert_eq!(usage(), (1, 30));
}

#[test]
fn search_no_longer_finds_a_deleted_conversation() {
    let fx = Fixture::new();
    let gone = archived(&fx);
    let (there, here) = (ChatItemId::generate(), ChatItemId::generate());
    item(&fx, there.as_str(), &gone, "reply", "kayak trip");
    item(&fx, here.as_str(), &main_of(&fx), "reply", "kayak rental");
    let query = fts_query("kayak").expect("query");
    let found = |store: &Store| {
        let filter = SearchFilter {
            limit: 10,
            ..SearchFilter::default()
        };
        let found = store.search_chat(&query, filter).expect("search");
        found
            .into_iter()
            .map(|each| each.item.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(found(&fx.store).len(), 2);

    fx.store
        .delete_conversation(&gone)
        .expect("delete")
        .expect("archived");
    assert_eq!(found(&fx.store), [here]);
}
