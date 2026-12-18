//! What the owner does with one run of a routine (spec 20.8): run it again
//! and open its conversation.

use botloft_core::protocol::{RoutineRun, RoutineRunIdParams, RunPlace};

use super::{ApiError, ApiResult};
use crate::routines;
use crate::state::Daemon;

pub fn run_again(daemon: &Daemon, params: RoutineRunIdParams) -> ApiResult<RoutineRun> {
    routines::fire_again(daemon, &params.run_id)
}

/// Where the run's message is in the chat. Not found for a run that sent
/// none, or whose part of the chat was deleted.
pub fn find(daemon: &Daemon, params: RoutineRunIdParams) -> ApiResult<RunPlace> {
    let id = params.run_id;
    daemon
        .store()
        .run_place(&id)?
        .ok_or_else(|| ApiError::NotFound(format!("routine run {id} has no message in a chat")))
}
