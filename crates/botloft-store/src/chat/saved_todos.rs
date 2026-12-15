//! The copy of an agent's list of steps kept in the item that closes a turn
//! (spec 45.3), read back when the daemon starts.

use std::collections::HashMap;

use botloft_core::ids::ConversationId;
use botloft_core::protocol::{ChatBody, TodoItem};

use crate::{Result, Store, parse_column};

impl Store {
    /// For each conversation, the list its last copy holds, when that copy
    /// was made in the session the conversation still resumes. A copy that
    /// is empty, from another session, or from before copies said their
    /// session gives nothing. Archived conversations count too.
    pub fn saved_todos(&self) -> Result<Vec<(ConversationId, Vec<TodoItem>)>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT ci.conversation_id, ci.data, c.session_id FROM chat_items ci \
             JOIN conversations c ON c.id = ci.conversation_id \
             WHERE ci.kind = 'turn' AND json_extract(ci.data, '$.todos') IS NOT NULL \
             ORDER BY ci.rowid",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                parse_column::<ConversationId>(row, 0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
            ))
        })?;
        // Only the last copy of each conversation is decoded: the one
        // written last, whatever the clock said when each was written.
        let mut last = HashMap::new();
        for row in rows {
            let (conversation, data, session) = row?;
            last.insert(conversation, (data, session));
        }
        Ok(last
            .into_iter()
            .filter_map(|(conversation, (data, session))| {
                let ChatBody::Turn(turn) = serde_json::from_str(&data).ok()? else {
                    return None;
                };
                let todos = turn.todos.filter(|todos| !todos.is_empty())?;
                (turn.session.is_some() && turn.session == session).then_some((conversation, todos))
            })
            .collect())
    }
}

#[cfg(test)]
#[path = "saved_todos_tests.rs"]
mod tests;
