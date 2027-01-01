//! `routine_runs` table (spec 20.7). A run that sends a message is saved
//! with that message, its delivery and the chat item, in one transaction.

use botloft_core::ids::BotId;
use botloft_core::ids::{MessageId, RoutineId, RoutineRunId};
use botloft_core::protocol::{
    ChatItem, Delivery, Message, RoutineRun, RunPlace, RunSignal, RunStatus,
};
use rusqlite::{OptionalExtension, Row, params};

use crate::messages::optional_column;
use crate::{Result, Store, parse_column};

pub(crate) const RUN_COLUMNS: &str = "id, routine_id, scheduled_for, status, reason, skipped_count, message_id, created_at, finished_at, signal_name, signal_from, signal_note, nothing_new, waited, asked_by, cloud";

pub(crate) fn run_from_row(row: &Row<'_>) -> rusqlite::Result<RoutineRun> {
    Ok(RoutineRun {
        id: parse_column(row, 0)?,
        routine_id: parse_column(row, 1)?,
        scheduled_for: row.get(2)?,
        status: parse_column(row, 3)?,
        reason: optional_column(row, 4)?,
        skipped_count: u32::try_from(row.get::<_, i64>(5)?).unwrap_or(0),
        message_id: optional_column(row, 6)?,
        created_at: row.get(7)?,
        finished_at: row.get(8)?,
        signal: match row.get::<_, Option<String>>(9)? {
            Some(name) => Some(RunSignal {
                name,
                from_bot_id: optional_column(row, 10)?,
                note: row.get(11)?,
            }),
            None => None,
        },
        nothing_new: row.get(12)?,
        waited: optional_column(row, 13)?,
        asked_by: optional_column(row, 14)?,
        cloud: row.get(15)?,
    })
}

impl Store {
    /// Records a run that sends nothing: a skip.
    pub fn insert_run(&self, run: &RoutineRun) -> Result<()> {
        Self::insert_run_in(&self.conn, run)
    }

    /// Records a run with the message it sends, the message's delivery and
    /// the recipient's chat item, atomically. Returns the item.
    pub fn fire_run(
        &self,
        run: &RoutineRun,
        message: &Message,
        delivery: &Delivery,
    ) -> Result<ChatItem> {
        let tx = self.conn.unchecked_transaction()?;
        let item = Self::insert_message_in(&tx, message, delivery)?;
        Self::insert_run_in(&tx, run)?;
        tx.commit()?;
        Ok(item)
    }

    fn insert_run_in(conn: &rusqlite::Connection, run: &RoutineRun) -> Result<()> {
        conn.execute(
            &format!(
                "INSERT INTO routine_runs ({RUN_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)"
            ),
            params![
                run.id.as_str(),
                run.routine_id.as_str(),
                run.scheduled_for,
                run.status.as_str(),
                run.reason.map(|reason| reason.as_str()),
                i64::from(run.skipped_count),
                run.message_id.as_ref().map(MessageId::as_str),
                run.created_at,
                run.finished_at,
                run.signal.as_ref().map(|signal| signal.name.as_str()),
                run.signal
                    .as_ref()
                    .and_then(|signal| signal.from_bot_id.as_ref())
                    .map(BotId::as_str),
                run.signal.as_ref().and_then(|signal| signal.note.as_deref()),
                run.nothing_new,
                run.waited.map(|end| end.as_str()),
                run.asked_by.map(|asker| asker.as_str()),
                run.cloud,
            ],
        )?;
        Ok(())
    }

    /// The name of the bot's routine that failed last and when, Unix ms.
    pub fn last_failed_run(&self, bot: &BotId) -> Result<Option<(String, i64)>> {
        let mut statement = self.conn.prepare_cached(
            "SELECT r.name, coalesce(rr.finished_at, rr.created_at) AS at \
             FROM routine_runs rr JOIN routines r ON r.id = rr.routine_id \
             WHERE r.bot_id = ?1 AND rr.status = 'failed' ORDER BY at DESC LIMIT 1",
        )?;
        let mut rows = statement.query([bot.as_str()])?;
        Ok(match rows.next()? {
            Some(row) => Some((row.get(0)?, row.get(1)?)),
            None => None,
        })
    }

    /// How many runs of the routine are still open.
    pub fn open_runs(&self, routine: &RoutineId) -> Result<u32> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM routine_runs WHERE routine_id = ?1 AND status = 'queued'",
            [routine.as_str()],
            |row| row.get(0),
        )?;
        Ok(u32::try_from(count).unwrap_or(0))
    }

    /// How many runs of the routine failed in a row since the last one that
    /// went well (spec 20.3). Skipped and open runs neither count nor break
    /// the row. Runs go by `rowid`, the order they were saved in: two ids made
    /// in the same millisecond do not always sort in that order.
    pub fn fail_streak(&self, routine: &RoutineId) -> Result<u32> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM routine_runs WHERE routine_id = ?1 AND status = 'failed' \
             AND rowid > coalesce((SELECT max(rowid) FROM routine_runs \
               WHERE routine_id = ?1 AND status = 'done'), 0)",
            [routine.as_str()],
            |row| row.get(0),
        )?;
        Ok(u32::try_from(count).unwrap_or(0))
    }

    pub fn routine_run(&self, id: &RoutineRunId) -> Result<Option<RoutineRun>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {RUN_COLUMNS} FROM routine_runs WHERE id = ?1"),
                [id.as_str()],
                run_from_row,
            )
            .optional()?)
    }

    /// Where the run's message is in its bot's chat. `None` if it sent none
    /// (a skip) or its part of the chat is gone.
    pub fn run_place(&self, id: &RoutineRunId) -> Result<Option<RunPlace>> {
        Ok(self
            .conn
            .query_row(
                "SELECT c.bot_id, c.conversation_id, c.id FROM routine_runs r \
                 JOIN messages m ON m.id = r.message_id \
                 JOIN chat_items c ON c.bot_id = m.to_bot_id AND c.kind = 'inbound' \
                   AND c.created_at = m.created_at \
                   AND json_extract(c.data, '$.message.id') = m.id \
                 WHERE r.id = ?1",
                [id.as_str()],
                |row| {
                    Ok(RunPlace {
                        bot_id: parse_column(row, 0)?,
                        conversation_id: parse_column(row, 1)?,
                        item_id: parse_column(row, 2)?,
                    })
                },
            )
            .optional()?)
    }

    /// The run that sent `message`, if a routine sent it.
    pub fn run_of_message(&self, message: &MessageId) -> Result<Option<RoutineRun>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {RUN_COLUMNS} FROM routine_runs WHERE message_id = ?1"),
                [message.as_str()],
                run_from_row,
            )
            .optional()?)
    }

    /// The bot said its open run `id` had nothing new to report (spec 20.5).
    /// `false` if the run was no longer open.
    pub fn mark_nothing_new(&self, id: &RoutineRunId) -> Result<bool> {
        let changed = self.conn.execute(
            "UPDATE routine_runs SET nothing_new = 1 WHERE id = ?1 AND status = 'queued'",
            [id.as_str()],
        )?;
        Ok(changed > 0)
    }

    /// Ends an open run. `None` if it was no longer open.
    pub fn finish_run(
        &self,
        id: &RoutineRunId,
        status: RunStatus,
        now: i64,
    ) -> Result<Option<RoutineRun>> {
        Ok(self
            .conn
            .query_row(
                &format!(
                    "UPDATE routine_runs SET status = ?2, finished_at = ?3 \
                     WHERE id = ?1 AND status = 'queued' RETURNING {RUN_COLUMNS}"
                ),
                params![id.as_str(), status.as_str(), now],
                run_from_row,
            )
            .optional()?)
    }

    /// Open runs whose message will never arrive: its delivery is dead.
    pub fn runs_with_dead_delivery(&self) -> Result<Vec<RoutineRun>> {
        let columns = RUN_COLUMNS
            .split(", ")
            .map(|column| format!("r.{column}"))
            .collect::<Vec<_>>()
            .join(", ");
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {columns} FROM routine_runs r \
             WHERE r.status = 'queued' AND EXISTS (SELECT 1 FROM deliveries d \
               WHERE d.message_id = r.message_id AND d.state = 'dead')"
        ))?;
        let rows = stmt.query_map([], run_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Open runs whose message was already read: their turn began, and
    /// only the process that had it could end it.
    pub fn stale_runs(&self) -> Result<Vec<RoutineRun>> {
        let columns = RUN_COLUMNS
            .split(", ")
            .map(|column| format!("r.{column}"))
            .collect::<Vec<_>>()
            .join(", ");
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {columns} FROM routine_runs r \
             WHERE r.status = 'queued' AND EXISTS (SELECT 1 FROM deliveries d \
               WHERE d.message_id = r.message_id AND d.read_at IS NOT NULL)"
        ))?;
        let rows = stmt.query_map([], run_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Runs of a routine, newest first; `before` pages back.
    pub fn runs(
        &self,
        routine: &RoutineId,
        before: Option<&RoutineRunId>,
        limit: u32,
    ) -> Result<Vec<RoutineRun>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {RUN_COLUMNS} FROM routine_runs \
             WHERE routine_id = ?1 \
               AND (?2 IS NULL OR rowid < (SELECT rowid FROM routine_runs WHERE id = ?2)) \
             ORDER BY rowid DESC LIMIT ?3"
        ))?;
        let rows = stmt.query_map(
            params![routine.as_str(), before.map(RoutineRunId::as_str), limit],
            run_from_row,
        )?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
