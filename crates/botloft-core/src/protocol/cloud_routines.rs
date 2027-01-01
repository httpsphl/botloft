//! A routine that runs in Claude's own cloud (spec 54.4 and 54.6): where it
//! runs, how its task there stands and what keeps it from going.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, RoutineId};
use crate::protocol::Schedule;

/// The longest request a task in the cloud takes, in characters: the
/// owner's Claude Code copies it whole into the task.
pub const CLOUD_PROMPT_MAX_CHARS: usize = 8_000;

text_enum!(
    /// Where a routine runs.
    RoutinePlace, "routine place" {
        Computer => "computer",
        ClaudeCloud => "claude_cloud",
    }
);

text_enum!(
    /// How the routine's task at claude.ai stands.
    CloudTaskState, "cloud task state" {
        On => "on",
        Off => "off",
        /// The last change did not take there; `problem` says why.
        Failed => "failed",
    }
);

text_enum!(
    /// Why the task is not as the routine asks.
    CloudProblem, "cloud problem" {
        /// It could not be switched on or off.
        Switch => "switch",
        /// The task is gone from the owner's account.
        Gone => "gone",
        /// The crew works in another GitHub folder now.
        Folder => "folder",
        /// What it reads of the agent could not be brought up to date.
        Copy => "copy",
    }
);

/// A routine's task in the cloud.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RoutineCloud {
    /// Its page at claude.ai.
    pub url: String,
    pub state: CloudTaskState,
    pub problem: Option<CloudProblem>,
    /// When what it reads of the agent was last sent, Unix ms.
    pub copied_at: Option<i64>,
}

text_enum!(
    /// What keeps a routine from running in the cloud (spec 54.4).
    CloudBlock, "cloud block" {
        /// Botloft runs on a server: routines run with the computer off.
        Server => "server",
        /// The agent is not on Claude Code.
        Engine => "engine",
        /// Claude Code is not here, or is too old for it.
        Version => "version",
        /// Claude Code is not signed in to claude.ai.
        SignIn => "sign_in",
        /// It has no time of its own: a signal, a click, a wait.
        ScheduleKind => "schedule_kind",
        /// It answers with Botloft's own tools: a tracker, the news, the
        /// crew's daily summary.
        Tools => "tools",
        /// Less than an hour between two runs.
        TooOften => "too_often",
        /// An interval that does not divide the day.
        IntervalUneven => "interval_uneven",
        /// The request is over `CLOUD_PROMPT_MAX_CHARS`.
        TooLong => "too_long",
        /// The owner never chose a cloud environment in Claude Code.
        Environment => "environment",
        /// The crew has no GitHub folder yet.
        Github => "github",
    }
);

/// A routine as it is being written, saved or not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudCheckParams {
    pub bot_id: BotId,
    pub schedule: Schedule,
    pub timezone: String,
    pub prompt: String,
    /// The routine, when it is saved already.
    #[serde(default)]
    pub routine_id: Option<RoutineId>,
}

/// What `routines.cloudCheck` answers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudCheck {
    /// The first is the one to say; with none, it can go.
    pub blocks: Vec<CloudBlock>,
    /// Its next time there, Unix ms.
    pub next_run_at: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RoutinesSetPlaceParams {
    pub routine_id: RoutineId,
    pub place: RoutinePlace,
}
