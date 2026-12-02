//! The order of the owner's crews (spec 15.1): kept by the daemon so every
//! app and the phone show the crews the same way.

use serde::{Deserialize, Serialize};

use crate::ids::CrewId;

/// The crews as the owner arranged them, first to last. A crew it does not
/// name (a new one) goes last, in the order it was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewOrder {
    pub crew_ids: Vec<CrewId>,
}
