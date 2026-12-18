//! Trackers (spec 49.4): what the main assistant keeps watch on for the
//! owner. A routine does each check, so a tracker's state and its times of
//! checking are read from its routine; here are how one is made, what a
//! check says and its timeline. What the owner does with one is in
//! `tracker_state`.

use botloft_core::ids::{BotId, RoutineRunId, TrackerId, TrackerUpdateId};
use botloft_core::protocol::{
    QuestionKind, RoutineIdParams, RoutinesCreateParams, TRACKER_CATEGORY_MAX, TRACKER_NOTE_MAX,
    TRACKER_STATUS_MAX, TRACKERS_PER_BOT, Tracker, TrackerKind, TrackerUpdate, TrackersListParams,
    TrackersUpdatesParams, UpdateLevel,
};
use botloft_store::{Store, TrackerRecord};

use super::post_items;
use super::questions::{self, Ask};
pub(crate) use super::tracker_state::finish;
pub use super::tracker_state::{archive, seen, set_state};
use super::tracker_view::{announce, find, followed, shown};
use super::{ApiError, ApiResult, bots, routines};
use crate::seat::Seat;
use crate::state::Daemon;

const DEFAULT_LIMIT: u32 = 50;
const MAX_LIMIT: u32 = 200;

/// What a tracker is made from: its routine checks `routine.prompt` on
/// `routine.schedule`, under the tracker's title.
#[derive(Debug, Clone)]
pub struct NewTracker {
    pub kind: TrackerKind,
    pub category: Option<String>,
    pub routine: RoutinesCreateParams,
}

/// What a check found (`tracker_update`).
#[derive(Debug, Clone)]
pub(crate) struct Report {
    pub status: String,
    pub note: Option<String>,
    pub attention: bool,
}

pub fn list(daemon: &Daemon, params: TrackersListParams) -> ApiResult<Vec<Tracker>> {
    let store = daemon.store();
    if let Some(bot) = &params.bot_id {
        bots::find(&store, bot)?;
    }
    store
        .trackers(params.bot_id.as_ref(), false)?
        .into_iter()
        .map(|record| shown(&store, record))
        .collect()
}

pub fn updates(daemon: &Daemon, params: TrackersUpdatesParams) -> ApiResult<Vec<TrackerUpdate>> {
    let store = daemon.store();
    find(&store, &params.tracker_id)?;
    let limit = params.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    Ok(store.tracker_updates(&params.tracker_id, params.before.as_ref(), limit)?)
}

/// Checks what `create` would, without making anything: nothing impossible
/// goes to the owner.
pub(crate) fn check(daemon: &Daemon, new: &NewTracker) -> ApiResult<()> {
    category(new.category.as_deref())?;
    room(&daemon.store(), &new.routine.bot_id)?;
    routines::check(daemon, &new.routine)
}

/// Makes the tracker and the routine that checks it.
pub fn create(daemon: &Daemon, new: NewTracker) -> ApiResult<Tracker> {
    let category = category(new.category.as_deref())?;
    room(&daemon.store(), &new.routine.bot_id)?;
    let routine = routines::create(daemon, new.routine)?;
    let now = daemon.clock.now_ms();
    let record = TrackerRecord {
        id: TrackerId::generate(),
        bot_id: routine.bot_id.clone(),
        routine_id: routine.id.clone(),
        title: routine.name.clone(),
        kind: new.kind,
        category,
        status: String::new(),
        attention: false,
        changed_at: None,
        finished_at: None,
        created_at: now,
        updated_at: now,
        archived_at: None,
    };
    let kept = (|| -> ApiResult<Tracker> {
        let store = daemon.store();
        // Counted again with its own write: two requests answered at once
        // do not pass the limit together.
        room(&store, &record.bot_id)?;
        store.insert_tracker(&record)?;
        announce(daemon, &store, record)
    })();
    if kept.is_err() {
        // Nothing follows it: its routine does not stay behind.
        let routine_id = routine.id;
        let _ = routines::archive(daemon, RoutineIdParams { routine_id });
    }
    kept
}

/// The run, among those the open turn carries, whose check `tracker_update`
/// speaks of: the one of `wanted` when the turn checks more than one thing
/// `bot` follows.
pub(crate) fn checked_run(
    daemon: &Daemon,
    bot: &BotId,
    runs: &[RoutineRunId],
    wanted: Option<&TrackerId>,
) -> ApiResult<RoutineRunId> {
    let store = daemon.store();
    let mut checks = Vec::new();
    for run in runs {
        if let Some(record) = store.tracker_of_run(run)?
            && record.bot_id == *bot
            && followed(&record)
        {
            checks.push((run.clone(), record.id));
        }
    }
    let Some((first, tracker)) = checks.first() else {
        return Err(ApiError::NotFound(
            "this turn checks nothing you follow: tracker_update works only in a run of \
             something you follow; to follow something new, call track"
                .to_owned(),
        ));
    };
    match wanted {
        Some(wanted) => checks
            .iter()
            .find(|(_, tracker)| tracker == wanted)
            .map(|(run, _)| run.clone())
            .ok_or_else(|| ApiError::NotFound(format!("no run of this turn checks {wanted}"))),
        None if checks.iter().all(|(_, other)| other == tracker) => Ok(first.clone()),
        None => Err(ApiError::validation(
            "this turn checks more than one thing you follow: say which with tracker_id, as \
             each message gives it",
        )),
    }
}

/// What the check of `run` found. Only the bot the tracker is of may say,
/// and only while it is followed. What asks for the owner's attention also
/// leaves them a note (spec 23), as far as the notes of the hour allow:
/// the answer says whether it was left.
pub(crate) fn report(
    daemon: &Daemon,
    seat: &Seat,
    run: &RoutineRunId,
    report: Report,
) -> ApiResult<(Tracker, bool)> {
    let tracker = save_report(daemon, seat, run, report)?;
    let told = tracker.attention && {
        let ask = Ask {
            kind: QuestionKind::Note,
            text: format!("{}: {}", tracker.title, tracker.status),
            options: Vec::new(),
            recommended: None,
            meanwhile: None,
        };
        questions::ask(daemon, seat, ask).is_ok()
    };
    Ok((tracker, told))
}

fn save_report(
    daemon: &Daemon,
    bot: &BotId,
    run: &RoutineRunId,
    report: Report,
) -> ApiResult<Tracker> {
    let status = one_line("status", &report.status, TRACKER_STATUS_MAX)?;
    let note = match report.note.as_deref().map(str::trim) {
        Some(note) if note.chars().count() > TRACKER_NOTE_MAX => {
            return Err(ApiError::validation(format!(
                "note must be at most {TRACKER_NOTE_MAX} characters"
            )));
        }
        Some("") | None => None,
        Some(note) => Some(note.to_owned()),
    };
    let store = daemon.store();
    let mut record = store
        .tracker_of_run(run)?
        .filter(|record| record.bot_id == *bot && followed(record))
        .ok_or_else(|| {
            ApiError::NotFound("this run checks nothing you follow any longer".to_owned())
        })?;
    let moved = status != record.status;
    if !moved && note.is_none() && !report.attention {
        return Err(ApiError::validation(
            "the status is the same as before: when nothing changed, call nothing_new",
        ));
    }
    let now = daemon.clock.now_ms();
    let level = if report.attention {
        UpdateLevel::Attention
    } else if moved {
        UpdateLevel::Change
    } else {
        UpdateLevel::Info
    };
    store.insert_tracker_update(&TrackerUpdate {
        id: TrackerUpdateId::generate(),
        tracker_id: record.id.clone(),
        at: now,
        text: status.clone(),
        note: note.clone(),
        level,
        run_id: Some(run.clone()),
    })?;
    if moved {
        record.changed_at = Some(now);
    }
    record.status = status;
    record.attention = report.attention;
    record.updated_at = now;
    store.update_tracker(&record)?;
    let tracker = announce(daemon, &store, record)?;
    drop(store);
    // What moved without asking for attention leaves a news item (spec 49.5).
    if moved && !tracker.attention {
        post_items::from_tracker(daemon, &tracker, note.as_deref());
    }
    Ok(tracker)
}

/// A bot's own trackers, for `my_trackers`.
pub(crate) fn of(daemon: &Daemon, bot: &BotId) -> ApiResult<Vec<Tracker>> {
    let store = daemon.store();
    store
        .trackers(Some(bot), false)?
        .into_iter()
        .map(|record| shown(&store, record))
        .collect()
}

pub(super) fn room(store: &Store, bot: &BotId) -> ApiResult<()> {
    if store.open_trackers(bot)? >= TRACKERS_PER_BOT {
        return Err(ApiError::Conflict(format!(
            "{TRACKERS_PER_BOT} things are followed already; finish one first"
        )));
    }
    Ok(())
}

fn category(input: Option<&str>) -> ApiResult<Option<String>> {
    match input.map(str::trim) {
        None | Some("") => Ok(None),
        Some(category) => one_line("category", category, TRACKER_CATEGORY_MAX).map(Some),
    }
}

pub(super) fn one_line(field: &str, input: &str, max: usize) -> ApiResult<String> {
    let text = input.trim();
    if text.is_empty() {
        return Err(ApiError::validation(format!("{field} must not be empty")));
    }
    if text.contains(['\n', '\r']) {
        return Err(ApiError::validation(format!(
            "{field} must be a single line"
        )));
    }
    if text.chars().count() > max {
        return Err(ApiError::validation(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(text.to_owned())
}
