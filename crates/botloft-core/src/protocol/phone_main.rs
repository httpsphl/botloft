//! The main assistant's own screen on the phone (spec 49.6): what it
//! follows and the news it leaves, read and acted on through the relay.

use serde::{Deserialize, Serialize};

/// What the phone does to a followed thing (spec 49.4). Editing, ending
/// and taking off the list stay on the computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum PhoneTrackerAct {
    /// Runs its check now (`routines.runNow` on its routine).
    Check,
    Pause,
    Resume,
    /// The owner saw it: the attention mark goes off.
    Seen,
}

/// The most news items one `main.posts` answer carries; fewer when they do
/// not fit in one seal.
pub const PHONE_POSTS_PAGE: u32 = 10;
/// The most entries of a timeline one `main.updates` answer carries.
pub const PHONE_UPDATES_MAX: u32 = 20;
