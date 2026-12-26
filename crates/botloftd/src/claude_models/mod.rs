//! The Claude models the agents can run on (spec 53): the list Claude Code
//! gives for the owner's account, kept on disk so a look that fails leaves
//! the last one, the version each agent stays on until the owner moves it,
//! and the daily update of Claude Code, which brings the new ones.

mod discover;
mod held;
mod update;

pub use held::{answer, choose};
pub(crate) use held::{launch_model, stands_for};

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{AgentKind, ClaudeModel, ClaudeModels};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;
use tokio::time::Instant;
use tracing::{debug, info, warn};

use crate::kept::{KeptFile, is_old, stamp};
use crate::platform;
use crate::self_update::Wait;
use crate::service::ApiResult;
use crate::state::{Daemon, Event};

/// How often the loop looks at what is due.
const TICK: Duration = Duration::from_secs(60);
/// The list is read again when it is this old, sooner when someone looks at
/// it, and at once when Claude Code changed.
const STALE_MS: i64 = 6 * 60 * 60_000;
const STALE_SEEN_MS: i64 = 10 * 60_000;
/// The wait after a look that did not work.
const RETRY: Duration = Duration::from_secs(10 * 60);

#[derive(Default)]
pub struct Models {
    kept: KeptFile<Kept>,
    /// Someone opened a list of models: look again if it is time.
    wanted: Notify,
}

/// What stays on disk between daemons.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Kept {
    models: Vec<ClaudeModel>,
    checked_at: Option<i64>,
    /// Which program gave the list; another one is asked again.
    program: Option<String>,
    /// When Botloft last ran Claude Code's update, and why it failed.
    updated_at: Option<i64>,
    update_error: Option<String>,
}

fn file(daemon: &Daemon) -> PathBuf {
    daemon.paths.home.join("models").join("known.json")
}

/// The list as last read, by this daemon or an earlier one. Safe to call
/// with the store locked: nothing here locks it.
fn kept(daemon: &Daemon) -> Kept {
    daemon.models.kept.get(&file(daemon))
}

fn change(daemon: &Daemon, change: impl FnOnce(&mut Kept)) {
    daemon.models.kept.change(&file(daemon), change);
}

/// The models the last reading found; empty before the first.
pub(crate) fn known(daemon: &Daemon) -> Vec<ClaudeModel> {
    kept(daemon).models
}

/// `models.list`: the list as last read. Answers at once; a list that is no
/// longer fresh is read again behind it, and `models.changed` tells.
pub fn list(daemon: &Daemon) -> ApiResult<ClaudeModels> {
    daemon.models.wanted.notify_one();
    view(daemon)
}

fn view(daemon: &Daemon) -> ApiResult<ClaudeModels> {
    let kept = kept(daemon);
    let news = {
        let store = daemon.store();
        let mut news = held::news(&store, &kept.models)?;
        news.extend(crate::engine_models::news(daemon, &store)?);
        news
    };
    Ok(ClaudeModels {
        models: kept.models,
        checked_at: kept.checked_at,
        news,
        update_error: kept.update_error,
        codex_update_error: crate::engine_models::codex_update_error(daemon),
        engines: crate::engine_models::lists_now(daemon),
    })
}

/// Tells the apps the list and the news as they are now.
pub(crate) fn tell(daemon: &Daemon) {
    match view(daemon) {
        Ok(models) => daemon.emit(Event::ModelsChanged(models)),
        Err(err) => warn!("could not tell the models: {err}"),
    }
}

/// Claude Code gave its list: it is kept, an agent with no version yet gets
/// the one it runs on (spec 53.4), and the apps hear when it is another.
pub fn learned(daemon: &Daemon, models: Vec<ClaudeModel>) {
    let before = known(daemon);
    let now = daemon.clock.now_ms();
    let changed = before != models;
    change(daemon, |kept| {
        kept.models = models;
        kept.checked_at = Some(now);
    });
    let adopted = held::adopt(daemon, &known(daemon));
    if changed {
        info!(models = known(daemon).len(), "the Claude models changed");
    }
    if changed || adopted {
        tell(daemon);
    }
}

/// The environment Claude Code gets, as an agent's but for its own keys.
pub(crate) fn environment() -> io::Result<Vec<(OsString, OsString)>> {
    let mut env = platform::user_environment()?;
    env.retain(|(name, _)| {
        !name
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("BOTLOFT_")
    });
    Ok(env)
}

/// Asks the Claude Code at `program` for its models. Takes seconds.
fn look(daemon: &Daemon, program: &Path, stamp: String) -> io::Result<()> {
    let dir = daemon.paths.agents_scratch("models");
    let models = discover::discover(program, &environment()?, &dir)?;
    learned(daemon, models);
    change(daemon, |kept| kept.program = Some(stamp));
    Ok(())
}

/// What the loop remembers from one look to the next.
#[derive(Default)]
struct Watch {
    /// The program as it was at the last tick.
    program: Option<String>,
    /// Whether Claude Code was signed in then.
    signed_in: bool,
    failed_at: Option<Instant>,
    update: Wait,
}

/// Keeps the list and Claude Code itself up to date, for the daemon's life.
pub async fn run(daemon: Arc<Daemon>) {
    let mut watch = Watch::default();
    // Whoever opens a list right after the start waits for the first tick.
    let mut asked = false;
    loop {
        if let Some(program) = daemon.supervisor.claude_path()
            && crate::engines_on::wanted(&daemon, AgentKind::Claude)
        {
            tick(&daemon, &mut watch, program, asked).await;
        }
        asked = tokio::select! {
            () = tokio::time::sleep(TICK) => false,
            () = daemon.models.wanted.notified() => true,
        };
    }
}

async fn tick(daemon: &Arc<Daemon>, watch: &mut Watch, program: PathBuf, asked: bool) {
    let mut now = stamp(&program);
    if watch.program.as_ref().is_some_and(|seen| *seen != now) {
        // The owner, or Claude Code by itself, put another version there.
        reread(daemon).await;
    }
    if update::due(daemon, &mut watch.update) {
        update::run(daemon, &program).await;
        now = stamp(&program);
    }
    let changed = watch.program.as_ref() != Some(&now);
    watch.program = Some(now.clone());
    // Signed out, Claude Code lists what anyone could have, not what the
    // account has. Signing in may be to another account.
    let signed_in = daemon.supervisor.claude_signed_in() == Some(true);
    let entered = signed_in && !std::mem::replace(&mut watch.signed_in, signed_in);
    let failed = watch.failed_at.is_some_and(|at| at.elapsed() < RETRY);
    if !signed_in || (failed && !changed && !entered) {
        return;
    }
    if !wants_look(&kept(daemon), &now, daemon.clock.now_ms(), asked || entered) {
        return;
    }
    let looker = Arc::clone(daemon);
    let looked = tokio::task::spawn_blocking(move || look(&looker, &program, now)).await;
    watch.failed_at = match looked {
        Ok(Ok(())) => None,
        Ok(Err(err)) => {
            debug!("the list of models stays as it was: {err}");
            Some(Instant::now())
        }
        Err(err) => {
            warn!("the look for the models crashed: {err}");
            Some(Instant::now())
        }
    };
}

/// Whether the list is to be read again: never read, given by another
/// program, or no longer fresh.
fn wants_look(kept: &Kept, program: &str, now: i64, asked: bool) -> bool {
    let fresh = if asked { STALE_SEEN_MS } else { STALE_MS };
    kept.program.as_deref() != Some(program) || is_old(kept.checked_at, now, fresh)
}

/// The supervisor learns the version of the program that is there now.
async fn reread(daemon: &Arc<Daemon>) {
    let daemon = Arc::clone(daemon);
    let _ = tokio::task::spawn_blocking(move || daemon.supervisor.reread_claude()).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_is_read_again_when_old_or_from_another_program() {
        let hour = 60 * 60_000;
        let kept = Kept {
            checked_at: Some(100 * hour),
            program: Some("a".to_owned()),
            ..Kept::default()
        };
        assert!(!wants_look(&kept, "a", 101 * hour, false));
        assert!(wants_look(&kept, "a", 101 * hour, true), "someone looks");
        assert!(!wants_look(&kept, "a", 100 * hour + 60_000, true));
        assert!(wants_look(&kept, "a", 107 * hour, false));
        assert!(wants_look(&kept, "b", 100 * hour, false), "it was updated");
        assert!(wants_look(&kept, "a", 99 * hour, false), "the clock moved");
        assert!(wants_look(&Kept::default(), "a", 0, false), "never read");
    }
}
