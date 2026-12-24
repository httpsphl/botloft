//! The title of a conversation with a Codex agent (spec 40.6), asked of Codex
//! itself: the conversation goes to nobody who does not have it already.

use std::io;
use std::process::Command;
use std::time::Duration;

use botloft_core::protocol::AgentKind;
use botloft_store::BotRecord;

use super::{SYSTEM, TitleAsk, environment, folder, prompt};
use crate::state::Daemon;

/// The longest all of it may take.
const LIMIT: Duration = Duration::from_secs(60);

pub(super) fn make(daemon: &Daemon, bot: &BotRecord, ask: &TitleAsk) -> io::Result<String> {
    let program = crate::agent::of(AgentKind::Codex)
        .ok_or_else(|| io::Error::other("Codex is not available"))?
        .locate(&daemon.supervisor.program_setting(AgentKind::Codex), None)?;
    let folder = folder(daemon)?;
    let mut command = Command::new(program);
    command
        .current_dir(&folder)
        .env_clear()
        .envs(environment()?);
    // The agent's own model: the one its account or provider surely has.
    let model = crate::engine_models::launch_model(daemon, bot);
    crate::agent::codex_says(
        command,
        &folder,
        model.as_deref(),
        SYSTEM,
        &prompt(ask),
        LIMIT,
    )
}
