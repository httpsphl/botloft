//! `trackers` and `tracker_updates` tables (spec 49.4): what an agent keeps
//! watch on for its owner, and each one's timeline. What a tracker checks
//! and how often are its routine's (`routines.rs`).

use botloft_core::ids::{BotId, RoutineId, RoutineRunId, TrackerId, TrackerUpdateId};
use botloft_core::protocol::{TrackerKind, TrackerUpdate};
use rusqlite::{OptionalExtension, Row, params};

use crate::{Result, Store, parse_column};

const COLUMNS: &str = "id, bot_id, routine_id, title, kind, category, status, attention, changed_at, \
     finished_at, created_at, updated_at, archived_at";

/// A tracker as it is kept: its state and its times of checking come from
/// its routine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrackerRecord {
    pub id: TrackerId,
    pub bot_id: BotId,
    pub routine_id: RoutineId,
    pub title: String,
    pub kind: TrackerKind,
    pub category: Option<String>,
    pub status: String,
    pub attention: bool,
    pub changed_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub archived_at: Option<i64>,
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<TrackerRecord> {
    Ok(TrackerRecord {
        id: parse_column(row, 0)?,
        bot_id: parse_column(row, 1)?,
        routine_id: parse_column(row, 2)?,
        title: row.get(3)?,
        kind: parse_column(row, 4)?,
        category: row.get(5)?,
        status: row.get(6)?,
        attention: row.get(7)?,
        changed_at: row.get(8)?,
        finished_at: row.get(9)?,
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
        archived_at: row.get(12)?,
    })
}

fn update_from_row(row: &Row<'_>) -> rusqlite::Result<TrackerUpdate> {
    let run: Option<String> = row.get(6)?;
    Ok(TrackerUpdate {
        id: parse_column(row, 0)?,
        tracker_id: parse_column(row, 1)?,
        at: row.get(2)?,
        text: row.get(3)?,
        note: row.get(4)?,
        level: parse_column(row, 5)?,
        // A run id that no longer reads is a run that is gone.
        run_id: run.and_then(|run| run.parse().ok()),
    })
}

impl Store {
    pub fn insert_tracker(&self, tracker: &TrackerRecord) -> Result<()> {
        self.conn.execute(
            &format!(
                "INSERT INTO trackers ({COLUMNS}) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)"
            ),
            params![
                tracker.id.as_str(),
                tracker.bot_id.as_str(),
                tracker.routine_id.as_str(),
                tracker.title,
                tracker.kind.as_str(),
                tracker.category,
                tracker.status,
                tracker.attention,
                tracker.changed_at,
                tracker.finished_at,
                tracker.created_at,
                tracker.updated_at,
                tracker.archived_at,
            ],
        )?;
        Ok(())
    }

    /// Saves what changes after it is made: its title (its routine's name),
    /// its status, whether the owner should look, and its times.
    pub fn update_tracker(&self, tracker: &TrackerRecord) -> Result<()> {
        self.conn.execute(
            "UPDATE trackers SET status = ?2, attention = ?3, changed_at = ?4, finished_at = ?5, \
             updated_at = ?6, archived_at = ?7, title = ?8 WHERE id = ?1",
            params![
                tracker.id.as_str(),
                tracker.status,
                tracker.attention,
                tracker.changed_at,
                tracker.finished_at,
                tracker.updated_at,
                tracker.archived_at,
                tracker.title,
            ],
        )?;
        Ok(())
    }

    pub fn tracker(&self, id: &TrackerId) -> Result<Option<TrackerRecord>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM trackers WHERE id = ?1"),
                [id.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// The tracker a routine checks, if it checks one.
    pub fn tracker_of_routine(&self, routine: &RoutineId) -> Result<Option<TrackerRecord>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM trackers WHERE routine_id = ?1"),
                [routine.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// The tracker a routine run is checking, if its routine checks one.
    pub fn tracker_of_run(&self, run: &RoutineRunId) -> Result<Option<TrackerRecord>> {
        Ok(self
            .conn
            .query_row(
                &format!(
                    "SELECT {COLUMNS} FROM trackers WHERE routine_id = \
                     (SELECT routine_id FROM routine_runs WHERE id = ?1)"
                ),
                [run.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// Trackers in creation order, optionally of one bot.
    pub fn trackers(
        &self,
        bot: Option<&BotId>,
        include_archived: bool,
    ) -> Result<Vec<TrackerRecord>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM trackers \
             WHERE (?1 IS NULL OR bot_id = ?1) AND (?2 OR archived_at IS NULL) \
             ORDER BY created_at, id"
        ))?;
        let rows = stmt.query_map(params![bot.map(BotId::as_str), include_archived], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// How many trackers a bot still follows: neither finished nor archived.
    pub fn open_trackers(&self, bot: &BotId) -> Result<u32> {
        Ok(self.conn.query_row(
            "SELECT COUNT(*) FROM trackers t JOIN routines r ON r.id = t.routine_id \
             WHERE t.bot_id = ?1 AND t.finished_at IS NULL AND t.archived_at IS NULL \
             AND r.archived_at IS NULL",
            [bot.as_str()],
            |row| row.get(0),
        )?)
    }

    pub fn insert_tracker_update(&self, update: &TrackerUpdate) -> Result<()> {
        self.conn.execute(
            "INSERT INTO tracker_updates (id, tracker_id, at, text, note, level, run_id) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                update.id.as_str(),
                update.tracker_id.as_str(),
                update.at,
                update.text,
                update.note,
                update.level.as_str(),
                update.run_id.as_ref().map(RoutineRunId::as_str),
            ],
        )?;
        Ok(())
    }

    /// When the latest check of a routine ended well.
    pub fn last_check_at(&self, routine: &RoutineId) -> Result<Option<i64>> {
        Ok(self.conn.query_row(
            "SELECT MAX(finished_at) FROM routine_runs WHERE routine_id = ?1 AND status = 'done'",
            [routine.as_str()],
            |row| row.get(0),
        )?)
    }

    /// A tracker's timeline, newest first, optionally only what came before
    /// the entry `before`. Entries of the same millisecond keep the order
    /// they were written in.
    pub fn tracker_updates(
        &self,
        tracker: &TrackerId,
        before: Option<&TrackerUpdateId>,
        limit: u32,
    ) -> Result<Vec<TrackerUpdate>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, tracker_id, at, text, note, level, run_id FROM tracker_updates \
             WHERE tracker_id = ?1 AND (?2 IS NULL OR (at, rowid) < \
             (SELECT at, rowid FROM tracker_updates WHERE id = ?2)) \
             ORDER BY at DESC, rowid DESC LIMIT ?3",
        )?;
        let before = before.map(TrackerUpdateId::as_str);
        let rows = stmt.query_map(params![tracker.as_str(), before, limit], update_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}

#[cfg(test)]
mod tests;
