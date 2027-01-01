//! The owner's routines on the phone (spec 28.17): the list, each routine
//! as it changes or runs, and what one asks with its last runs.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, RoutineId};
use crate::protocol::{RoutineRun, Schedule};

/// How many runs of one routine the phone shows.
pub const PHONE_RUNS_MAX: u32 = 10;
/// The longest note of a signal a run carries to the phone, in bytes.
pub const PHONE_RUN_NOTE_MAX: usize = 280;

/// A routine as the phone lists it: what the app's row shows, without
/// what it asks (that comes with `routine.detail`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneRoutine {
    pub id: RoutineId,
    pub bot_id: BotId,
    pub name: String,
    pub schedule: Schedule,
    /// IANA name, like `America/Sao_Paulo`: the times read in it.
    pub timezone: String,
    pub enabled: bool,
    /// Unix ms of the next scheduled time; `null` while off or waiting.
    pub next_run_at: Option<i64>,
    /// The latest run, skipped ones included, with a signal's note cut to
    /// `PHONE_RUN_NOTE_MAX`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_run: Option<RoutineRun>,
    /// Failures in a row (spec 20.3).
    pub fail_streak: u32,
    /// The page of its task at claude.ai, for one that runs in Claude's own
    /// cloud (spec 54.8).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub cloud_url: Option<String>,
    pub created_at: i64,
}

/// What a routine asks and its last runs, newest first, for its sheet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneRoutineDetail {
    /// What the agent is asked, cut to `ITEM_TEXT_MAX` bytes.
    pub prompt: String,
    /// The prompt was cut: the rest is on the computer.
    pub cut: bool,
    pub runs: Vec<RoutineRun>,
}
