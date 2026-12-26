//! The engines' programs: which engines are on (spec 30.6), where the owner
//! said each program is, and Claude Code's own: finding it, and noticing
//! that another version took its place (spec 7.4, 53.6).

use std::path::PathBuf;

use botloft_core::protocol::{AgentKind, EnginesOn};
use tokio::time::Instant;
use tracing::{debug, warn};

use super::{ClaudeSource, ClaudeStatus, REPROBE_AFTER, Supervisor, SupervisorSettings};
use crate::platform;
use crate::runtime::claude::{self, Claude, ClaudeError};

/// Where the owner said each program is; empty looks in the usual places.
#[derive(Default)]
pub(super) struct Programs {
    claude: String,
    agy: String,
    codex: String,
}

impl Programs {
    pub(super) fn new(settings: &SupervisorSettings) -> Self {
        Self {
            claude: match &settings.claude {
                ClaudeSource::Discover { configured } => configured.clone(),
                ClaudeSource::Fixed(_) => String::new(),
            },
            agy: settings.agy_path.clone(),
            codex: settings.codex_path.clone(),
        }
    }

    fn of(&mut self, kind: AgentKind) -> &mut String {
        match kind {
            AgentKind::Claude => &mut self.claude,
            AgentKind::Agy => &mut self.agy,
            AgentKind::Codex => &mut self.codex,
        }
    }
}

/// Why there is no Claude Code to run, and what was found all the same.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NoClaude {
    pub error: String,
    pub path: Option<PathBuf>,
    pub version: Option<String>,
    /// The oldest version that works, when the one found is older.
    pub needs: Option<String>,
}

impl NoClaude {
    fn new(err: &ClaudeError, path: Option<PathBuf>) -> Self {
        let (version, needs) = match err {
            ClaudeError::TooOld { found, needed } => (Some(found.clone()), Some(needed.clone())),
            _ => (None, None),
        };
        Self {
            error: err.to_string(),
            path,
            version,
            needs,
        }
    }
}

impl Supervisor {
    /// Whether bots of `kind` may be made: the owner switched it on, in
    /// Settings or in `config.toml` (spec 30.6). Bots already on an engine
    /// that is off keep it.
    pub fn agent_enabled(&self, kind: AgentKind) -> bool {
        self.engines().has(kind)
    }

    pub fn engines(&self) -> EnginesOn {
        *self
            .engines
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Switches the engines on and off. Bots that already exist keep theirs.
    pub fn set_engines(&self, engines: EnginesOn) {
        *self
            .engines
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = engines;
    }

    /// The program of an engine the owner set; empty looks in the usual
    /// places.
    pub fn program_setting(&self, kind: AgentKind) -> String {
        self.programs
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .of(kind)
            .clone()
    }

    /// Uses `path` as the program of `kind` from the next start on.
    pub fn set_program(&self, kind: AgentKind, path: String) {
        *self
            .programs
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .of(kind) = path;
        if kind == AgentKind::Claude {
            self.lock().claude = ClaudeStatus::Unknown;
            self.refresh_claude();
        }
    }

    /// Why bots cannot run on Claude Code, once it was looked for in vain.
    pub(crate) fn no_claude(&self) -> Option<NoClaude> {
        match &self.lock().claude {
            ClaudeStatus::Failed { why, .. } => Some(why.clone()),
            _ => None,
        }
    }

    /// Where Claude Code is looked for now.
    fn claude_source(&self) -> ClaudeSource {
        match &self.settings.claude {
            ClaudeSource::Discover { .. } => ClaudeSource::Discover {
                configured: self.program_setting(AgentKind::Claude),
            },
            fixed @ ClaudeSource::Fixed(_) => fixed.clone(),
        }
    }

    /// Whether Botloft found Claude Code by itself: one the owner chose in
    /// `claude_path` is theirs to update.
    pub(crate) fn claude_is_found(&self) -> bool {
        matches!(self.claude_source(), ClaudeSource::Discover { configured } if configured.is_empty())
    }

    /// Reads the version again after the executable changed, for the next
    /// starts; what runs goes on. One that does not answer leaves the last
    /// version known. Blocks for as long as `claude --version` takes.
    pub(crate) fn reread_claude(&self) {
        let source = self.claude_source();
        if matches!(source, ClaudeSource::Fixed(_)) {
            return;
        }
        match probe(&source) {
            Ok(claude) => {
                let mut inner = self.lock();
                if matches!(inner.claude, ClaudeStatus::Ready(_)) {
                    inner.claude = ClaudeStatus::Ready(claude);
                }
            }
            Err(why) => debug!("the new Claude Code did not say its version: {}", why.error),
        }
    }

    /// Finds and checks Claude Code when it is unknown or failed a while ago.
    pub(super) async fn ensure_claude(&self) {
        let (due, previous) = match &self.lock().claude {
            ClaudeStatus::Unknown => (true, None),
            ClaudeStatus::Ready(_) => (false, None),
            ClaudeStatus::Failed { why, at } => {
                (at.elapsed() >= REPROBE_AFTER, Some(why.error.clone()))
            }
        };
        if !due {
            return;
        }
        let source = self.claude_source();
        let probed = match source {
            ClaudeSource::Fixed(claude) => Ok(Ok(claude)),
            // Runs `claude --version`; keep it off the async workers.
            source @ ClaudeSource::Discover { .. } => {
                tokio::task::spawn_blocking(move || probe(&source)).await
            }
        };
        let status = match probed {
            Ok(Ok(claude)) => ClaudeStatus::Ready(claude),
            Ok(Err(why)) => failed(why, previous.as_deref()),
            Err(err) => failed(
                NoClaude {
                    error: format!("the Claude Code check crashed: {err}"),
                    ..NoClaude::default()
                },
                previous.as_deref(),
            ),
        };
        self.lock().claude = status;
    }
}

fn failed(why: NoClaude, previous: Option<&str>) -> ClaudeStatus {
    if previous != Some(why.error.as_str()) {
        warn!("bots cannot run on Claude Code: {}", why.error);
    }
    ClaudeStatus::Failed {
        why,
        at: Instant::now(),
    }
}

fn probe(source: &ClaudeSource) -> Result<Claude, NoClaude> {
    match source {
        ClaudeSource::Fixed(claude) => Ok(claude.clone()),
        ClaudeSource::Discover { configured } => {
            let env = platform::user_environment()
                .map_err(|err| NoClaude::new(&ClaudeError::Environment(err), None))?;
            let path = claude::locate(configured, &env).map_err(|err| NoClaude::new(&err, None))?;
            claude::probe(&path, &env).map_err(|err| NoClaude::new(&err, Some(path)))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_old_claude_code_says_what_was_found_and_what_is_needed() {
        let old = ClaudeError::TooOld {
            found: "2.0.1".to_owned(),
            needed: "2.1.234".to_owned(),
        };
        let why = NoClaude::new(&old, Some(PathBuf::from("claude.exe")));
        assert_eq!(why.version.as_deref(), Some("2.0.1"));
        assert_eq!(why.needs.as_deref(), Some("2.1.234"));
        assert_eq!(why.path, Some(PathBuf::from("claude.exe")));

        let missing = NoClaude::new(&ClaudeError::NotFound, None);
        assert_eq!(
            (missing.path, missing.version, missing.needs),
            (None, None, None)
        );
        assert!(missing.error.contains("not found"));
    }
}
