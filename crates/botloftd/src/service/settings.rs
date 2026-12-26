//! `settings.get` and `settings.update` (spec 11.2): what the owner
//! changes in the app's Settings.

use botloft_core::protocol::{
    APPROVAL_WAIT_MAX_MINUTES, EnginesOn, HISTORY_MAX_DAYS, MAX_RUNNING_MAX,
    SLEEP_AFTER_MAX_MINUTES, Settings, SettingsUpdateParams,
};
use tracing::info;

use super::{ApiError, ApiResult};
use crate::autostart;
use crate::state::Daemon;

pub fn get(daemon: &Daemon) -> ApiResult<Settings> {
    Ok(daemon.settings.get())
}

/// Saves the change in `config.toml` and applies it: the scheduled task
/// follows starting with Windows (spec 14), keeping the computer awake
/// turns on or off at once, and so does a shorter wait for approvals. A
/// longer one reaches each bot when it restarts, as soon as nothing is in
/// progress: Claude Code reads the wait in `mcp.json` when it starts
/// (spec 10.1).
pub fn update(daemon: &Daemon, params: SettingsUpdateParams) -> ApiResult<Settings> {
    if params
        .approval_wait_minutes
        .is_some_and(|minutes| !(1..=APPROVAL_WAIT_MAX_MINUTES).contains(&minutes))
    {
        return Err(ApiError::validation(format!(
            "approvalWaitMinutes must be between 1 and {APPROVAL_WAIT_MAX_MINUTES}"
        )));
    }
    if params
        .sleep_after_minutes
        .is_some_and(|minutes| minutes > SLEEP_AFTER_MAX_MINUTES)
    {
        return Err(ApiError::validation(format!(
            "sleepAfterMinutes must be between 0 and {SLEEP_AFTER_MAX_MINUTES}"
        )));
    }
    if params
        .history_days
        .is_some_and(|days| days > HISTORY_MAX_DAYS)
    {
        return Err(ApiError::validation(format!(
            "historyDays must be between 0 and {HISTORY_MAX_DAYS}"
        )));
    }
    if params.max_running.is_some_and(|max| max > MAX_RUNNING_MAX) {
        return Err(ApiError::validation(format!(
            "maxRunning must be between 0 and {MAX_RUNNING_MAX}"
        )));
    }
    if params.engines == Some(EnginesOn::NONE) {
        return Err(ApiError::validation("at least one engine must be on"));
    }
    // A server starts with its system and never sleeps (spec 42.2).
    if daemon.server {
        if params.start_with_windows.is_some() {
            return Err(ApiError::OnAServer("Starting with the computer's sign-in"));
        }
        if params.keep_awake.is_some() {
            return Err(ApiError::OnAServer("Keeping the computer awake"));
        }
    }
    let before = daemon.settings.get();
    if let Some(start) = params.start_with_windows
        && start != before.start_with_windows
    {
        autostart::set_start_with_windows(&daemon.paths.home, start)
            .map_err(|err| ApiError::Settings(format!("{err:#}")))?;
    }
    let after = daemon
        .settings
        .save(params)
        .map_err(|err| ApiError::Settings(err.to_string()))?;
    if let Some(engines) = params.engines {
        daemon.supervisor.set_engines(engines);
    }
    // Switched off, the default cannot stay one that cannot be chosen.
    let default = super::bots::default_agent(daemon);
    let after = if after.default_agent == default {
        after
    } else {
        daemon
            .settings
            .save(SettingsUpdateParams {
                default_agent: Some(default),
                ..SettingsUpdateParams::default()
            })
            .map_err(|err| ApiError::Settings(err.to_string()))?
    };
    if after.approval_wait_minutes > before.approval_wait_minutes {
        daemon.supervisor.workspace_settings_changed();
    }
    // More room starts the agents that wait for it now; less is kept as
    // the awake ones go to sleep (spec 7.8).
    if after.max_running != before.max_running {
        daemon.supervisor.wake();
    }
    // A shorter history goes now, not at the next pass (spec 12.1).
    if after.history_days != before.history_days {
        crate::history::wake();
    }
    info!(
        start_with_windows = after.start_with_windows,
        keep_awake = after.keep_awake,
        approval_wait_minutes = after.approval_wait_minutes,
        history_days = after.history_days,
        max_running = after.max_running,
        "settings changed"
    );
    Ok(after)
}
