//! An agent moving between crews and the assistants (spec 46.8): it takes a
//! new place, what it was given and its links go with it (spec 10.4), and
//! the hidden crew it leaves, an assistant's, goes, with what it held passed
//! on.

use botloft_core::ids::{BotId, CrewId};
use rusqlite::params;

use crate::{Result, Store};

/// The tables whose rows belong to a bot's crew, with the column that names
/// the bot.
const OWN_ROWS: [(&str, &str); 3] = [
    ("messages", "to_bot_id"),
    ("tasks", "assignee_bot_id"),
    ("questions", "bot_id"),
];

impl Store {
    /// Puts the bot in crew `to` under `slug`, in one transaction. What it
    /// was given goes with it: the messages it received, the tasks it does
    /// and its questions, so the crew it leaves holds nothing of it and can
    /// be deleted. A link to or from the bot stays with it, wherever it is;
    /// one that would now tie it to its own crew goes. With `emptied`, the
    /// hidden crew the bot leaves (it held only the bot): whatever else it
    /// held goes to `to`, a link with it becomes one with the bot, its logo
    /// goes, and so does the crew.
    pub fn move_bot(
        &self,
        bot: &BotId,
        to: &CrewId,
        slug: &str,
        emptied: Option<&CrewId>,
    ) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "UPDATE bots SET crew_id = ?2, slug = ?3 WHERE id = ?1",
            params![bot.as_str(), to.as_str(), slug],
        )?;
        // A message is its recipient's crew's, a task its assignee's (spec
        // 10.4), a question its bot's.
        for (table, column) in OWN_ROWS {
            tx.execute(
                &format!("UPDATE {table} SET crew_id = ?2 WHERE {column} = ?1"),
                params![bot.as_str(), to.as_str()],
            )?;
        }
        if let Some(old) = emptied {
            for table in ["messages", "tasks", "questions"] {
                tx.execute(
                    &format!("UPDATE {table} SET crew_id = ?2 WHERE crew_id = ?1"),
                    params![old.as_str(), to.as_str()],
                )?;
            }
            // The hidden crew stood for the assistant: its links are the
            // bot's. One the bot already has the same way is left out.
            tx.execute(
                "UPDATE OR IGNORE crew_access SET crew_id = NULL, target_bot_id = ?2 \
                 WHERE crew_id = ?1",
                params![old.as_str(), bot.as_str()],
            )?;
            tx.execute(
                "UPDATE OR IGNORE crew_access SET from_crew_id = NULL, bot_id = ?2 \
                 WHERE from_crew_id = ?1",
                params![old.as_str(), bot.as_str()],
            )?;
            tx.execute(
                "DELETE FROM crew_access WHERE crew_id = ?1 OR from_crew_id = ?1 \
                 OR (bot_id = ?2 AND target_bot_id = ?2)",
                params![old.as_str(), bot.as_str()],
            )?;
            tx.execute("DELETE FROM crew_logos WHERE crew_id = ?1", [old.as_str()])?;
            tx.execute("DELETE FROM cloud_repos WHERE crew_id = ?1", [old.as_str()])?;
            tx.execute("DELETE FROM crews WHERE id = ?1", [old.as_str()])?;
        }
        // Its own crew's agents talk to it already.
        tx.execute(
            "DELETE FROM crew_access WHERE (bot_id = ?1 AND crew_id = ?2) \
             OR (from_crew_id = ?2 AND target_bot_id = ?1)",
            params![bot.as_str(), to.as_str()],
        )?;
        tx.commit()?;
        Ok(())
    }
}
