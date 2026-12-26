//! The plan of every engine in use (spec 8.13): the owner's Claude account,
//! and what Antigravity and Codex say of theirs when their own program is
//! asked, which uses none of it. Only while someone looks at the usage.

use std::sync::{Arc, Mutex};

use botloft_core::protocol::{AgentKind, AgentUsage};
use tracing::debug;

use crate::engines_on::wanted;
use crate::kept::{is_old, lock};
use crate::service::ApiResult;
use crate::state::Daemon;

/// The engines whose own program is asked.
const ASKED: [AgentKind; 2] = [AgentKind::Agy, AgentKind::Codex];
/// How new a reading is enough for someone with the usage open.
const OPEN_MS: i64 = 60_000;
/// And where the usage only goes along, as while an agent works or on the
/// phone's Home: each reading starts a program.
pub(crate) const PASSING_MS: i64 = 5 * 60_000;

/// When each program was last asked. Held while it answers, so who asks
/// meanwhile gets that answer and does not start another.
#[derive(Default)]
pub(crate) struct Asked {
    agy: Mutex<Option<i64>>,
    codex: Mutex<Option<i64>>,
}

impl Asked {
    fn of(&self, kind: AgentKind) -> Option<&Mutex<Option<i64>>> {
        match kind {
            AgentKind::Agy => Some(&self.agy),
            AgentKind::Codex => Some(&self.codex),
            AgentKind::Claude => None,
        }
    }
}

/// How much of each plan is used as last read, Claude's first. Left out: an
/// engine that is off with no agents, and a plan with no window to show.
pub fn known(daemon: &Daemon) -> Vec<AgentUsage> {
    let claude = daemon.usage().map(|usage| AgentUsage {
        agent: AgentKind::Claude,
        plan: None,
        usage,
    });
    claude
        .into_iter()
        .chain(daemon.agent_usage())
        .filter(|entry| !entry.usage.windows.is_empty() && wanted(daemon, entry.agent))
        .collect()
}

/// `usage.plans`: reads again what is no longer new, all at the same time,
/// and tells it. An engine that does not answer keeps its last reading.
pub fn read(daemon: &Daemon) -> ApiResult<Vec<AgentUsage>> {
    std::thread::scope(|scope| {
        for kind in ASKED {
            if wanted(daemon, kind) {
                scope.spawn(move || ask(daemon, kind, OPEN_MS));
            }
        }
        if wanted(daemon, AgentKind::Claude) {
            tokio::runtime::Handle::current().block_on(super::read_due(daemon));
        }
    });
    Ok(known(daemon))
}

/// Someone passes by the usage: what is old is read again in the background,
/// and the next look has it.
pub(crate) fn look(daemon: &Arc<Daemon>) {
    let daemon = Arc::clone(daemon);
    // Which engines have agents is in the store.
    tokio::task::spawn_blocking(move || {
        if wanted(&daemon, AgentKind::Claude) {
            daemon.plan_reader.wanted();
        }
        for kind in ASKED {
            if wanted(&daemon, kind) {
                ask_aside(&daemon, kind);
            }
        }
    });
}

/// [`ask`] in the background, for a reading that only goes along.
pub(crate) fn ask_aside(daemon: &Arc<Daemon>, kind: AgentKind) {
    let daemon = Arc::clone(daemon);
    tokio::task::spawn_blocking(move || ask(&daemon, kind, PASSING_MS));
}

/// Asks the program of `kind` and keeps what it says, unless the last
/// reading, or the last try, is less than `every` ms old. It may take
/// seconds; the last reading stands when nothing comes.
pub(crate) fn ask(daemon: &Daemon, kind: AgentKind, every: i64) {
    let Some(asked) = daemon.plans_asked.of(kind) else {
        return;
    };
    let mut asked = lock(asked);
    let now = daemon.clock.now_ms();
    // An agent at work tells it too.
    let seen = daemon
        .agent_usage()
        .iter()
        .find(|entry| entry.agent == kind)
        .map(|entry| entry.usage.observed_at);
    if !is_old((*asked).max(seen), now, every) {
        return;
    }
    *asked = Some(now);
    let setting = daemon.supervisor.program_setting(kind);
    let Some(engine) = crate::agent::of(kind) else {
        return;
    };
    let read = engine
        .locate(&setting, None)
        .and_then(|program| engine.plan_usage(&program, now));
    match read {
        Ok(Some(usage)) => daemon.set_agent_usage(usage),
        Ok(None) => {}
        Err(err) => debug!("the {} plan's usage stays as it was: {err}", kind.as_str()),
    }
}
