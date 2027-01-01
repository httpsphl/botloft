//! Keeps the cloud as the app says (spec 54.6): an agent paused, archived
//! or deleted, or a routine an agent turned off, has its task switched off;
//! what was left half way is tried again; and what a task reads of its
//! agent is brought up to date before its time.

use std::collections::BTreeSet;
use std::sync::Arc;
use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{CloudProblem, Routine, Schedule, TaskCopyParams, TaskSendParams};
use botloft_store::CloudRoutine;
use tracing::{debug, warn};

use super::claude::{Outcome, ask};
use super::{place, request, results, turn};
use crate::service::{ApiError, bots, routines};
use crate::state::Daemon;

/// How often it looks with nobody waking it.
const EVERY: Duration = Duration::from_secs(60);
/// How long a change that did not take waits for the next try.
const RETRY_MS: i64 = 10 * 60 * 1000;
/// How often GitHub is asked for results, and the copies are compared.
const LOOK_MS: i64 = 10 * 60 * 1000;

/// Runs until the daemon stops.
pub async fn run(daemon: Arc<Daemon>) {
    loop {
        let here = Arc::clone(&daemon);
        if let Err(err) = tokio::task::spawn_blocking(move || tick(&here)).await {
            warn!("the cloud tasks could not be looked at: {err}");
        }
        tokio::select! {
            () = tokio::time::sleep(EVERY) => {}
            () = daemon.cloud_tasks.woken() => {}
        }
    }
}

/// One pass. Blocks on the network; tests call it after moving the clock.
pub fn tick(daemon: &Daemon) {
    let rows = match daemon.store().cloud_routines() {
        Ok(rows) => rows,
        Err(err) => return warn!("could not read the routines in the cloud: {err}"),
    };
    if rows.is_empty() {
        return;
    }
    for row in rows {
        let _turn = turn(daemon);
        // As it is now: the owner may have changed it meanwhile.
        let now = daemon.store().cloud_routine(&row.routine_id);
        if let Ok(Some(row)) = now {
            settle(daemon, row);
        }
    }
    let now = daemon.clock.now_ms();
    if daemon.cloud_tasks.look_due(now, LOOK_MS) {
        results::look(daemon, now);
        refresh(daemon);
    }
}

/// Makes the task of one routine what the routine asks.
fn settle(daemon: &Daemon, mut row: CloudRoutine) {
    let routine = match daemon.store().routine(&row.routine_id) {
        Ok(routine) => routine,
        Err(err) => return warn!(routine = %row.routine_id, "could not read a routine: {err}"),
    };
    let before = row.clone();
    let moved = !row.away
        && routine
            .as_ref()
            .is_some_and(|routine| other_folder(daemon, routine, &row));
    if moved {
        row.problem = Some(CloudProblem::Folder);
    }
    let on = !moved
        && !row.away
        && routine
            .as_ref()
            .is_some_and(|r| place::wanted_on(daemon, r));
    let now = daemon.clock.now_ms();
    // One time that came already: its run starts some minutes late, and the
    // result says when it is over.
    let started = routine.as_ref().is_some_and(|routine| {
        matches!(routine.schedule, Schedule::Once { .. }) && routine.next_run_at.is_none()
    });
    let half_way = row.problem == Some(CloudProblem::Switch);
    let settled = (on == row.live && !half_way)
        || (on && (started || row.problem == Some(CloudProblem::Gone)))
        || (half_way && now - row.tried_at < RETRY_MS);
    if !settled {
        switch(daemon, routine.as_ref(), &mut row, on, now);
    }
    if routine.is_none() && !row.live {
        let forgotten = daemon.store().forget_cloud_routine(&row.routine_id);
        if let Err(err) = forgotten {
            warn!("could not forget a cloud task: {err}");
        }
        return;
    }
    if row == before {
        return;
    }
    if let Err(err) = daemon.store().set_cloud_routine(&row) {
        return warn!("could not save how a cloud task stands: {err}");
    }
    if row.live && !before.live {
        let _ = place::retimed(daemon, &row.routine_id);
    } else {
        routines::tell(daemon, &row.routine_id);
    }
}

fn switch(daemon: &Daemon, routine: Option<&Routine>, row: &mut CloudRoutine, on: bool, now: i64) {
    row.tried_at = now;
    let input = match routine.filter(|_| on) {
        // Whole: what it does may have changed while it was off.
        Some(routine) => match place::whole(daemon, routine, row.cron.clone(), true) {
            Ok((task, made)) => {
                row.cron = made.cron;
                request::change(&row.task_id, &task)
            }
            Err(err) => {
                debug!(routine = %row.routine_id, "a cloud task stays off: {err}");
                row.problem = Some(CloudProblem::Switch);
                return;
            }
        },
        None => request::switch(&row.task_id, false),
    };
    match ask(daemon, &input) {
        Outcome::Done(_) => {
            row.live = on;
            if row.problem == Some(CloudProblem::Switch) {
                row.problem = None;
            }
        }
        Outcome::Gone => {
            row.live = false;
            row.problem = on.then_some(CloudProblem::Gone);
        }
        outcome => {
            debug!(routine = %row.routine_id, on, "a cloud task did not change: {outcome:?}");
            row.problem = Some(CloudProblem::Switch);
        }
    }
}

/// The agent's crew works in another repository now: what the task has is
/// not the agent's any more.
fn other_folder(daemon: &Daemon, routine: &Routine, row: &CloudRoutine) -> bool {
    let store = daemon.store();
    let Ok((crew, _)) = bots::active(&store, &routine.bot_id) else {
        return false;
    };
    match store.cloud_repo(&crew.id) {
        Ok(repo) => repo.is_none_or(|repo| repo.name != row.repo),
        Err(_) => false,
    }
}

/// Sends again what changed of the agents with a task on: the same notes
/// and files the owner chose, never another.
fn refresh(daemon: &Daemon) {
    let rows = daemon.store().cloud_routines().unwrap_or_default();
    let agents: BTreeSet<BotId> = {
        let store = daemon.store();
        rows.iter()
            .filter(|row| row.live && !row.away)
            .filter_map(|row| Some(store.routine(&row.routine_id).ok()??.bot_id))
            .collect()
    };
    for bot in agents {
        match up_to_date(daemon, &bot) {
            Ok(fine) => mark_copy(daemon, &bot, !fine),
            // No network, or the program busy: nothing for the owner to do.
            Err(ApiError::Rule {
                reason: "cloud_unreachable" | "cloud_moved" | "cloud_changed",
                ..
            }) => {}
            Err(err) => {
                debug!(bot = %bot, "an agent's copy stays as it was: {err}");
                mark_copy(daemon, &bot, true);
            }
        }
    }
}

/// `false` when something of it may not go.
fn up_to_date(daemon: &Daemon, bot: &BotId) -> Result<bool, ApiError> {
    let copy = super::preview(
        daemon,
        TaskCopyParams {
            bot_id: bot.clone(),
            memory: None,
            files: None,
        },
    )?;
    if copy.up_to_date {
        return Ok(true);
    }
    if !copy.problems.is_empty() {
        return Ok(false);
    }
    let files = copy.files.into_iter().filter_map(|file| file.source);
    super::send(
        daemon,
        TaskSendParams {
            bot_id: bot.clone(),
            memory: copy.memory,
            files: files.collect(),
            fingerprint: copy.fingerprint,
        },
    )?;
    Ok(true)
}

fn mark_copy(daemon: &Daemon, bot: &BotId, blocked: bool) {
    let _turn = turn(daemon);
    let changed: Vec<CloudRoutine> = {
        let store = daemon.store();
        let of_bot = |row: &CloudRoutine| {
            let routine = store.routine(&row.routine_id).ok().flatten();
            routine.is_some_and(|routine| routine.bot_id == *bot)
        };
        let (from, to) = if blocked {
            (None, Some(CloudProblem::Copy))
        } else {
            (Some(CloudProblem::Copy), None)
        };
        let rows = store.cloud_routines().unwrap_or_default();
        rows.into_iter()
            .filter(|row| !row.away && row.problem == from && of_bot(row))
            .filter_map(|mut row| {
                row.problem = to;
                store.set_cloud_routine(&row).ok().map(|()| row)
            })
            .collect()
    };
    for row in changed {
        routines::tell(daemon, &row.routine_id);
    }
}
