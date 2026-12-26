//! The owner's Claude Code plugins in the agents (spec 41): the plugins on
//! in the owner's Claude Code, which agents may use each one (chosen one by
//! one, or every agent), and the copy each agent loads from its own folder:
//! with `--plugin-dir` on Claude Code, and the way each of the other engines
//! takes it (spec 41.10).

mod adapt;
mod copy;
mod files;
mod found;
mod give;
mod helpers;
mod loaded;
mod meta;
mod mods;
mod parts;

pub use give::{everyone, share};
pub use helpers::CodexHelper;
pub use loaded::Loaded;
pub(crate) use loaded::{on_path, skills_in};

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use botloft_core::ids::BotId;
use botloft_core::protocol::{AgentKind, Plugin, PluginList, PluginSource};
use serde_json::Value;
use tracing::warn;

use crate::seat::Seat;
use crate::service::ApiResult;
use crate::state::Daemon;
use files::Fit;
use found::Found;
use meta::Meta;

/// Where the owner's Claude Code keeps its plugins and settings, and the
/// lock on Botloft's copies, which agents starting together share.
#[derive(Default)]
pub struct Plugins {
    root: Mutex<Option<PathBuf>>,
    copies: Mutex<()>,
}

impl Plugins {
    /// Looks for the owner's plugins in `claude`, a folder laid out like
    /// `~/.claude`, instead of the owner's own.
    pub fn use_root(&self, claude: PathBuf) {
        *self.root.lock().unwrap_or_else(|p| p.into_inner()) = Some(claude);
    }

    fn root(&self) -> Option<PathBuf> {
        let set = self.root.lock().unwrap_or_else(|p| p.into_inner()).clone();
        set.or_else(|| crate::platform::agents_home().map(|home| home.join(".claude")))
    }

    fn copies(&self) -> MutexGuard<'_, ()> {
        self.copies.lock().unwrap_or_else(|p| p.into_inner())
    }
}

/// Where the engines have the plugins in an agent's own folder.
fn folders(workspace: &Path) -> [PathBuf; 2] {
    [".claude", ".agents"].map(|dir| workspace.join(dir).join("plugins"))
}

/// The one of `agent`: Codex and Antigravity share theirs.
fn folder(workspace: &Path, agent: AgentKind) -> PathBuf {
    let [claude, others] = folders(workspace);
    match agent {
        AgentKind::Claude => claude,
        AgentKind::Codex | AgentKind::Agy => others,
    }
}

/// A name Botloft accepts as a plugin's: what Claude Code would load, and
/// safe to join to a path.
fn valid(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && !name.starts_with('.')
        && name
            .chars()
            .all(|ch| ch.is_alphanumeric() || matches!(ch, '-' | '_' | '.'))
}

fn found(daemon: &Daemon) -> BTreeMap<String, Found> {
    daemon
        .plugins
        .root()
        .map(|claude| found::found(&claude))
        .unwrap_or_default()
}

/// Botloft's own copies of the plugins it gave (spec 41.3).
fn library(daemon: &Daemon) -> PathBuf {
    daemon.paths.home.join("plugins")
}

/// How much goes to the agents of a plugin only Botloft's copy, in `dir`,
/// is left of.
fn kept_fit(dir: &Path, name: &str) -> Fit {
    if mods::only(dir, name) {
        Fit::OnlyMods
    } else if copy::is_without_packages(dir) {
        Fit::WithoutPackages
    } else {
        Fit::Whole
    }
}

/// The plugins an agent can get, by name: the owner's that can be given,
/// and the ones only Botloft's copy is left of that an agent still has.
fn names(daemon: &Daemon, found: &BTreeMap<String, Found>) -> botloft_store::Result<Vec<String>> {
    let (given, everyone) = {
        let store = daemon.store();
        (store.given_plugins()?, store.everyone_plugins()?)
    };
    let mut names: Vec<String> = found
        .iter()
        .filter(|(_, found)| found.fit.goes())
        .map(|(name, _)| name.clone())
        .collect();
    for name in given.into_iter().chain(everyone) {
        let kept = library(daemon).join(&name);
        if !found.contains_key(&name)
            && !names.contains(&name)
            && valid(&name)
            && kept.is_dir()
            && kept_fit(&kept, &name).goes()
        {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

/// The plugins an agent uses, out of `names` (spec 41.3):
/// the ones chosen for it, the ones for every agent, and all of them when
/// the owner gave every plugin to every agent.
fn chosen(daemon: &Daemon, bot: &BotId, names: &[String]) -> botloft_store::Result<Vec<String>> {
    let store = daemon.store();
    if store.all_plugins_everyone()? {
        return Ok(names.to_vec());
    }
    let mut chosen = store.bot_plugins(bot)?;
    chosen.extend(store.everyone_plugins()?);
    chosen.retain(|name| names.contains(name));
    chosen.sort();
    chosen.dedup();
    Ok(chosen)
}

fn plugin(name: String, meta: Meta, source: PluginSource) -> Plugin {
    Plugin {
        name,
        description: meta.description,
        version: meta.version,
        source,
        skills: meta.skills,
        agents: meta.agents,
        hooks: meta.hooks,
        language_servers: meta.language_servers,
        mcp_servers: meta.mcp_servers,
        programs: meta.programs,
        needs_settings: meta.needs_settings,
        bot_ids: Vec::new(),
        everyone: false,
        without_packages: false,
        too_big: false,
        mods: false,
        only_mods: false,
    }
}

/// `plugins.list`: the plugins on in the owner's Claude Code, and the ones
/// only Botloft's copy is left of that an agent still has.
pub fn list(daemon: &Daemon) -> ApiResult<PluginList> {
    let found = found(daemon);
    let mut names = names(daemon, &found)?;
    // The others are listed, so the owner sees why, and given to no one.
    names.extend(
        found
            .iter()
            .filter(|(_, found)| !found.fit.goes())
            .map(|(name, _)| name.clone()),
    );
    names.sort();
    let store = daemon.store();
    let all = store.all_plugins_everyone()?;
    let everyone = store.everyone_plugins()?;
    let bots = store.bots(None, false)?;
    let bots: Vec<BotId> = bots.into_iter().map(|bot| bot.id).collect();
    let mut plugins = Vec::new();
    for name in names {
        let (dir, source, fit) = match found.get(&name) {
            Some(found) => (found.dir.clone(), found.source, found.fit),
            None => {
                let kept = library(daemon).join(&name);
                let fit = kept_fit(&kept, &name);
                (kept, PluginSource::Kept, fit)
            }
        };
        let Some(meta) = meta::read(&dir, &name) else {
            continue;
        };
        let for_everyone = everyone.contains(&name);
        let bot_ids = if !fit.goes() {
            Vec::new()
        } else if all || for_everyone {
            bots.clone()
        } else {
            store
                .plugin_bots(&name)?
                .into_iter()
                .filter(|bot| bots.contains(bot))
                .collect()
        };
        plugins.push(Plugin {
            bot_ids,
            everyone: for_everyone,
            without_packages: fit == Fit::WithoutPackages,
            too_big: fit == Fit::TooBig,
            mods: mods::brings(&dir),
            only_mods: fit == Fit::OnlyMods,
            ..plugin(name, meta, source)
        });
    }
    Ok(PluginList {
        plugins,
        everyone: all,
    })
}

/// What each skill and command of `plugins` says it does, by the name the
/// owner calls it with (`plugin:name`).
pub(crate) fn descriptions(daemon: &Daemon, plugins: &[String]) -> BTreeMap<String, String> {
    if plugins.is_empty() {
        return BTreeMap::new();
    }
    let found = found(daemon);
    let of = |name: &String| {
        let dir = found
            .get(name)
            .map_or_else(|| library(daemon).join(name), |found| found.dir.clone());
        meta::descriptions(&dir, name)
    };
    plugins.iter().flat_map(of).collect()
}

/// Botloft's copy of the plugin `name`, made again when the owner's changed.
fn refresh(daemon: &Daemon, name: &str, found: &Found) -> io::Result<()> {
    std::fs::create_dir_all(library(daemon))?;
    let packages = found.fit != Fit::WithoutPackages;
    copy::copy_plugin(&found.dir, &library(daemon).join(name), packages)
}

/// Writes the agent's plugins before it starts (spec 41.3): Botloft's copy
/// of each one it has, fresh from the owner's Claude Code when the plugin
/// is still there, where its engine has them. Answers what it loads of
/// them.
pub(crate) fn launch(
    daemon: &Daemon,
    bot: &BotId,
    agent: AgentKind,
    workspace: &Path,
) -> io::Result<Loaded> {
    let _copies = daemon.plugins.copies();
    let found = found(daemon);
    let chosen = names(daemon, &found)
        .and_then(|names| chosen(daemon, bot, &names))
        .map_err(io::Error::other)?;
    for name in &chosen {
        if let Some(found) = found.get(name)
            && let Err(err) = refresh(daemon, name, found)
        {
            warn!(bot = %bot, "could not copy a plugin again: {err}");
        }
    }
    let copies = copy::sync(&library(daemon), workspace, agent, &chosen)?;
    Ok(loaded::read(copies, agent))
}

/// The plugins Claude Code could not load, from its `system/init` (spec
/// 41.4): their names and what kind of error, never more.
pub(crate) fn not_loaded(bot: &Seat, init: &Value) {
    for error in init["plugin_errors"].as_array().into_iter().flatten() {
        let plugin = error["plugin"].as_str().unwrap_or_default();
        let kind = error["type"].as_str().unwrap_or_default();
        warn!(bot = %bot, plugin, kind, "a plugin did not load");
    }
}
