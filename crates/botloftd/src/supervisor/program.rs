//! The Claude Code executable the bots run: finding it, and noticing that
//! another version took its place (spec 7.4, 53.6).

use tokio::time::Instant;
use tracing::{debug, warn};

use super::{ClaudeSource, ClaudeStatus, REPROBE_AFTER, Supervisor};
use crate::platform;
use crate::runtime::claude::{self, Claude, ClaudeError};

impl Supervisor {
    /// Whether Botloft found Claude Code by itself: one the owner chose in
    /// `claude_path` is theirs to update.
    pub(crate) fn claude_is_found(&self) -> bool {
        matches!(&self.settings.claude, ClaudeSource::Discover { configured } if configured.is_empty())
    }

    /// Reads the version again after the executable changed, for the next
    /// starts; what runs goes on. One that does not answer leaves the last
    /// version known. Blocks for as long as `claude --version` takes.
    pub(crate) fn reread_claude(&self) {
        if matches!(self.settings.claude, ClaudeSource::Fixed(_)) {
            return;
        }
        match probe(&self.settings.claude) {
            Ok(claude) => {
                let mut inner = self.lock();
                if matches!(inner.claude, ClaudeStatus::Ready(_)) {
                    inner.claude = ClaudeStatus::Ready(claude);
                }
            }
            Err(err) => debug!("the new Claude Code did not say its version: {err}"),
        }
    }

    /// Finds and checks Claude Code when it is unknown or failed a while ago.
    pub(super) async fn ensure_claude(&self) {
        let (due, previous) = match &self.lock().claude {
            ClaudeStatus::Unknown => (true, None),
            ClaudeStatus::Ready(_) => (false, None),
            ClaudeStatus::Failed { error, at } => {
                (at.elapsed() >= REPROBE_AFTER, Some(error.clone()))
            }
        };
        if !due {
            return;
        }
        let source = self.settings.claude.clone();
        let probed = match source {
            ClaudeSource::Fixed(claude) => Ok(Ok(claude)),
            // Runs `claude --version`; keep it off the async workers.
            source @ ClaudeSource::Discover { .. } => {
                tokio::task::spawn_blocking(move || probe(&source)).await
            }
        };
        let status = match probed {
            Ok(Ok(claude)) => ClaudeStatus::Ready(claude),
            Ok(Err(err)) => failed(err.to_string(), previous.as_deref()),
            Err(err) => failed(
                format!("the Claude Code check crashed: {err}"),
                previous.as_deref(),
            ),
        };
        self.lock().claude = status;
    }
}

fn failed(error: String, previous: Option<&str>) -> ClaudeStatus {
    if previous != Some(error.as_str()) {
        warn!("bots cannot start: {error}");
    }
    ClaudeStatus::Failed {
        error,
        at: Instant::now(),
    }
}

fn probe(source: &ClaudeSource) -> Result<Claude, ClaudeError> {
    match source {
        ClaudeSource::Fixed(claude) => Ok(claude.clone()),
        ClaudeSource::Discover { configured } => {
            let env = platform::user_environment().map_err(ClaudeError::Environment)?;
            let path = claude::locate(configured, &env)?;
            claude::probe(&path, &env)
        }
    }
}
