//! What the owner sees and does with one run of a routine (spec 20.3,
//! 20.9): what made it happen, where its conversation is, running it again.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, ChatItemId, ConversationId, RoutineRunId};

text_enum!(
    /// What made a routine run (spec 20.3).
    RunAsker, "run asker" {
        /// Its time came, on time or late.
        Schedule => "schedule",
        /// The owner, with "Run now" or "Run again".
        Owner => "owner",
        /// A bot's signal (spec 20.13), in the run's `signal`.
        Signal => "signal",
        /// A wait ended (spec 20.14), as the run's `waited` says.
        Wait => "wait",
    }
);

/// For `routines.runAgain` and `routines.findRun`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RoutineRunIdParams {
    pub run_id: RoutineRunId,
}

/// Where a run's message is in its bot's chat.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct RunPlace {
    pub bot_id: BotId,
    pub conversation_id: ConversationId,
    pub item_id: ChatItemId,
}
