//! A card a bot shows lives in its chat item (spec 8.11). The owner's
//! answer rewrites the item and saves the message that carries it, in one
//! transaction. A document is a card with `document` (spec 48).

use botloft_core::ids::{BotId, ChatItemId};
use botloft_core::protocol::{ChatBody, ChatItem, Delivery, Message};
use rusqlite::params;

use crate::chat::{COLUMNS, from_row};
use crate::{Result, Store};

impl Store {
    /// Saves the card `id` as `body`, now with the owner's answer, and
    /// `message` (the answer, to the bot) with its delivery. `None`, with
    /// nothing saved, if there is no such item. Returns the card and the
    /// message's own item.
    pub fn answer_card(
        &self,
        id: &ChatItemId,
        body: &ChatBody,
        message: &Message,
        delivery: &Delivery,
    ) -> Result<Option<(ChatItem, ChatItem)>> {
        let tx = self.conn.unchecked_transaction()?;
        let Some(card) = Self::update_chat_item_in(&tx, id, body, message.created_at)? else {
            return Ok(None);
        };
        let answer = Self::insert_message_in(&tx, message, delivery)?;
        tx.commit()?;
        Ok(Some((card, answer)))
    }

    /// The bot's documents, newest first, at most `limit` (spec 48.5).
    pub fn documents(&self, bot: &BotId, limit: u32) -> Result<Vec<ChatItem>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM chat_items \
             WHERE bot_id = ?1 AND kind = 'card' \
               AND json_extract(data, '$.document') IS NOT NULL \
             ORDER BY rowid DESC LIMIT ?2"
        ))?;
        let rows = stmt.query_map(params![bot.as_str(), limit], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The documents of every bot that is not archived, nor in an archived
    /// crew, newest first, at most `limit` (spec 51). It walks the items
    /// from the newest and stops at `limit`: an index by bot would read all
    /// of them.
    pub fn all_documents(&self, limit: u32) -> Result<Vec<ChatItem>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM chat_items NOT INDEXED \
             WHERE kind = 'card' \
               AND json_extract(data, '$.document') IS NOT NULL \
               AND bot_id IN (SELECT bots.id FROM bots JOIN crews ON crews.id = bots.crew_id \
                              WHERE bots.archived_at IS NULL AND crews.archived_at IS NULL) \
             ORDER BY rowid DESC LIMIT ?1"
        ))?;
        let rows = stmt.query_map([limit], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
