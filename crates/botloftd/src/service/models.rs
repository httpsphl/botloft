//! A bot's model and effort (spec 7.4): what the owner picks, and what
//! Claude Code reports it applies.

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, Bot, BotEffort, BotsSetAgentModelParams, BotsSetEffortParams, BotsSetModelParams,
    ModelEffort,
};
use serde_json::Value;
use tracing::{info, warn};

use super::bots::{active, changed, to_protocol};
use super::{ApiError, ApiResult};
use crate::state::Daemon;
use crate::{claude_models, engine_models};

/// Saves the model, with the version it stands for today (spec 53.4); the
/// bot restarts on it when nothing is in progress. The same choice again
/// moves a bot held at an earlier version.
pub fn set_model(daemon: &Daemon, params: BotsSetModelParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    let version = claude_models::stands_for(daemon, &params.model);
    if record.model == params.model && (version.is_none() || record.model_version == version) {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    record.model = params.model;
    record.model_version = version;
    record.model_declined = None;
    store.update_bot(&record)?;
    // The effort a model uses by itself is that model's: not known again
    // until the bot runs on the new one.
    store.set_effort_default(&record.id, None)?;
    record.effort_default = None;
    let bot = changed(daemon, &store, &crew, record);
    drop(store);
    info!(bot = %params.bot_id, model = bot.model.as_str(), "model changed");
    daemon.supervisor.launch_settings_changed(&params.bot_id);
    // It may have been one of those a new version waits for.
    claude_models::tell(daemon);
    Ok(bot)
}

/// Saves the effort; the bot restarts on it when nothing is in progress.
pub fn set_effort(daemon: &Daemon, params: BotsSetEffortParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    if record.effort == params.effort {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    record.effort = params.effort;
    store.update_bot(&record)?;
    let bot = changed(daemon, &store, &crew, record);
    drop(store);
    info!(bot = %params.bot_id, effort = params.effort.as_str(), "effort changed");
    daemon.supervisor.launch_settings_changed(&params.bot_id);
    Ok(bot)
}

/// The model id the engine reports, so the app can name the model a bot
/// really runs on, the plan's default included. An agent on the default of
/// Codex or Antigravity stays on that one (spec 53.8).
pub(crate) fn reported(daemon: &Daemon, bot: &BotId, model: &str) {
    // A process about to end still says what the owner had chosen before.
    let leaving = daemon.supervisor.relaunch_pending(bot);
    let store = daemon.store();
    let Ok((crew, mut record)) = active(&store, bot) else {
        return;
    };
    let held = !leaving && engine_models::hold(daemon, &mut record, model);
    let another = record.model_in_use.as_deref() != Some(model);
    if model.is_empty() || !(held || another) {
        return;
    }
    let saved = (|| {
        if held {
            store.update_bot(&record)?;
        }
        store.set_model_in_use(bot, Some(model))
    })();
    if let Err(err) = saved {
        warn!(bot = %bot, "could not save the model in use: {err}");
        return;
    }
    record.model_in_use = Some(model.to_owned());
    changed(daemon, &store, &crew, record);
    drop(store);
    if held {
        claude_models::tell(daemon);
    }
}

/// What the session applies, from Claude Code's answer to `get_settings`
/// when the process starts: the model, before any turn, and the effort.
pub(crate) fn applied(daemon: &Daemon, bot: &BotId, applied: &Value) {
    if let Some(model) = applied["model"].as_str() {
        reported(daemon, bot, model);
    }
    let level = match applied.get("effort") {
        Some(Value::Null) => Some(ModelEffort::None),
        Some(Value::String(level)) => level.parse().ok(),
        _ => None,
    };
    let Some(level) = level else {
        return;
    };
    let launched = daemon.supervisor.launched_effort(bot);
    let store = daemon.store();
    let Ok((crew, mut record)) = active(&store, bot) else {
        return;
    };
    let default = match (level, launched) {
        // No level applies even when one is asked for: the model takes none.
        (ModelEffort::None, _) => Some(ModelEffort::None),
        // Started without `--effort`: this is the model's own level.
        (level, Some(BotEffort::Default)) => Some(level),
        // The owner's level says nothing about the model's own, only that
        // the model does take one.
        _ if record.effort_default == Some(ModelEffort::None) => None,
        _ => return,
    };
    if record.effort_default == default {
        return;
    }
    if let Err(err) = store.set_effort_default(bot, default) {
        warn!(bot = %bot, "could not save the model's effort: {err}");
        return;
    }
    record.effort_default = default;
    changed(daemon, &store, &crew, record);
}

/// Saves the model of a bot that does not run on Claude Code; the bot
/// restarts on it when nothing is in progress (spec 30). The engine's
/// default again takes the bot to what that is today (spec 53.8).
pub fn set_agent_model(daemon: &Daemon, params: BotsSetAgentModelParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    if record.agent == AgentKind::Claude {
        return Err(ApiError::validation(
            "a Claude Code bot's model is set with bots.setModel",
        ));
    }
    let model = engine_model(params.model.as_deref())?;
    if record.agent_model == model && (model.is_some() || record.model_version.is_none()) {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    record.model_version = None;
    record.model_declined = model
        .as_deref()
        .and_then(|model| engine_models::passed_over(daemon, record.agent, model));
    record.agent_model = model;
    store.update_bot(&record)?;
    // What the agent reported belongs to the model it ran on.
    store.set_effort_default(&record.id, None)?;
    store.set_model_in_use(&record.id, None)?;
    record.effort_default = None;
    record.model_in_use = None;
    let bot = changed(daemon, &store, &crew, record);
    drop(store);
    info!(bot = %params.bot_id, "agent model changed");
    daemon.supervisor.launch_settings_changed(&params.bot_id);
    // It may have been one of those a new model waits for.
    claude_models::tell(daemon);
    Ok(bot)
}

/// The id of a model of Codex or Antigravity; `None` for the engine's own.
pub(super) fn engine_model(model: Option<&str>) -> ApiResult<Option<String>> {
    let Some(id) = model.map(str::trim).filter(|id| !id.is_empty()) else {
        return Ok(None);
    };
    let fine = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ':');
    if id.len() > 100 || !id.chars().all(fine) {
        return Err(ApiError::validation("model is not a model id"));
    }
    Ok(Some(id.to_owned()))
}
