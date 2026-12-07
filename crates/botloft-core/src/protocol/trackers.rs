//! Trackers (spec 49.4): what the main assistant keeps watch on for the
//! owner, or a goal of theirs it follows, with where it stands now and what
//! changed over time. A routine (spec 20) does each check.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, RoutineId, RoutineRunId, TrackerId, TrackerUpdateId};

/// Most trackers an agent keeps open at once: each check spends the plan.
pub const TRACKERS_PER_BOT: u32 = 20;
/// Longest title, in characters: it is also the routine's name.
pub const TRACKER_TITLE_MAX: usize = 80;
/// Longest "what to check", in characters: the owner reads all of it.
pub const TRACKER_CHECK_MAX: usize = 4_000;
/// Longest category, in characters.
pub const TRACKER_CATEGORY_MAX: usize = 40;
/// Longest status line, in characters.
pub const TRACKER_STATUS_MAX: usize = 200;
/// Longest note of an update, in characters.
pub const TRACKER_NOTE_MAX: usize = 2_000;

text_enum!(
    TrackerKind, "tracker kind" {
        /// Something outside that may change: a price, a parcel, a page.
        Watch => "watch",
        /// Something the owner wants to reach, checked in on with them.
        Goal => "goal",
    }
);

text_enum!(
    TrackerState, "tracker state" {
        Active => "active",
        /// Its routine is off: nothing is checked until it is on again.
        Paused => "paused",
        /// Nothing left to follow; it stays in the list until archived.
        Done => "done",
    }
);

text_enum!(
    UpdateLevel, "update level" {
        /// A note with no change of status.
        Info => "info",
        /// The status changed.
        Change => "change",
        /// The owner should look.
        Attention => "attention",
        /// It was finished: nothing left to follow.
        Done => "done",
    }
);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Tracker {
    pub id: TrackerId,
    pub bot_id: BotId,
    /// The routine that checks it: what it checks, how often and "run now"
    /// are the routine's (spec 20.8).
    pub routine_id: RoutineId,
    pub title: String,
    pub kind: TrackerKind,
    pub category: Option<String>,
    /// Where it stands, in one line; empty until the first check says.
    pub status: String,
    /// The latest update asked the owner to look, and they have not yet.
    pub attention: bool,
    pub state: TrackerState,
    /// Unix ms of the next check; `null` while paused or done.
    pub next_check_at: Option<i64>,
    /// Unix ms the latest check ended.
    pub checked_at: Option<i64>,
    /// Unix ms the status last changed.
    pub changed_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub archived_at: Option<i64>,
}

/// One entry of a tracker's timeline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackerUpdate {
    pub id: TrackerUpdateId,
    pub tracker_id: TrackerId,
    pub at: i64,
    /// The status it had from then on; for `done`, why it ended, or empty.
    pub text: String,
    /// What else the agent wrote about it.
    pub note: Option<String>,
    pub level: UpdateLevel,
    /// The routine run that found it, when one did.
    pub run_id: Option<RoutineRunId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackersListParams {
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub bot_id: Option<BotId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackersSetStateParams {
    pub tracker_id: TrackerId,
    pub state: TrackerState,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackerIdParams {
    pub tracker_id: TrackerId,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TrackersUpdatesParams {
    pub tracker_id: TrackerId,
    /// Only entries older than this one: the last of the page before.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub before: Option<TrackerUpdateId>,
    /// At most this many, newest first; 50 when absent.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub limit: Option<u32>,
}
