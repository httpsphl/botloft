//! Notes the owner took out of a bot's memory (spec 8.14). Each waits for
//! the next message to the bot and goes with it, so the bot stops following
//! a note its conversation still holds.

use botloft_core::ids::{BotId, MessageId};
use rusqlite::{Connection, params};

use crate::{Result, Store, cached_execute};

/// A note that waits to be told, or was.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MemoryForget {
    pub id: i64,
    /// The line as it was in the file.
    pub line: String,
    /// What the note said, as the bot is told.
    pub text: String,
}

impl Store {
    /// The owner made `bot` forget the note on `line`.
    pub fn insert_memory_forget(&self, bot: &BotId, line: &str, text: &str, at: i64) -> Result<()> {
        self.conn.execute(
            "INSERT INTO memory_forgets (bot_id, line, text, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![bot.as_str(), line, text, at],
        )?;
        Ok(())
    }

    /// The forgotten notes of `bot` that no message took yet, oldest first.
    pub fn waiting_memory_forgets(&self, bot: &BotId) -> Result<Vec<MemoryForget>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, line, text FROM memory_forgets \
             WHERE bot_id = ?1 AND sent_in IS NULL ORDER BY id",
        )?;
        let rows = stmt.query_map([bot.as_str()], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// A waiting note the bot no longer needs to be told of: the owner put
    /// it back.
    pub fn drop_memory_forget(&self, id: i64) -> Result<()> {
        self.conn.execute(
            "DELETE FROM memory_forgets WHERE id = ?1 AND sent_in IS NULL",
            [id],
        )?;
        Ok(())
    }

    /// What `message` tells its bot to forget, oldest first.
    pub fn memory_forgets_sent_in(&self, message: &MessageId) -> Result<Vec<MemoryForget>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, line, text FROM memory_forgets WHERE sent_in = ?1 ORDER BY id",
        )?;
        let rows = stmt.query_map([message.as_str()], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Gives the waiting notes of `bot` to `message`, inside the caller's
    /// transaction.
    pub(crate) fn send_memory_forgets_in(
        conn: &Connection,
        bot: &BotId,
        message: &MessageId,
    ) -> Result<()> {
        cached_execute(
            conn,
            "UPDATE memory_forgets SET sent_in = ?2 WHERE bot_id = ?1 AND sent_in IS NULL",
            params![bot.as_str(), message.as_str()],
        )?;
        Ok(())
    }
}

fn from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MemoryForget> {
    Ok(MemoryForget {
        id: row.get(0)?,
        line: row.get(1)?,
        text: row.get(2)?,
    })
}

#[cfg(test)]
mod tests;
