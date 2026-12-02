//! An agent moving between crews and the assistants (spec 46.8): it takes a
//! new place, and the hidden crew it leaves, an assistant's, goes, with what
//! it held passed to the crew the agent joins.

use botloft_core::ids::{BotId, CrewId};
use rusqlite::params;

use crate::{Result, Store};

impl Store {
    /// Puts the bot in crew `to` under `slug`, in one transaction. With
    /// `emptied`, the hidden crew the bot leaves (it held only the bot):
    /// its messages, tasks and questions go to `to`, other bots' access to
    /// it and its logo go, and so does the crew.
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
        if let Some(old) = emptied {
            for table in ["messages", "tasks", "questions"] {
                tx.execute(
                    &format!("UPDATE {table} SET crew_id = ?2 WHERE crew_id = ?1"),
                    params![old.as_str(), to.as_str()],
                )?;
            }
            tx.execute("DELETE FROM crew_access WHERE crew_id = ?1", [old.as_str()])?;
            tx.execute("DELETE FROM crew_logos WHERE crew_id = ?1", [old.as_str()])?;
            tx.execute("DELETE FROM crews WHERE id = ?1", [old.as_str()])?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Other bots' standing access to this bot alone, which no longer
    /// means anything once it leaves the crew they reached it in.
    pub fn forget_access_to(&self, bot: &BotId) -> Result<()> {
        self.conn.execute(
            "DELETE FROM crew_access WHERE target_bot_id = ?1",
            [bot.as_str()],
        )?;
        Ok(())
    }
}
