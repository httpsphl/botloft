//! What the Actions part of an agent's Overview reads (spec 33.11): its
//! finished tool calls, the request each one had, if any, and the message
//! its conversation was working on when it ran. Nothing new is kept: it all
//! comes from the chat, the requests and the deliveries.

use botloft_core::ids::{BotId, ChatItemId, ConversationId, MessageId};
use botloft_core::protocol::{ApprovalStatus, ChatItem};
use rusqlite::{OptionalExtension, params};

use crate::chat::{COLUMNS, from_row};
use crate::{Result, Store, parse_column};

impl Store {
    /// The bot's newest tool calls that ran to the end, with or without an
    /// error, whose tool is one of `names` or an MCP tool, newest first.
    pub fn finished_tool_calls(
        &self,
        bot: &BotId,
        names: &[&str],
        limit: u32,
    ) -> Result<Vec<ChatItem>> {
        // The names are ours, never the bot's: they can go in the query.
        let listed = names
            .iter()
            .map(|name| format!("'{}'", name.replace('\'', "''")))
            .collect::<Vec<_>>()
            .join(", ");
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM chat_items \
             WHERE bot_id = ?1 AND kind = 'tool' \
               AND json_extract(data, '$.status') != 'running' \
               AND (json_extract(data, '$.name') IN ({listed}) \
                    OR json_extract(data, '$.name') LIKE 'mcp\\_\\_%' ESCAPE '\\') \
             ORDER BY rowid DESC LIMIT ?2"
        ))?;
        let rows = stmt.query_map(params![bot.as_str(), limit], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The newest request the bot made for one tool call, with its chat
    /// item; `None` when the call ran without asking.
    pub fn request_of_call(
        &self,
        bot: &BotId,
        tool_use_id: &str,
    ) -> Result<Option<(ApprovalStatus, ChatItemId)>> {
        Ok(self
            .conn
            .query_row(
                "SELECT status, chat_item_id FROM approvals \
                 WHERE bot_id = ?1 AND tool_use_id = ?2 \
                 ORDER BY rowid DESC LIMIT 1",
                params![bot.as_str(), tool_use_id],
                |row| Ok((parse_column(row, 0)?, parse_column(row, 1)?)),
            )
            .optional()?)
    }

    /// The message one conversation of the bot had taken up last at `at`:
    /// what a tool call of that moment was working on (spec 33.11).
    pub fn read_message_at(
        &self,
        bot: &BotId,
        conversation: &ConversationId,
        at: i64,
    ) -> Result<Option<MessageId>> {
        Ok(self
            .conn
            .query_row(
                "SELECT message_id FROM deliveries \
                 WHERE bot_id = ?1 AND conversation_id = ?2 \
                   AND read_at IS NOT NULL AND read_at <= ?3 \
                 ORDER BY read_at DESC, rowid DESC LIMIT 1",
                params![bot.as_str(), conversation.as_str(), at],
                |row| parse_column(row, 0),
            )
            .optional()?)
    }
}

#[cfg(test)]
mod tests;
