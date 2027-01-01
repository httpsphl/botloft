//! `cloud_routines` (spec 54.6): the scheduled task at claude.ai that stands
//! for a routine, and the runs that happen there (54.7).

use botloft_core::ids::{RoutineId, RoutineRunId};
use botloft_core::protocol::{
    CloudProblem, CloudTaskState, Routine, RoutineCloud, RoutineRun, RunStatus,
};
use rusqlite::{OptionalExtension, Row, params};

use crate::messages::optional_column;
use crate::routine_runs::{RUN_COLUMNS, run_from_row};
use crate::{Result, Store, parse_column};

const COLUMNS: &str = "routine_id, task_id, repo, cron, away, live, problem, tried_at, created_at";

/// A routine's task on the owner's Claude account.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CloudRoutine {
    pub routine_id: RoutineId,
    pub task_id: String,
    /// The repository's `owner/name`.
    pub repo: String,
    /// `None` for a task that runs once.
    pub cron: Option<String>,
    /// The routine is back on the computer.
    pub away: bool,
    /// The task is on, as the server last said.
    pub live: bool,
    pub problem: Option<CloudProblem>,
    /// When a change there was last tried, Unix ms.
    pub tried_at: i64,
    pub created_at: i64,
}

fn from_row(row: &Row<'_>) -> rusqlite::Result<CloudRoutine> {
    Ok(CloudRoutine {
        routine_id: parse_column(row, 0)?,
        task_id: row.get(1)?,
        repo: row.get(2)?,
        cron: row.get(3)?,
        away: row.get(4)?,
        live: row.get(5)?,
        problem: optional_column(row, 6)?,
        tried_at: row.get(7)?,
        created_at: row.get(8)?,
    })
}

/// The task's page at claude.ai.
pub fn cloud_task_url(task_id: &str) -> String {
    format!("https://claude.ai/code/routines/{task_id}")
}

impl Store {
    pub fn cloud_routine(&self, id: &RoutineId) -> Result<Option<CloudRoutine>> {
        Ok(self
            .conn
            .query_row(
                &format!("SELECT {COLUMNS} FROM cloud_routines WHERE routine_id = ?1"),
                [id.as_str()],
                from_row,
            )
            .optional()?)
    }

    /// Every routine with a task, those back on the computer included.
    pub fn cloud_routines(&self) -> Result<Vec<CloudRoutine>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM cloud_routines ORDER BY created_at, routine_id"
        ))?;
        let rows = stmt.query_map([], from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn set_cloud_routine(&self, task: &CloudRoutine) -> Result<()> {
        self.conn.execute(
            &format!(
                "INSERT OR REPLACE INTO cloud_routines ({COLUMNS}) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)"
            ),
            params![
                task.routine_id.as_str(),
                task.task_id,
                task.repo,
                task.cron,
                task.away,
                task.live,
                task.problem.map(|problem| problem.as_str()),
                task.tried_at,
                task.created_at,
            ],
        )?;
        Ok(())
    }

    /// Forgets the task of a routine that is gone.
    pub fn forget_cloud_routine(&self, id: &RoutineId) -> Result<()> {
        self.conn.execute(
            "DELETE FROM cloud_routines WHERE routine_id = ?1",
            [id.as_str()],
        )?;
        Ok(())
    }

    /// Runs that wait for the cloud's result, the oldest first.
    pub fn open_cloud_runs(&self) -> Result<Vec<RoutineRun>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {RUN_COLUMNS} FROM routine_runs \
             WHERE cloud AND status = 'queued' ORDER BY scheduled_for, rowid"
        ))?;
        let rows = stmt.query_map([], run_from_row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The run of `routine` in the cloud whose time is the last up to `at`,
    /// unless its result came already.
    pub fn cloud_run_at(&self, routine: &RoutineId, at: i64) -> Result<Option<RoutineRun>> {
        Ok(self
            .conn
            .query_row(
                &format!(
                    "SELECT {RUN_COLUMNS} FROM routine_runs \
                     WHERE cloud_commit IS NULL AND rowid = ( \
                       SELECT rowid FROM routine_runs \
                       WHERE routine_id = ?1 AND cloud AND scheduled_for <= ?2 \
                       ORDER BY scheduled_for DESC, rowid DESC LIMIT 1)"
                ),
                params![routine.as_str(), at],
                run_from_row,
            )
            .optional()?)
    }

    pub fn has_cloud_result(&self, commit: &str) -> Result<bool> {
        Ok(self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM routine_runs WHERE cloud_commit = ?1)",
            [commit],
            |row| row.get(0),
        )?)
    }

    /// The result of a run came, or did not (`commit` is `None`): it ends,
    /// also over a "no result" from before.
    pub fn end_cloud_run(
        &self,
        id: &RoutineRunId,
        status: RunStatus,
        commit: Option<&str>,
        now: i64,
    ) -> Result<Option<RoutineRun>> {
        Ok(self
            .conn
            .query_row(
                &format!(
                    "UPDATE routine_runs SET status = ?2, cloud_commit = ?3, finished_at = ?4 \
                     WHERE id = ?1 AND cloud AND cloud_commit IS NULL RETURNING {RUN_COLUMNS}"
                ),
                params![id.as_str(), status.as_str(), commit, now],
                run_from_row,
            )
            .optional()?)
    }

    /// Where the routine runs, for who shows it.
    pub(crate) fn with_cloud(&self, mut routine: Routine) -> Result<Routine> {
        let Some(task) = self.cloud_routine(&routine.id)?.filter(|task| !task.away) else {
            return Ok(routine);
        };
        let copied_at = self.cloud_copy(&routine.bot_id)?.map(|copy| copy.sent_at);
        routine.cloud = Some(RoutineCloud {
            url: cloud_task_url(&task.task_id),
            state: match task.problem {
                Some(_) => CloudTaskState::Failed,
                None if task.live => CloudTaskState::On,
                None => CloudTaskState::Off,
            },
            problem: task.problem,
            copied_at,
        });
        Ok(routine)
    }
}

#[cfg(test)]
#[path = "cloud_routines_tests.rs"]
mod tests;
