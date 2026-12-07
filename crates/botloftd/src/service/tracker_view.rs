//! A tracker as the app shows it (spec 49.4): whether it is paused, and
//! when it was and will be checked, are read from the routine that checks
//! it. Every change to a tracker or to its routine is announced from here.

use botloft_core::ids::{RoutineId, TrackerId};
use botloft_core::protocol::{Tracker, TrackerState};
use botloft_store::{Store, TrackerRecord};

use super::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

/// Still followed: neither finished nor off the list.
pub(super) fn followed(record: &TrackerRecord) -> bool {
    record.finished_at.is_none() && record.archived_at.is_none()
}

pub(super) fn find(store: &Store, id: &TrackerId) -> ApiResult<TrackerRecord> {
    store
        .tracker(id)?
        .ok_or_else(|| ApiError::NotFound(format!("tracker {id} does not exist")))
}

pub(super) fn shown(store: &Store, record: TrackerRecord) -> ApiResult<Tracker> {
    let routine = store.routine(&record.routine_id)?;
    let state = match &routine {
        Some(routine) if followed(&record) && routine.archived_at.is_none() => {
            if routine.enabled {
                TrackerState::Active
            } else {
                TrackerState::Paused
            }
        }
        _ => TrackerState::Done,
    };
    let next_check_at = routine
        .as_ref()
        .filter(|_| state == TrackerState::Active)
        .and_then(|routine| routine.next_run_at);
    Ok(Tracker {
        checked_at: store.last_check_at(&record.routine_id)?,
        id: record.id,
        bot_id: record.bot_id,
        routine_id: record.routine_id,
        title: record.title,
        kind: record.kind,
        category: record.category,
        status: record.status,
        attention: record.attention,
        state,
        next_check_at,
        changed_at: record.changed_at,
        created_at: record.created_at,
        updated_at: record.updated_at,
        archived_at: record.archived_at,
    })
}

/// Tells every app how the tracker is now.
pub(super) fn announce(
    daemon: &Daemon,
    store: &Store,
    record: TrackerRecord,
) -> ApiResult<Tracker> {
    let tracker = shown(store, record)?;
    daemon.emit(Event::TrackerChanged(tracker.clone()));
    Ok(tracker)
}

/// The tracker a routine checks and where it stands, while it is followed:
/// what a run of it tells the agent.
pub(crate) fn status_for_run(store: &Store, routine: &RoutineId) -> Option<(TrackerId, String)> {
    let record = store.tracker_of_routine(routine).ok().flatten()?;
    followed(&record).then_some((record.id, record.status))
}

/// The routine checks a tracker that ended or left the list: it stays
/// stopped when its agent comes back.
pub(crate) fn ended(store: &Store, routine: &RoutineId) -> bool {
    let record = store.tracker_of_routine(routine).ok().flatten();
    record.is_some_and(|record| !followed(&record))
}

/// A routine changed or one of its runs ended: its tracker shows it, under
/// the routine's name when the owner changed that.
pub(crate) fn routine_changed(daemon: &Daemon, store: &Store, routine: &RoutineId) {
    let Ok(Some(mut record)) = store.tracker_of_routine(routine) else {
        return;
    };
    if let Ok(Some(routine)) = store.routine(routine)
        && routine.name != record.title
    {
        record.title = routine.name;
        let _ = store.update_tracker(&record);
    }
    let _ = announce(daemon, store, record);
}
