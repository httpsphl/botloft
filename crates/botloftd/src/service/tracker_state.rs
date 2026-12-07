//! What the owner does with a tracker, and what ends one (spec 49.4):
//! pausing and taking up again go through its routine, ending one archives
//! the routine, and archiving takes it off the list for good.

use botloft_core::ids::{BotId, TrackerId, TrackerUpdateId};
use botloft_core::protocol::{
    RoutineIdParams, RoutinesSetEnabledParams, TRACKER_STATUS_MAX, Tracker, TrackerIdParams,
    TrackerState, TrackerUpdate, TrackersSetStateParams, UpdateLevel,
};

use super::tracker_view::{announce, find};
use super::trackers::{one_line, room};
use super::{ApiError, ApiResult, bots, routines};
use crate::state::Daemon;

/// The owner pauses it, takes it up again or ends it.
pub fn set_state(daemon: &Daemon, params: TrackersSetStateParams) -> ApiResult<Tracker> {
    if params.state == TrackerState::Done {
        return finish(daemon, &params.tracker_id, None, None);
    }
    let routine_id = {
        let store = daemon.store();
        let mut record = find(&store, &params.tracker_id)?;
        if record.archived_at.is_some() {
            return Err(ApiError::Conflict(
                "it was taken off the list and cannot be taken up again".to_owned(),
            ));
        }
        // Its agent must still be there to check it.
        bots::active(&store, &record.bot_id)?;
        // Stopped: it ended, or the owner archived its routine.
        let stopped = record.finished_at.is_some()
            || store
                .routine(&record.routine_id)?
                .is_none_or(|routine| routine.archived_at.is_some());
        if stopped {
            if params.state == TrackerState::Paused {
                return Err(ApiError::Conflict(
                    "it is finished: take it up again first".to_owned(),
                ));
            }
            // Taken up again, it counts as one more to follow.
            room(&store, &record.bot_id)?;
        }
        if record.finished_at.is_some() {
            record.finished_at = None;
            record.updated_at = daemon.clock.now_ms();
            store.update_tracker(&record)?;
        }
        // With the store still held: counted and brought back in one step, so
        // two taken up at once cannot both fit in the last place.
        routines::unarchive_held(daemon, &store, &record.routine_id)?;
        record.routine_id
    };
    // Announces the tracker too, as every change to its routine does.
    routines::set_enabled(
        daemon,
        RoutinesSetEnabledParams {
            routine_id,
            enabled: params.state == TrackerState::Active,
        },
    )?;
    let store = daemon.store();
    let record = find(&store, &params.tracker_id)?;
    announce(daemon, &store, record)
}

/// Ends a tracker: nothing left to follow, and its routine stops. With
/// `by`, only that bot's own.
pub(crate) fn finish(
    daemon: &Daemon,
    id: &TrackerId,
    by: Option<&BotId>,
    reason: Option<String>,
) -> ApiResult<Tracker> {
    let routine_id = {
        let store = daemon.store();
        let mut record = find(&store, id)?;
        if by.is_some_and(|bot| *bot != record.bot_id) {
            return Err(ApiError::NotFound(format!("tracker {id} does not exist")));
        }
        if record.finished_at.is_none() {
            let now = daemon.clock.now_ms();
            let reason = match reason.as_deref().map(str::trim) {
                None | Some("") => String::new(),
                Some(reason) => one_line("reason", reason, TRACKER_STATUS_MAX)?,
            };
            store.insert_tracker_update(&TrackerUpdate {
                id: TrackerUpdateId::generate(),
                tracker_id: record.id.clone(),
                at: now,
                text: reason,
                note: None,
                level: UpdateLevel::Done,
                run_id: None,
            })?;
            record.finished_at = Some(now);
            record.attention = false;
            record.updated_at = now;
            store.update_tracker(&record)?;
        }
        record.routine_id
    };
    // Already archived with its agent, it stays so: an ended tracker's
    // routine does not come back with the agent (`routines::unarchive_of`).
    routines::archive(daemon, RoutineIdParams { routine_id })?;
    let store = daemon.store();
    let record = find(&store, id)?;
    announce(daemon, &store, record)
}

/// The owner saw what asked for their attention.
pub fn seen(daemon: &Daemon, params: TrackerIdParams) -> ApiResult<Tracker> {
    let store = daemon.store();
    let mut record = find(&store, &params.tracker_id)?;
    if record.attention {
        record.attention = false;
        record.updated_at = daemon.clock.now_ms();
        store.update_tracker(&record)?;
    }
    announce(daemon, &store, record)
}

/// Takes it off the list, ending it first. Archiving twice is not an error.
pub fn archive(daemon: &Daemon, params: TrackerIdParams) -> ApiResult<Tracker> {
    finish(daemon, &params.tracker_id, None, None)?;
    let store = daemon.store();
    let mut record = find(&store, &params.tracker_id)?;
    if record.archived_at.is_none() {
        let now = daemon.clock.now_ms();
        record.archived_at = Some(now);
        record.updated_at = now;
        store.update_tracker(&record)?;
    }
    announce(daemon, &store, record)
}
