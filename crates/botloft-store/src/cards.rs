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
    /// from the newest and stops at `limit`, so with few documents it reads
    /// them all: call it on a connection of its own (`open_read_only`),
    /// never while the daemon waits for the store.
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

#[cfg(test)]
mod tests {
    use botloft_core::ids::{BotId, ChatItemId, ConversationId};
    use botloft_core::protocol::{CardDocument, CardItem, ChatBody, ChatItem, DocumentKind};

    use crate::Store;
    use crate::tests::Fixture;

    fn card(title: &str, document: bool) -> ChatBody {
        ChatBody::Card(CardItem {
            version: 1,
            title: title.into(),
            blocks: Vec::new(),
            answer: None,
            document: document.then(|| CardDocument {
                kind: DocumentKind::Report,
                summary: "What was done.".into(),
            }),
        })
    }

    #[test]
    fn documents_of_every_bot_are_read_on_a_connection_only_for_reading() {
        let fx = Fixture::new();
        let show = |bot: &BotId, title: &str, document: bool| {
            fx.store
                .insert_chat_item(&ChatItem {
                    id: ChatItemId::generate(),
                    bot_id: bot.clone(),
                    conversation_id: ConversationId::main_of(bot),
                    body: card(title, document),
                    created_at: 1,
                    updated_at: 1,
                })
                .expect("insert");
        };
        show(&fx.bots[0].id, "First", true);
        show(&fx.bots[0].id, "A question", false);
        show(&fx.bots[1].id, "Second", true);

        let dir = tempfile::tempdir().expect("dir");
        let db = dir.path().join("botloft.db");
        fx.store.snapshot_to(&db).expect("on disk");
        let reader = Store::open_read_only(&db).expect("reader");
        let titles = |limit: u32| -> Vec<String> {
            let items = reader.all_documents(limit).expect("documents");
            let title = |item: ChatItem| match item.body {
                ChatBody::Card(card) => card.title,
                other => panic!("not a card: {other:?}"),
            };
            items.into_iter().map(title).collect()
        };
        assert_eq!(titles(10), ["Second", "First"]);
        assert_eq!(titles(1), ["Second"]);
    }
}
