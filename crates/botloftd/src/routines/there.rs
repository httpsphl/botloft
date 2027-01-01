//! A routine that runs in Claude's cloud (spec 54.6) never fires here. Its
//! time still comes, and leaves a run that waits for the result (54.7).

use botloft_core::protocol::{Routine, Schedule};
use botloft_store::CloudRoutine;
use tracing::warn;

use super::fire::{announce_routine, record};
use super::schedule::Plan;
use crate::cloud_tasks::{place, results};
use crate::state::Daemon;

/// Runs that wait for a result after a long absence: the last ones. An
/// older result still makes its own.
const WAITING_MAX: usize = 10;

/// What the routine's times go by: the cron its task has in the cloud, or
/// its own schedule.
pub(crate) fn clock_of(daemon: &Daemon, routine: &Routine) -> Schedule {
    place::task_of(daemon, &routine.id)
        .and_then(|task| task.cron)
        .map_or_else(|| routine.schedule.clone(), |expr| Schedule::Cron { expr })
}

/// The `times` of `routine` came, oldest first: moves it to the next one
/// and leaves what waits for the cloud.
pub(super) fn due(
    daemon: &Daemon,
    mut routine: Routine,
    task: &CloudRoutine,
    plan: &Plan,
    times: &[i64],
    now: i64,
) {
    let Some(latest) = times.last() else {
        return;
    };
    routine.next_run_at = plan.next_after(*latest, now);
    {
        let store = daemon.store();
        if task.live {
            for at in &times[times.len().saturating_sub(WAITING_MAX)..] {
                record(daemon, &store, results::waiting(&routine, *at, now));
            }
        }
        if let Err(err) = store.update_routine(&routine) {
            warn!(routine = %routine.id, "could not save a routine: {err}");
            return;
        }
    }
    announce_routine(daemon, &routine.id);
}
