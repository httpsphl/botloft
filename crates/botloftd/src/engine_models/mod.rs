//! The models of the engines other than Claude Code (spec 53.8), Codex and
//! Antigravity: the list each program gives, kept on disk so a reading that
//! fails leaves the last one, the model each agent stays on until the owner
//! moves it, and the daily update of Codex.

mod codex;
mod held;

pub(crate) use codex::is_updatable;
pub(crate) use held::{answer, hold, launch_effort, launch_model, news, passed_over};

use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use botloft_core::protocol::{AgentKind, AgentModel, AgentsModelsParams, EngineModels as Listed};
use serde::{Deserialize, Serialize};
use tokio::time::Instant;
use tracing::{debug, info, warn};

use crate::engines_on::has_agents;
use crate::kept::{KeptFile, is_old, lock, stamp};
use crate::self_update::Wait;
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

const ENGINES: [AgentKind; 2] = [AgentKind::Codex, AgentKind::Agy];

/// How often the loop looks at what is due.
const TICK: Duration = Duration::from_secs(60);
/// A list is read again when it is this old, sooner when someone opens it,
/// and at once when the program changed.
const STALE_MS: i64 = 6 * 60 * 60_000;
const STALE_SEEN_MS: i64 = 10 * 60_000;
/// The wait after a reading that did not work, and the one of whoever opens
/// the list: they may just have signed in.
const RETRY: Duration = Duration::from_secs(10 * 60);
const RETRY_SEEN: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct EngineModels {
    codex: Engine,
    agy: Engine,
}

#[derive(Default)]
struct Engine {
    kept: KeptFile<Kept>,
    /// The last reading, when it failed. Held during one, so there is only
    /// one at a time.
    failed: Mutex<Option<Failure>>,
}

struct Failure {
    at: Instant,
    program: String,
    said: String,
}

/// What stays on disk between daemons.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Kept {
    models: Vec<AgentModel>,
    checked_at: Option<i64>,
    /// Which program gave the list; another one is asked again.
    program: Option<String>,
    /// When Botloft last ran the program's own update, and why it failed.
    updated_at: Option<i64>,
    update_error: Option<String>,
}

/// The engine of `kind` and its file. `None` for Claude Code, whose models
/// are in `claude_models`.
fn engine(daemon: &Daemon, kind: AgentKind) -> Option<(&Engine, PathBuf)> {
    let engine = match kind {
        AgentKind::Claude => return None,
        AgentKind::Codex => &daemon.engine_models.codex,
        AgentKind::Agy => &daemon.engine_models.agy,
    };
    let file = format!("{}.json", kind.as_str());
    Some((engine, daemon.paths.home.join("models").join(file)))
}

/// Safe to call with the store locked: nothing here locks it.
fn kept(daemon: &Daemon, kind: AgentKind) -> Kept {
    engine(daemon, kind).map_or_else(Kept::default, |(engine, file)| engine.kept.get(&file))
}

fn change(daemon: &Daemon, kind: AgentKind, change: impl FnOnce(&mut Kept)) {
    if let Some((engine, file)) = engine(daemon, kind) {
        engine.kept.change(&file, change);
    }
}

/// The models the last reading found; empty before the first.
fn known(daemon: &Daemon, kind: AgentKind) -> Vec<AgentModel> {
    kept(daemon, kind).models
}

/// The lists as last read, for the apps: nothing runs for it.
pub(crate) fn lists_now(daemon: &Daemon) -> Vec<Listed> {
    let lists = ENGINES.map(|agent| Listed {
        agent,
        models: known(daemon, agent),
    });
    let read = |list: &Listed| !list.models.is_empty();
    lists.into_iter().filter(read).collect()
}

/// Why Codex could not be updated the last time Botloft tried.
pub(crate) fn codex_update_error(daemon: &Daemon) -> Option<String> {
    kept(daemon, AgentKind::Codex).update_error
}

/// `agents.models`: the list as last read, read again first when it is no
/// longer fresh, which takes a few seconds. When that fails the last one
/// stands, and only an engine that was never read is an error.
pub fn list(daemon: &Daemon, params: AgentsModelsParams) -> ApiResult<Vec<AgentModel>> {
    if params.agent == AgentKind::Claude {
        return Err(ApiError::validation(
            "Claude Code's models come from models.list",
        ));
    }
    let read = refresh(daemon, params.agent, STALE_SEEN_MS, RETRY_SEEN);
    let models = known(daemon, params.agent);
    match read {
        Err(err) if models.is_empty() => Err(ApiError::Conflict(format!(
            "could not list the models: {err}"
        ))),
        _ => Ok(models),
    }
}

/// Reads the list of `kind` again when it is `fresh` ms old or another
/// program is there. A reading that failed is not repeated for `rest`.
fn refresh(daemon: &Daemon, kind: AgentKind, fresh: i64, rest: Duration) -> io::Result<()> {
    let Some((engine, _)) = engine(daemon, kind) else {
        return Ok(());
    };
    let mut failed = lock(&engine.failed);
    let program = locate(daemon, kind)?;
    let build = stamp(&program);
    let kept = kept(daemon, kind);
    if kept.program.as_ref() == Some(&build)
        && !is_old(kept.checked_at, daemon.clock.now_ms(), fresh)
    {
        return Ok(());
    }
    if let Some(last) = failed.as_ref()
        && last.program == build
        && last.at.elapsed() < rest
    {
        return Err(io::Error::other(last.said.clone()));
    }
    match read(kind, &program) {
        Ok(models) => {
            *failed = None;
            learned(daemon, kind, models);
            change(daemon, kind, |kept| kept.program = Some(build));
            Ok(())
        }
        Err(err) => {
            debug!(engine = kind.as_str(), "the list of models stays: {err}");
            *failed = Some(Failure {
                at: Instant::now(),
                program: build,
                said: err.to_string(),
            });
            Err(err)
        }
    }
}

fn locate(daemon: &Daemon, kind: AgentKind) -> io::Result<PathBuf> {
    crate::agent::of(kind)
        .ok_or_else(|| io::Error::other("that engine is not available"))?
        .locate(&daemon.supervisor.program_setting(kind), None)
}

/// Asks the program at `program`. An answer without any model is an error:
/// the last list stays.
fn read(kind: AgentKind, program: &Path) -> io::Result<Vec<AgentModel>> {
    let models = match kind {
        AgentKind::Codex => crate::agent::codex_models(program)?,
        AgentKind::Agy => crate::agent::agy_models(program)?,
        AgentKind::Claude => Vec::new(),
    };
    if models.is_empty() {
        return Err(io::Error::other("it listed no models"));
    }
    Ok(models)
}

/// An engine gave its list: it is kept, an agent on the engine's default is
/// held at the model it runs on, and the apps hear when something changed.
pub fn learned(daemon: &Daemon, kind: AgentKind, models: Vec<AgentModel>) {
    let changed = known(daemon, kind) != models;
    let (now, count) = (daemon.clock.now_ms(), models.len());
    change(daemon, kind, |kept| {
        kept.models = models;
        kept.checked_at = Some(now);
    });
    let adopted = held::adopt(daemon, kind);
    if changed {
        info!(engine = kind.as_str(), models = count, "the models changed");
    }
    if changed || adopted {
        crate::claude_models::tell(daemon);
    }
}

/// Keeps the lists and Codex itself up to date, for the daemon's life.
pub async fn run(daemon: Arc<Daemon>) {
    let mut wait = Wait::default();
    loop {
        tokio::time::sleep(TICK).await;
        let ticking = Arc::clone(&daemon);
        // The programs answer in seconds, and an update takes minutes.
        let ticked = tokio::task::spawn_blocking(move || {
            tick(&ticking, &mut wait);
            wait
        });
        wait = ticked.await.unwrap_or_else(|err| {
            warn!("the look at the engines' models crashed: {err}");
            Wait::default()
        });
    }
}

fn tick(daemon: &Daemon, wait: &mut Wait) {
    for kind in ENGINES {
        // One nobody uses is left alone.
        if !has_agents(daemon, kind) {
            continue;
        }
        if kind == AgentKind::Codex {
            codex::update_when_due(daemon, wait);
        }
        // What failed is in the log, and the last list stands.
        let _ = refresh(daemon, kind, STALE_MS, RETRY);
    }
}
