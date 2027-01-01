//! What came back from Claude's cloud and the agent was not told of yet
//! (spec 54.7). Each waits for the next message to its conversation and goes
//! with it, like a forgotten note (8.14).

use botloft_core::ids::{BotId, ConversationId, MessageId};
use rusqlite::{Connection, params};

use crate::{Result, Store, cached_execute};

/// A result as the agent is told of it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudResult {
    /// The routine's name then.
    pub routine: String,
    pub text: String,
    /// Unix ms.
    pub ran_at: i64,
}

impl Store {
    pub fn insert_cloud_result(
        &self,
        bot: &BotId,
        conversation: &ConversationId,
        result: &CloudResult,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO cloud_results (bot_id, conversation_id, routine, text, ran_at) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                bot.as_str(),
                conversation.as_str(),
                result.routine,
                result.text,
                result.ran_at,
            ],
        )?;
        Ok(())
    }

    /// The results `message` takes to its agent, oldest first.
    pub fn cloud_results_sent_in(&self, message: &MessageId) -> Result<Vec<CloudResult>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT routine, text, ran_at FROM cloud_results WHERE sent_in = ?1 ORDER BY id",
        )?;
        let rows = stmt.query_map([message.as_str()], |row| {
            Ok(CloudResult {
                routine: row.get(0)?,
                text: row.get(1)?,
                ran_at: row.get(2)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Gives what waits for `conversation` to `message`, inside the caller's
    /// transaction.
    pub(crate) fn send_cloud_results_in(
        conn: &Connection,
        conversation: &ConversationId,
        message: &MessageId,
    ) -> Result<()> {
        cached_execute(
            conn,
            "UPDATE cloud_results SET sent_in = ?2 \
             WHERE conversation_id = ?1 AND sent_in IS NULL",
            params![conversation.as_str(), message.as_str()],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::{Fixture, message_to};

    #[test]
    fn a_result_goes_once_with_the_next_message_of_its_conversation() {
        let fx = Fixture::new();
        let bot = &fx.bots[0].id;
        let (first, delivery) = message_to(&fx.crew.id, bot, "hello");
        let result = CloudResult {
            routine: "News".into(),
            text: "All quiet.".into(),
            ran_at: 5,
        };
        let here = &delivery.conversation_id;
        let elsewhere = ConversationId::generate();
        for conversation in [here, &elsewhere] {
            let saved = fx.store.insert_cloud_result(bot, conversation, &result);
            saved.expect("result");
        }
        fx.store
            .insert_message(&first, &delivery, None)
            .expect("first");
        let told = |message: &MessageId| fx.store.cloud_results_sent_in(message).expect("sent");
        assert_eq!(told(&first.id), vec![result]);
        let (next, delivery) = message_to(&fx.crew.id, bot, "again");
        fx.store
            .insert_message(&next, &delivery, None)
            .expect("next");
        assert!(told(&next.id).is_empty());
    }
}
