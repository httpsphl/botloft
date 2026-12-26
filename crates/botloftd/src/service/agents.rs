//! Where an engine's program is (spec 30): the owner can tell Botloft when
//! it is somewhere it does not look.

use std::path::Path;

use botloft_core::protocol::{AgentCheck, AgentsSetPathParams};
use tracing::info;

use super::{ApiError, ApiResult};
use crate::engine_checks;
use crate::state::Daemon;

/// Saves the program of `params.agent` in `config.toml` and uses it from
/// now on; an empty path goes back to looking for it. The answer is the
/// engine's check with the new path, so the app shows at once whether it
/// was found; Claude Code is looked at a moment later, and shows in the next
/// status. A bot that waited for the program starts on its own shortly.
pub fn set_path(daemon: &Daemon, params: AgentsSetPathParams) -> ApiResult<AgentCheck> {
    let path = params.path.trim().trim_matches('"').to_owned();
    if !path.is_empty() && !Path::new(&path).is_file() {
        return Err(ApiError::validation("there is no file at that path"));
    }
    daemon
        .settings
        .save_program(params.agent, &path)
        .map_err(|err| ApiError::Settings(err.to_string()))?;
    daemon.supervisor.set_program(params.agent, path);
    daemon.engine_checks.forget();
    daemon.supervisor.wake();
    info!(
        agent = params.agent.as_str(),
        "the program of an engine changed"
    );
    Ok(engine_checks::of(daemon, params.agent))
}
