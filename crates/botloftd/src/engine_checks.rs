//! What Botloft finds of each engine on this computer (spec 30.6): where the
//! program is, its version, and whether someone is signed in to it. Claude
//! Code's is what the supervisor already knows; the others are looked at
//! here, each time the app asks and the last look is old.
//!
//! An engine nobody uses is only looked for, never run. Whether someone is
//! signed in takes the engine seconds to say, so that is asked on a thread of
//! its own and shows in a later answer.

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime};

use botloft_core::protocol::{AgentCheck, AgentKind, EnginesOn};
use tracing::debug;

use crate::state::Daemon;
use crate::{agent, engines_on};

/// How long a look for the program is good for.
const LOOK_AGAIN: Duration = Duration::from_secs(60);
/// Nobody signed in, or it did not say: the owner may be doing it now.
const SIGNED_OUT_AGAIN: Duration = Duration::from_secs(60);
const SIGNED_IN_AGAIN: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Default)]
pub struct EngineChecks {
    seen: Arc<Mutex<HashMap<AgentKind, Seen>>>,
}

/// The last look at one engine.
#[derive(Default)]
struct Seen {
    /// Where it was looked for (the owner's path, empty for the usual
    /// places) and whether it was run.
    asked: Option<(String, bool)>,
    at: Option<Instant>,
    program: Option<PathBuf>,
    /// The file as it was when it said its version.
    stamp: Option<(u64, SystemTime)>,
    version: Option<String>,
    needs: Option<String>,
    error: Option<String>,
    sign_in: SignIn,
}

#[derive(Default)]
struct SignIn {
    known: Option<bool>,
    at: Option<Instant>,
    asking: bool,
    /// Grows each time what is known stops counting, so an answer to an
    /// older question is not taken for the newest.
    round: u64,
}

impl SignIn {
    fn due(&self) -> bool {
        let again = match self.known {
            Some(true) => SIGNED_IN_AGAIN,
            _ => SIGNED_OUT_AGAIN,
        };
        !self.asking && self.at.is_none_or(|at| at.elapsed() >= again)
    }

    /// The next look asks again; what is known shows until it answers.
    fn ask_again(&mut self) {
        self.at = None;
        self.round += 1;
    }

    fn answered(&mut self, round: u64, answer: Option<bool>) {
        self.asking = false;
        if self.round == round {
            self.known = answer;
            self.at = Some(Instant::now());
        }
    }
}

impl EngineChecks {
    /// Looks at everything again next time: something was installed, signed
    /// in to or said to be somewhere else.
    pub fn forget(&self) {
        for seen in lock(&self.seen).values_mut() {
            seen.at = None;
            seen.stamp = None;
            seen.sign_in.ask_again();
        }
    }

    /// The look at `kind` for `asked`, a new one if the last is old.
    fn look(&self, kind: AgentKind, asked: (String, bool)) -> AgentCheck {
        let Some(engine) = agent::of(kind) else {
            return nothing(kind);
        };
        let mut all = lock(&self.seen);
        let seen = all.entry(kind).or_default();
        let fresh = seen.at.is_some_and(|at| at.elapsed() < LOOK_AGAIN);
        if !fresh || seen.asked.as_ref() != Some(&asked) {
            seen.renew(engine, asked);
        }
        if let (Some(program), true) = (&seen.program, seen.runs() && seen.sign_in.due()) {
            seen.sign_in.asking = true;
            let round = seen.sign_in.round;
            let (program, all) = (program.clone(), Arc::clone(&self.seen));
            std::thread::spawn(move || {
                let answer = engine.signed_in(&program);
                if let Err(err) = &answer {
                    debug!(
                        engine = kind.as_str(),
                        "it did not say who is signed in: {err}"
                    );
                }
                if let Some(seen) = lock(&all).get_mut(&kind) {
                    seen.sign_in.answered(round, answer.ok());
                }
            });
        }
        seen.to_check(kind)
    }
}

impl Seen {
    fn renew(&mut self, engine: &dyn agent::Agent, asked: (String, bool)) {
        let (configured, run) = &asked;
        let found = engine.locate(configured, None).and_then(|program| {
            program
                .is_file()
                .then_some(program)
                .ok_or_else(|| io::Error::other("there is no file at that path"))
        });
        let (program, error) = match found {
            Ok(program) => (Some(program), None),
            Err(err) => (None, Some(err.to_string())),
        };
        let stamp = program.as_deref().and_then(stamp_of);
        if program != self.program || stamp != self.stamp {
            // Another program, or another version of it.
            self.version = None;
            self.sign_in.ask_again();
        }
        if !run {
            self.version = None;
            self.sign_in.known = None;
        } else if self.version.is_none() {
            self.version = program.as_deref().and_then(agent::program_version);
        }
        self.needs = self.version.as_deref().and_then(|it| engine.needs(it));
        self.program = program;
        self.stamp = stamp;
        self.error = error;
        self.asked = Some(asked);
        self.at = Some(Instant::now());
    }

    /// It answered and Botloft works with it.
    fn runs(&self) -> bool {
        self.version.is_some() && self.needs.is_none()
    }

    fn to_check(&self, kind: AgentKind) -> AgentCheck {
        AgentCheck {
            agent: kind,
            version: self.version.clone(),
            path: self.program.as_ref().map(|path| path.display().to_string()),
            updatable: false,
            needs: self.needs.clone(),
            signed_in: self.sign_in.known.filter(|_| self.runs()),
            error: self.error.clone(),
        }
    }
}

/// What was found of every engine, in the order the app shows them.
pub fn all(daemon: &Daemon) -> Vec<AgentCheck> {
    EnginesOn::ALL
        .into_iter()
        .map(|kind| of(daemon, kind))
        .collect()
}

pub fn of(daemon: &Daemon, kind: AgentKind) -> AgentCheck {
    if kind == AgentKind::Claude {
        return claude(daemon);
    }
    let asked = (
        daemon.supervisor.program_setting(kind),
        engines_on::wanted(daemon, kind),
    );
    let mut check = daemon.engine_checks.look(kind, asked);
    check.updatable = kind == AgentKind::Codex
        && check.version.is_some()
        && check
            .path
            .as_deref()
            .is_some_and(|path| crate::engine_models::is_updatable(daemon, Path::new(path)));
    check
}

/// Whether an agent can go on with `kind` now: found, new enough and not
/// known to be signed out.
pub(crate) fn ready(daemon: &Daemon, kind: AgentKind) -> bool {
    let check = of(daemon, kind);
    check.path.is_some()
        && check.needs.is_none()
        && check.error.is_none()
        && check.signed_in != Some(false)
}

fn claude(daemon: &Daemon) -> AgentCheck {
    let supervisor = &daemon.supervisor;
    let show = |path: PathBuf| path.display().to_string();
    match supervisor.no_claude() {
        Some(why) => AgentCheck {
            version: why.version,
            path: why.path.map(show),
            needs: why.needs,
            error: Some(why.error),
            ..nothing(AgentKind::Claude)
        },
        None => AgentCheck {
            version: supervisor.claude_version(),
            path: supervisor.claude_path().map(show),
            signed_in: supervisor.claude_signed_in(),
            ..nothing(AgentKind::Claude)
        },
    }
}

fn nothing(agent: AgentKind) -> AgentCheck {
    AgentCheck {
        agent,
        version: None,
        path: None,
        updatable: false,
        needs: None,
        signed_in: None,
        error: None,
    }
}

fn stamp_of(program: &Path) -> Option<(u64, SystemTime)> {
    let file = std::fs::metadata(program).ok()?;
    Some((file.len(), file.modified().ok()?))
}

fn lock(seen: &Mutex<HashMap<AgentKind, Seen>>) -> MutexGuard<'_, HashMap<AgentKind, Seen>> {
    seen.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_engine_nobody_uses_is_looked_for_and_not_run() {
        let dir = tempfile::tempdir().expect("dir");
        // Not a program: running it could only fail.
        let program = dir.path().join("codex.exe");
        std::fs::write(&program, "not a program").expect("write");
        let checks = EngineChecks::default();
        let path = program.display().to_string();

        let off = checks.look(AgentKind::Codex, (path.clone(), false));
        assert_eq!(off.path.as_deref(), Some(path.as_str()));
        assert_eq!((off.version, off.signed_in, off.error), (None, None, None));

        // On, it is run: found, and it does not say its version.
        let on = checks.look(AgentKind::Codex, (path.clone(), true));
        assert_eq!(on.path.as_deref(), Some(path.as_str()));
        assert_eq!((on.version, on.signed_in), (None, None));

        std::fs::remove_file(&program).expect("remove");
        checks.forget();
        let gone = checks.look(AgentKind::Codex, (path, true));
        assert_eq!(gone.path, None);
        assert!(gone.error.is_some(), "it says why");
    }

    #[test]
    fn the_sign_in_is_asked_again_after_it_changed() {
        let mut sign_in = SignIn::default();
        assert!(sign_in.due(), "never asked");
        sign_in.asking = true;
        assert!(!sign_in.due(), "one question at a time");
        sign_in.answered(0, Some(false));
        assert_eq!(sign_in.known, Some(false));
        assert!(!sign_in.due(), "asked a moment ago");

        // The owner signs in while an older question is still out.
        sign_in.asking = true;
        sign_in.ask_again();
        sign_in.answered(0, Some(false));
        assert!(sign_in.due(), "that answer was to the older question");
        sign_in.asking = true;
        sign_in.answered(1, Some(true));
        assert_eq!(sign_in.known, Some(true));
        assert!(!sign_in.due());
    }
}
