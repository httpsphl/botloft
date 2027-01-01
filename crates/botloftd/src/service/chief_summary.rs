//! The daily summary follows the chief (spec 29.2): its routine, the one
//! that asks for `crew_activity`, belongs to whoever leads the crew. A new
//! chief takes it over as it is; a crew without a chief keeps it turned
//! off, for the next chief.

use botloft_core::protocol::{Crew, Routine, Schedule};
use botloft_store::Store;
use tracing::{debug, warn};

use crate::state::{Daemon, Event};

/// The tool the summary's request names, which is how the app and the
/// daemon know that routine.
const SUMMARY_TOOL: &str = "crew_activity";

/// Whether a routine's request is the daily summary's.
pub(crate) fn asks_for_it(prompt: &str) -> bool {
    prompt.contains(SUMMARY_TOOL)
}

fn is_summary(routine: &Routine) -> bool {
    asks_for_it(&routine.prompt) && !matches!(routine.schedule, Schedule::Wait { .. })
}

/// Hands the crew's summary routines to its chief, now that `crew` says
/// who that is, or turns them off when nobody leads. Called under the
/// caller's lock on the store, after the crew was saved.
pub(crate) fn follow_chief(daemon: &Daemon, store: &Store, crew: &Crew) {
    let summaries = match summaries(store, crew) {
        Ok(found) => found,
        Err(err) => {
            warn!(crew = %crew.id, "could not read the crew's routines: {err}");
            return;
        }
    };
    let now = daemon.clock.now_ms();
    let mut changed = false;
    for mut routine in summaries {
        let saved = match &crew.lead_bot_id {
            Some(chief) if *chief == routine.bot_id => continue,
            Some(chief) => store.move_routine(&routine.id, chief, now),
            None if !routine.enabled => continue,
            None => {
                routine.enabled = false;
                routine.next_run_at = None;
                routine.updated_at = now;
                store.update_routine(&routine)
            }
        };
        if let Err(err) = saved {
            warn!(routine = %routine.id, "could not move the daily summary: {err}");
            continue;
        }
        if let Ok(Some(routine)) = store.routine(&routine.id) {
            debug!(routine = %routine.id, bot = %routine.bot_id, "the daily summary follows the chief");
            daemon.emit(Event::RoutineChanged(routine));
            changed = true;
        }
    }
    if changed {
        daemon.routines.wake();
    }
}

/// The crew's summary routines that are not archived. A chief being
/// archived is already marked so, but its routines are archived only after
/// this runs: they are turned off first, and come back off with the bot.
fn summaries(store: &Store, crew: &Crew) -> botloft_store::Result<Vec<Routine>> {
    let mut found = Vec::new();
    for bot in store.bots(Some(&crew.id), true)? {
        found.extend(
            store
                .routines(Some(&bot.id), false)?
                .into_iter()
                .filter(is_summary),
        );
    }
    Ok(found)
}
