//! The talk a conversation takes to another engine (spec 30.5): until when
//! it goes, and the message that took it.

use botloft_core::ids::{ConversationId, MessageId};
use rusqlite::{OptionalExtension, params};

use crate::{Result, Store, cached_execute, cached_row};

impl Store {
    /// The next message of conversation `id` takes along what was said
    /// until `until`.
    pub fn set_recap(&self, id: &ConversationId, until: i64) -> Result<()> {
        cached_execute(
            &self.conn,
            "UPDATE conversations SET recap_until = ?2, recap_in = NULL WHERE id = ?1",
            params![id.as_str(), until],
        )?;
        Ok(())
    }

    /// Until when `message` tells what was said before in conversation `id`;
    /// `None` when there is nothing to tell or another message told it.
    pub fn recap_for(&self, id: &ConversationId, message: &MessageId) -> Result<Option<i64>> {
        Ok(cached_row(
            &self.conn,
            "SELECT recap_until FROM conversations \
             WHERE id = ?1 AND (recap_in IS NULL OR recap_in = ?2)",
            params![id.as_str(), message.as_str()],
            |row| row.get(0),
        )
        .optional()?
        .flatten())
    }

    /// Whether conversation `id` still waits for a message to tell it.
    pub fn recap_waits(&self, id: &ConversationId) -> Result<bool> {
        Ok(cached_row(
            &self.conn,
            "SELECT recap_until IS NOT NULL AND recap_in IS NULL FROM conversations WHERE id = ?1",
            [id.as_str()],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(false))
    }

    /// `message` went to the agent with what was said before.
    pub fn recap_told(&self, id: &ConversationId, message: &MessageId) -> Result<()> {
        cached_execute(
            &self.conn,
            "UPDATE conversations SET recap_in = ?2 \
             WHERE id = ?1 AND recap_until IS NOT NULL AND recap_in IS NULL",
            params![id.as_str(), message.as_str()],
        )?;
        Ok(())
    }
}
