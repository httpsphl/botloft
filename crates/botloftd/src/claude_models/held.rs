//! The version each agent is held at (spec 53.4) and the news of a newer
//! one (spec 53.5). A choice such as "opus" is Claude Code's name for the
//! newest of a family: Botloft starts the agent on the version it stood for
//! when it was chosen, and only the owner moves it.

use std::collections::HashSet;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, BotModel, ClaudeModel, ClaudeModels, ModelNews, ModelNewsBot, ModelsAnswerParams,
    family_version,
};
use botloft_store::{BotRecord, Store};
use tracing::{info, warn};

use super::{known, view};
use crate::service::bots::changed;
use crate::service::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

/// The version `choice` runs on today. `None` when it is a version itself,
/// or when the list does not say.
pub(crate) fn stands_for(daemon: &Daemon, choice: &BotModel) -> Option<String> {
    version_of(&known(daemon), choice)
}

fn version_of(models: &[ClaudeModel], choice: &BotModel) -> Option<String> {
    // The owner chose that version, whatever comes after it.
    if matches!(choice, BotModel::Named(_)) {
        return None;
    }
    let id = models
        .iter()
        .find(|model| model.value == *choice)?
        .id
        .as_deref()?;
    usable(id)
}

/// `id` when Claude Code's `--model` can take it.
fn usable(id: &str) -> Option<String> {
    id.parse::<BotModel>().ok()?;
    Some(id.to_owned())
}

/// The `--model` a bot starts with: the version it is held at. Without one,
/// before the first list of models, what it chose, and nothing for the
/// plan's default.
pub(crate) fn launch_model(bot: &BotRecord) -> Option<&str> {
    bot.model_version
        .as_deref()
        .or_else(|| bot.model.cli_value())
}

/// Holds every agent that has no version yet at the one it runs on, so the
/// first list of models moves nobody. Returns whether any was.
pub(super) fn adopt(daemon: &Daemon, models: &[ClaudeModel]) -> bool {
    let store = daemon.store();
    let adopted = (|| -> ApiResult<bool> {
        let mut any = false;
        for crew in store.crews(true)? {
            for mut bot in store.bots(Some(&crew.id), true)? {
                if bot.agent != AgentKind::Claude || bot.model_version.is_some() {
                    continue;
                }
                let Some(today) = version_of(models, &bot.model) else {
                    continue;
                };
                bot.model_version = Some(running(&bot, &today).unwrap_or(today));
                store.update_bot(&bot)?;
                any = true;
                if bot.archived_at.is_none() {
                    changed(daemon, &store, &crew, bot);
                }
            }
        }
        Ok(any)
    })();
    adopted.unwrap_or_else(|err| {
        warn!("could not hold the agents at their models: {err}");
        false
    })
}

/// The version `bot` last ran on, when it was on the choice it has now: its
/// report may be from before the owner chose another model.
fn running(bot: &BotRecord, today: &str) -> Option<String> {
    let used = bot.model_in_use.as_deref()?;
    let family = |id| family_version(id).map(|(family, ..)| family);
    // The plan's default may have become another family since. A new choice
    // forgets the effort its model had, so one that is known is of this one.
    let same = family(used).is_some_and(|used| family(today) == Some(used))
        || (bot.model == BotModel::Default && bot.effort_default.is_some());
    usable(used).filter(|_| same)
}

/// The versions some agents could move to and the owner has not answered
/// about, each with its agents.
pub(super) fn news(store: &Store, models: &[ClaudeModel]) -> ApiResult<Vec<ModelNews>> {
    let mut news: Vec<ModelNews> = Vec::new();
    let crews: HashSet<CrewId> = store
        .crews(false)?
        .into_iter()
        .map(|crew| crew.id)
        .collect();
    for bot in store.bots(None, false)? {
        if bot.agent != AgentKind::Claude || !crews.contains(&bot.crew_id) {
            continue;
        }
        let Some((from, id)) = bot.model_version.zip(version_of(models, &bot.model)) else {
            continue;
        };
        if from == id || bot.model_declined.as_ref() == Some(&id) {
            continue;
        }
        let newer = match (family_version(&from), family_version(&id)) {
            (Some((was, a, b)), Some((is, c, d))) if was == is => {
                if (c, d) <= (a, b) {
                    continue;
                }
                true
            }
            _ => false,
        };
        let bot = ModelNewsBot {
            bot_id: bot.id,
            from,
            from_name: None,
        };
        match news.iter_mut().find(|each| each.id == id) {
            Some(each) => {
                each.newer |= newer;
                each.bots.push(bot);
            }
            None => news.push(ModelNews {
                agent: AgentKind::Claude,
                id,
                name: None,
                newer,
                bots: vec![bot],
            }),
        }
    }
    Ok(news)
}

/// `models.answer`: moves the chosen agents to the new version, each when
/// nothing is in progress, and leaves the others where they are.
pub fn answer(daemon: &Daemon, params: ModelsAnswerParams) -> ApiResult<ClaudeModels> {
    let moved = match params.agent {
        AgentKind::Claude => move_to(daemon, &params)?,
        AgentKind::Codex | AgentKind::Agy => crate::engine_models::answer(daemon, &params)?,
    };
    for bot in &moved {
        daemon.supervisor.launch_settings_changed(bot);
    }
    let now = view(daemon)?;
    daemon.emit(Event::ModelsChanged(now.clone()));
    Ok(now)
}

/// Holds the chosen Claude agents at the new version. Returns the ones to
/// start again on it.
fn move_to(daemon: &Daemon, params: &ModelsAnswerParams) -> ApiResult<Vec<BotId>> {
    let models = known(daemon);
    let mut moved: Vec<BotId> = Vec::new();
    let store = daemon.store();
    let asked = news(&store, &models)?
        .into_iter()
        .find(|each| each.id == params.id);
    // Answered by another screen already: nothing left to do.
    for each in asked.into_iter().flat_map(|news| news.bots) {
        let (crew, mut bot) = crate::service::bots::active(&store, &each.bot_id)?;
        if !params.bot_ids.contains(&bot.id) {
            bot.model_declined = Some(params.id.clone());
            store.update_bot(&bot)?;
            continue;
        }
        bot.model_version = Some(params.id.clone());
        bot.model_declined = None;
        store.update_bot(&bot)?;
        // The effort a model uses by itself is that model's.
        store.set_effort_default(&bot.id, None)?;
        bot.effort_default = None;
        moved.push(bot.id.clone());
        changed(daemon, &store, &crew, bot);
    }
    info!(
        model = params.id,
        moved = moved.len(),
        "a new model was answered"
    );
    Ok(moved)
}

/// The model an agent named in a tool's argument (spec 53.3): a family's
/// name, a version Claude Code lists, or the name it shows ("Opus 5.6").
/// The error says what there is.
pub fn choose(daemon: &Daemon, name: &str) -> ApiResult<BotModel> {
    let models = known(daemon);
    let name = name.trim();
    let given = name.parse::<BotModel>().ok().filter(|given| {
        !matches!(given, BotModel::Named(_))
            || models
                .iter()
                .any(|model| model.value == *given || model.id.as_deref() == Some(name))
    });
    let shown = || {
        let model = models
            .iter()
            .find(|model| model.name.eq_ignore_ascii_case(name))?;
        Some(model.value.clone())
    };
    given.or_else(shown).ok_or_else(|| {
        let mut names: Vec<&str> = models.iter().map(|model| model.value.as_str()).collect();
        if names.is_empty() {
            names = vec!["default", "fable", "opus", "sonnet", "haiku"];
        }
        ApiError::validation(format!(
            "no model is called {name:?}; the models are: {}",
            names.join(", ")
        ))
    })
}
