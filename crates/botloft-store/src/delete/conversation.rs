//! Deleting an archived conversation for good (spec 40.3): its chat and the
//! messages that were only its own, with the rows of their files, in one
//! transaction. The files stay in the agent's folder, as with the history
//! limit (spec 12.1). What belongs to the agent (tasks, routines, costs, the
//! messages it sent) stays, and what pointed at the conversation now points
//! at the main one.

use botloft_core::ids::{BotId, ConversationId};
use rusqlite::{OptionalExtension, params};

use crate::history::{ITEMS, MESSAGES, take};
use crate::{Result, Store, parse_column};

/// Every chat item of the conversation: no deadline and no guard for what
/// waits, since an archived one runs nothing and its requests expired.
const ITS_ITEMS: &str =
    "INSERT INTO temp.pruned (id) SELECT id FROM chat_items WHERE conversation_id = ?1";

/// A post of the news keeps its text without the document it showed.
const UNLINK_POSTS: &str =
    "UPDATE posts SET card_id = NULL WHERE card_id IN (SELECT id FROM temp.pruned)";

/// The messages delivered only in it, `?1`, to its agent, `?2`, that
/// nothing still holds: what the history limit guards (spec 12.1) guards
/// here too. One not yet delivered or read stays, and goes to the main one
/// below, as does one the archiving already moved there.
const ITS_MESSAGES: &str = "INSERT OR IGNORE INTO temp.pruned (id) \
     SELECT d.message_id FROM deliveries d \
     WHERE d.bot_id = ?2 AND d.conversation_id = ?1 \
       AND NOT EXISTS (SELECT 1 FROM deliveries o \
             WHERE o.message_id = d.message_id AND o.conversation_id IS NOT ?1) \
       AND NOT EXISTS (SELECT 1 FROM deliveries w WHERE w.message_id = d.message_id \
             AND NOT (w.state = 'dead' OR (w.state = 'sent' AND w.read_at IS NOT NULL))) \
       AND NOT EXISTS (SELECT 1 FROM messages m JOIN tasks t ON t.id = m.task_id \
             WHERE m.id = d.message_id AND t.status = 'open') \
       AND NOT EXISTS (SELECT 1 FROM routine_runs r \
             WHERE r.message_id = d.message_id AND r.status = 'queued') \
       AND NOT EXISTS (SELECT 1 FROM reactions x WHERE x.sent_in = d.message_id)";

/// What was left delivered in it, `?1`, goes to the main one, `?2`.
const DELIVERIES_TO_MAIN: &str =
    "UPDATE deliveries SET conversation_id = ?2 WHERE conversation_id = ?1";

/// Tasks and routines it made answer in the main one: NULL (spec 40.2).
const REPLIES_TO_MAIN: &[&str] = &[
    "UPDATE tasks SET requester_conversation_id = NULL WHERE requester_conversation_id = ?1",
    "UPDATE routines SET conversation_id = NULL WHERE conversation_id = ?1",
];

impl Store {
    /// Deletes an archived conversation that is not the main one, with its
    /// chat items (and what points at them) and the messages delivered only
    /// in it, and gives back its agent. `None`, with nothing changed, when
    /// there is no such conversation, it is the main one or it is not
    /// archived.
    pub fn delete_conversation(&self, id: &ConversationId) -> Result<Option<BotId>> {
        let tx = self.conn.unchecked_transaction()?;
        let bot: Option<BotId> = tx
            .query_row(
                "SELECT bot_id FROM conversations \
                 WHERE id = ?1 AND main = 0 AND archived_at IS NOT NULL",
                [id.as_str()],
                |row| parse_column(row, 0),
            )
            .optional()?;
        let Some(bot) = bot else {
            return Ok(None);
        };
        let main = ConversationId::main_of(&bot);
        tx.execute_batch("CREATE TEMP TABLE IF NOT EXISTS pruned (id TEXT PRIMARY KEY)")?;

        let items: Vec<&str> = ITEMS.iter().copied().chain([UNLINK_POSTS]).collect();
        take(&tx, ITS_ITEMS, &items, "chat_items", [id.as_str()])?;
        let both = params![id.as_str(), bot.as_str()];
        take(&tx, ITS_MESSAGES, MESSAGES, "messages", both)?;
        tx.execute(DELIVERIES_TO_MAIN, params![id.as_str(), main.as_str()])?;
        for statement in REPLIES_TO_MAIN {
            tx.execute(statement, [id.as_str()])?;
        }
        let deleted = tx.execute(
            "DELETE FROM conversations WHERE id = ?1 AND main = 0 AND archived_at IS NOT NULL",
            [id.as_str()],
        )?;
        if deleted == 0 {
            return Ok(None);
        }
        tx.execute_batch("DELETE FROM temp.pruned")?;
        tx.commit()?;
        Ok(Some(bot))
    }
}

#[cfg(test)]
mod fixture;
#[cfg(test)]
mod tests;
