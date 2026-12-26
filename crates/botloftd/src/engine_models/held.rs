//! The model each Codex or Antigravity agent is on, and the news of a newer
//! one of the same family (spec 53.8). The owner picks an exact id, or the
//! engine's own default, where the agent stays on the model it first ran on.

use std::collections::HashSet;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    AgentKind, AgentModel, BotEffort, ModelNews, ModelNewsBot, ModelsAnswerParams, model_line,
};
use botloft_store::{BotRecord, Store};
use tracing::{info, warn};

use super::known;
use crate::service::ApiResult;
use crate::service::bots::changed;
use crate::state::Daemon;

/// The newest model of the family `id` is of, when it is later than `id`.
fn newer<'a>(models: &'a [AgentModel], id: &str) -> Option<&'a AgentModel> {
    let (family, version) = model_line(id)?;
    let mut newest = (None, version);
    for model in models {
        if let Some((of, at)) = model_line(&model.id)
            && of == family
            && at > newest.1
        {
            newest = (Some(model), at);
        }
    }
    newest.0
}

fn lists(models: &[AgentModel], id: &str) -> bool {
    models.iter().any(|model| model.id == id)
}

/// The model a bot starts with: the owner's choice, or the one it is held
/// at. `None` is the engine's default: before the first list, or when the
/// engine no longer has the one it was held at.
pub(crate) fn launch_model(daemon: &Daemon, bot: &BotRecord) -> Option<String> {
    if bot.agent == AgentKind::Claude {
        return None;
    }
    if bot.agent_model.is_some() {
        return bot.agent_model.clone();
    }
    let held = bot.model_version.as_deref()?;
    let models = known(daemon, bot.agent);
    (models.is_empty() || lists(&models, held)).then(|| held.to_owned())
}

/// The effort `bot` starts with on `model`: the one it is on, or the nearest
/// below that this model takes. An agent brings its effort from another
/// engine or model, and Codex refuses one the model does not have.
pub(crate) fn launch_effort(daemon: &Daemon, bot: &BotRecord, model: Option<&str>) -> BotEffort {
    let models = known(daemon, bot.agent);
    let on = models
        .iter()
        .find(|listed| Some(listed.id.as_str()) == model);
    on.map_or(bot.effort, |on| bot.effort.nearest_of(&on.efforts))
}

/// The engine said which model `bot` runs on. One on the engine's default
/// stays on it from now on, whatever the default becomes. Returns whether
/// `bot` changed; the caller saves it.
pub(crate) fn hold(daemon: &Daemon, bot: &mut BotRecord, model: &str) -> bool {
    if bot.agent == AgentKind::Claude || bot.agent_model.is_some() {
        return false;
    }
    let models = known(daemon, bot.agent);
    let stays = |held: &str| held == model || lists(&models, held);
    if !lists(&models, model) || bot.model_version.as_deref().is_some_and(stays) {
        return false;
    }
    bot.model_version = Some(model.to_owned());
    // The engine had a later one and did not make it the default.
    bot.model_declined = newer(&models, model).map(|model| model.id.clone());
    true
}

/// The later model that was on the list when the owner picked `model`: they
/// saw it there, so it is no news.
pub(crate) fn passed_over(daemon: &Daemon, kind: AgentKind, model: &str) -> Option<String> {
    newer(&known(daemon, kind), model).map(|model| model.id.clone())
}

/// Holds every agent on the default of `kind` that has no model yet at the
/// one it last ran on. Returns whether any was.
pub(super) fn adopt(daemon: &Daemon, kind: AgentKind) -> bool {
    let models = known(daemon, kind);
    let store = daemon.store();
    let adopted = (|| -> ApiResult<bool> {
        let mut any = false;
        for crew in store.crews(true)? {
            for mut bot in store.bots(Some(&crew.id), true)? {
                if bot.agent != kind || bot.agent_model.is_some() || bot.model_version.is_some() {
                    continue;
                }
                let Some(used) = bot.model_in_use.clone().filter(|id| lists(&models, id)) else {
                    continue;
                };
                bot.model_version = Some(used);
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

/// The models some agents could move to and the owner has not answered
/// about, each with its agents.
pub(crate) fn news(daemon: &Daemon, store: &Store) -> ApiResult<Vec<ModelNews>> {
    let mut news: Vec<ModelNews> = Vec::new();
    let crews: HashSet<CrewId> = store
        .crews(false)?
        .into_iter()
        .map(|crew| crew.id)
        .collect();
    let bots = store.bots(None, false)?;
    for agent in super::ENGINES {
        let models = known(daemon, agent);
        let on_it = bots
            .iter()
            .filter(|bot| bot.agent == agent && crews.contains(&bot.crew_id));
        for bot in on_it {
            let Some(from) = bot.agent_model.as_ref().or(bot.model_version.as_ref()) else {
                continue;
            };
            let Some(to) = newer(&models, from) else {
                continue;
            };
            if bot.model_declined.as_ref() == Some(&to.id) {
                continue;
            }
            let bot = ModelNewsBot {
                bot_id: bot.id.clone(),
                from: from.clone(),
                from_name: models
                    .iter()
                    .find(|model| model.id == *from)
                    .map(|model| model.name.clone()),
            };
            match news
                .iter_mut()
                .find(|each| each.agent == agent && each.id == to.id)
            {
                Some(each) => each.bots.push(bot),
                None => news.push(ModelNews {
                    agent,
                    id: to.id.clone(),
                    name: Some(to.name.clone()),
                    newer: true,
                    bots: vec![bot],
                }),
            }
        }
    }
    Ok(news)
}

/// The owner's answer about a new model of an engine: the chosen agents take
/// it, and the others are not asked about it again. Returns the ones to
/// start again on it.
pub(crate) fn answer(daemon: &Daemon, params: &ModelsAnswerParams) -> ApiResult<Vec<BotId>> {
    let mut moved: Vec<BotId> = Vec::new();
    let store = daemon.store();
    let asked = news(daemon, &store)?
        .into_iter()
        .find(|each| each.agent == params.agent && each.id == params.id);
    // Answered by another screen already: nothing left to do.
    for each in asked.into_iter().flat_map(|news| news.bots) {
        let (crew, mut bot) = crate::service::bots::active(&store, &each.bot_id)?;
        if !params.bot_ids.contains(&bot.id) {
            bot.model_declined = Some(params.id.clone());
            store.update_bot(&bot)?;
            continue;
        }
        // One on the default is still on it, held at the new model.
        let place = match bot.agent_model {
            Some(_) => &mut bot.agent_model,
            None => &mut bot.model_version,
        };
        *place = Some(params.id.clone());
        bot.model_declined = None;
        store.update_bot(&bot)?;
        // The effort a model uses by itself is that model's.
        store.set_effort_default(&bot.id, None)?;
        bot.effort_default = None;
        moved.push(bot.id.clone());
        changed(daemon, &store, &crew, bot);
    }
    info!(
        engine = params.agent.as_str(),
        model = params.id,
        moved = moved.len(),
        "a new model was answered"
    );
    Ok(moved)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn listed(ids: &[&str]) -> Vec<AgentModel> {
        ids.iter()
            .map(|id| AgentModel {
                id: (*id).to_owned(),
                name: (*id).to_uppercase(),
                ..AgentModel::default()
            })
            .collect()
    }

    #[test]
    fn the_newest_of_the_same_family_is_the_one_to_tell() {
        // What `codex` 0.178.0 listed on 2026-12-21.
        let models = listed(&[
            "gpt-6.3-astra",
            "gpt-6.2-sol",
            "gpt-6.1-sol",
            "gpt-6.1-terra",
            "gpt-6-sol",
            "gpt-5.6-sol",
            "gpt-5.6-luna",
            "gpt-5.5",
        ]);
        let newer = |id: &str| newer(&models, id).map(|model| model.id.as_str());
        assert_eq!(newer("gpt-5.6-sol"), Some("gpt-6.2-sol"));
        assert_eq!(newer("gpt-6.1-sol"), Some("gpt-6.2-sol"));
        assert_eq!(newer("gpt-6.2-sol"), None, "it is the newest");
        assert_eq!(newer("gpt-5.6-luna"), None, "the only one");
        assert_eq!(newer("gpt-5.5"), None, "a family of its own");
        assert_eq!(newer("gpt-5.6-terra"), Some("gpt-6.1-terra"), "gone");
        assert_eq!(newer("my-own-model"), None);
        let agy = listed(&["gemini-3.9-flash-low", "gemini-3.9-flash-high"]);
        let to = super::newer(&agy, "gemini-3.8-flash-high").expect("newer");
        assert_eq!(to.id, "gemini-3.9-flash-high", "the effort it has");
    }
}
