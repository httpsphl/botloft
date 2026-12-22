//! A bot's model and effort (spec 7.4): what the owner picks, and what
//! Claude Code reports it applies.

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, AgentModel, AgentsModelsParams, Bot, BotEffort, BotsSetAgentModelParams,
    BotsSetEffortParams, BotsSetModelParams, ModelEffort,
};
use serde_json::Value;
use tracing::{info, warn};

use super::bots::{active, changed, to_protocol};
use super::{ApiError, ApiResult};
use crate::claude_models;
use crate::state::Daemon;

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

/// The model id Claude Code reports, so the app can name the model a bot
/// really runs on, the plan's default included.
pub(crate) fn reported(daemon: &Daemon, bot: &BotId, model: &str) {
    let store = daemon.store();
    let Ok((crew, mut record)) = active(&store, bot) else {
        return;
    };
    if model.is_empty() || record.model_in_use.as_deref() == Some(model) {
        return;
    }
    if let Err(err) = store.set_model_in_use(bot, model) {
        warn!(bot = %bot, "could not save the model in use: {err}");
        return;
    }
    record.model_in_use = Some(model.to_owned());
    changed(daemon, &store, &crew, record);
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
/// restarts on it when nothing is in progress (spec 30).
pub fn set_agent_model(daemon: &Daemon, params: BotsSetAgentModelParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, mut record) = active(&store, &params.bot_id)?;
    if record.agent == AgentKind::Claude {
        return Err(ApiError::validation(
            "a Claude Code bot's model is set with bots.setModel",
        ));
    }
    let model = match params.model.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(id) => {
            let fine = id.len() <= 100
                && id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ':'));
            if !fine {
                return Err(ApiError::validation("model is not a model id"));
            }
            Some(id.to_owned())
        }
    };
    if record.agent_model == model {
        return Ok(to_protocol(daemon, &store, &crew, record));
    }
    record.agent_model = model;
    store.update_bot(&record)?;
    // What the agent reported belongs to the model it ran on.
    store.set_effort_default(&record.id, None)?;
    let bot = changed(daemon, &store, &crew, record);
    drop(store);
    info!(bot = %params.bot_id, "agent model changed");
    daemon.supervisor.launch_settings_changed(&params.bot_id);
    Ok(bot)
}

/// The models the agent offers, as it lists them. Kept for a while, for each
/// agent: asking takes seconds.
pub fn agent_models(daemon: &Daemon, params: AgentsModelsParams) -> ApiResult<Vec<AgentModel>> {
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    type Cached = Option<(Instant, Vec<AgentModel>)>;
    static CACHE: Mutex<[Cached; 2]> = Mutex::new([None, None]);
    let slot = match params.agent {
        AgentKind::Agy => 0,
        AgentKind::Codex => 1,
        AgentKind::Claude => {
            return Err(ApiError::validation(
                "Claude Code's models come from models.list",
            ));
        }
    };
    let mut cache = CACHE
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((at, models)) = cache[slot].as_ref()
        && at.elapsed() < Duration::from_secs(600)
    {
        return Ok(models.clone());
    }
    let agent = crate::agent::of(params.agent)
        .ok_or_else(|| ApiError::validation("that agent is not available"))?;
    let program = agent
        .locate(&daemon.supervisor.program_setting(params.agent), None)
        .map_err(|err| ApiError::Conflict(err.to_string()))?;
    let listed = match params.agent {
        AgentKind::Codex => crate::agent::codex_models(&program),
        _ => crate::agent::agy_models(&program),
    };
    let models =
        listed.map_err(|err| ApiError::Conflict(format!("could not list the models: {err}")))?;
    cache[slot] = Some((Instant::now(), models.clone()));
    Ok(models)
}
