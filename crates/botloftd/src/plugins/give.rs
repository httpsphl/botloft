//! Giving the owner's plugins (spec 41.3): to the agents the owner chose,
//! or to every agent, the ones made later included. Each agent whose plugins
//! changed starts again, in the same conversation, once nothing is under way.

use std::collections::BTreeMap;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    Plugin, PluginList, PluginSource, PluginsEveryoneParams, PluginsShareParams,
};
use tracing::info;

use super::files::Fit;
use super::found::Found;
use super::{chosen, copy, found, kept_fit, library, list, meta, names, plugin, refresh, valid};
use crate::service::bots::active;
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

/// `plugins.share`: the agents that may use the plugin, in place of those
/// before.
pub fn share(daemon: &Daemon, params: PluginsShareParams) -> ApiResult<Plugin> {
    let name = params.name.trim().to_owned();
    let source = source(daemon, &name)?;
    if !params.bot_ids.is_empty() {
        refuse_held(daemon, &name, source.as_ref())?;
    }
    let mut wanted: Vec<BotId> = Vec::new();
    {
        let store = daemon.store();
        for bot in params.bot_ids {
            active(&store, &bot)?;
            if !wanted.contains(&bot) {
                wanted.push(bot);
            }
        }
    }
    keep_copy(daemon, &name, source.as_ref())?;
    let before = uses(daemon)?;
    daemon.store().set_plugin_bots(&name, &wanted)?;
    restart_changed(daemon, &before)?;
    info!("the owner chose which agents use a plugin");
    let listed = list(daemon)?;
    let given = match listed.plugins.iter().find(|have| have.name == name) {
        Some(have) => have.clone(),
        // The original is gone and no agent has it any more: Botloft's
        // copy goes too, below.
        None => {
            let meta = meta::read(&library(daemon).join(&name), &name).unwrap_or_default();
            plugin(name, meta, PluginSource::Kept)
        }
    };
    tidy(daemon, &listed)?;
    Ok(given)
}

/// `plugins.everyone`: one plugin, or every plugin, for every agent, or not
/// any more. Taking it back leaves each agent with the
/// ones chosen for it.
pub fn everyone(daemon: &Daemon, params: PluginsEveryoneParams) -> ApiResult<PluginList> {
    let before = uses(daemon)?;
    match params.name {
        Some(name) => {
            let name = name.trim().to_owned();
            let source = source(daemon, &name)?;
            if params.on {
                refuse_held(daemon, &name, source.as_ref())?;
                keep_copy(daemon, &name, source.as_ref())?;
            }
            daemon.store().set_plugin_everyone(&name, params.on)?;
            info!(
                on = params.on,
                "the owner changed whether every agent uses a plugin"
            );
        }
        None => {
            daemon.store().set_all_plugins_everyone(params.on)?;
            info!(
                on = params.on,
                "the owner changed whether every agent uses every plugin"
            );
        }
    }
    restart_changed(daemon, &before)?;
    let listed = list(daemon)?;
    tidy(daemon, &listed)?;
    Ok(listed)
}

/// The owner's plugin `name`, when it is still there; an error when neither
/// it nor Botloft's copy is.
fn source(daemon: &Daemon, name: &str) -> ApiResult<Option<Found>> {
    let source = found(daemon).remove(name);
    if !valid(name) || (source.is_none() && !library(daemon).join(name).is_dir()) {
        return Err(ApiError::NotFound(format!("plugin {name}")));
    }
    Ok(source)
}

/// A plugin too big for a copy even without its packages, or that is only a
/// mod, cannot be given (spec 41.3, 41.4).
fn refuse_held(daemon: &Daemon, name: &str, source: Option<&Found>) -> ApiResult<()> {
    let fit = source.map_or_else(
        || kept_fit(&library(daemon).join(name), name),
        |found| found.fit,
    );
    let why = match fit {
        Fit::Whole | Fit::WithoutPackages => return Ok(()),
        Fit::TooBig => "too big to give: Botloft copies up to 5,000 files and 100 MB",
        Fit::OnlyMods => "only a mod, which runs in the owner's own Claude Code and in no agent",
    };
    Err(ApiError::Conflict(format!("the plugin {name} is {why}")))
}

/// Botloft's copy, which the agents get and which stays if the owner
/// removes the plugin.
fn keep_copy(daemon: &Daemon, name: &str, source: Option<&Found>) -> ApiResult<()> {
    if let Some(found) = source.filter(|found| found.fit.goes()) {
        let _copies = daemon.plugins.copies();
        refresh(daemon, name, found).map_err(ApiError::Workspace)?;
    }
    Ok(())
}

/// The plugins each agent uses now.
fn uses(daemon: &Daemon) -> ApiResult<BTreeMap<BotId, Vec<String>>> {
    let names = names(daemon, &found(daemon))?;
    let bots: Vec<BotId> = daemon
        .store()
        .bots(None, false)?
        .into_iter()
        .map(|bot| bot.id)
        .collect();
    let mut uses = BTreeMap::new();
    for bot in bots {
        let have = chosen(daemon, &bot, &names)?;
        uses.insert(bot, have);
    }
    Ok(uses)
}

/// Each agent whose plugins are not the ones it had starts again.
fn restart_changed(daemon: &Daemon, before: &BTreeMap<BotId, Vec<String>>) -> ApiResult<()> {
    for (bot, now) in uses(daemon)? {
        if before.get(&bot).is_some_and(|had| *had != now) {
            daemon.supervisor.launch_settings_changed(&bot);
        }
    }
    Ok(())
}

/// Botloft's copies of the plugins the owner no longer has on and no agent
/// uses any more go.
fn tidy(daemon: &Daemon, listed: &PluginList) -> ApiResult<()> {
    let _copies = daemon.plugins.copies();
    let Ok(entries) = std::fs::read_dir(library(daemon)) else {
        return Ok(());
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        // A folder with a dot is a copy being made.
        if valid(&name)
            && copy::is_ours(&path)
            && !listed.plugins.iter().any(|have| have.name == name)
        {
            std::fs::remove_dir_all(&path).map_err(ApiError::Workspace)?;
        }
    }
    Ok(())
}
