//! The agent behind a bot (spec 30): Claude Code, and Antigravity (`agy`) and
//! Codex as experimental ones. What is specific to one agent lives behind
//! [`Agent`]; the rest of the daemon asks it and never writes an agent's
//! command line, stdin framing or output format itself.

mod agy;
mod agy_acp;
mod agy_brain;
mod agy_cli;
mod agy_decoder;
mod agy_models;
mod agy_pictures;
mod agy_settings;
mod agy_tools;
mod agy_turn;
mod agy_usage;
mod agy_wire;
mod agy_words;
mod asking;
mod claude;
mod codex;
mod codex_decoder;
mod codex_helpers;
mod codex_models;
mod codex_questions;
mod codex_requests;
mod codex_short;
mod codex_thread;
mod codex_tokens;
mod codex_tools;
mod codex_turn;
mod codex_usage;
mod codex_wire;
mod find;
mod pictures;
mod work_edits;

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{AgentKind, AgentUsage, BotEffort, PermissionMode};
use bytes::Bytes;
use serde_json::Value;

pub use agy::AgyAgent;
pub use agy_models::models as agy_models;
pub use claude::ClaudeAgent;
pub use codex::CodexAgent;
pub(crate) use codex::{codex_home, codex_says};
pub use codex_models::models as codex_models;

use crate::plugins::Loaded;
use crate::runtime::ProcessControl;
use crate::seat::Seat;
use crate::state::Daemon;

/// One image that goes in the turn, already read and encoded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TurnImage {
    pub media_type: String,
    /// The file's bytes, base64.
    pub data: String,
}

/// What a bot is told in one turn, whatever the agent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Turn {
    pub text: String,
    pub images: Vec<TurnImage>,
}

/// What an agent needs to build the command line of a bot's process.
pub struct LaunchPlan<'a> {
    /// A new conversation's id (Claude Code takes the one given) or, when
    /// `resumed`, the one to resume.
    pub session: &'a str,
    pub resumed: bool,
    /// The bot's MCP configuration (the Botloft server and the owner's).
    pub mcp_config: &'a Path,
    /// The crew's work folder, which the bot edits like its own (spec 5);
    /// `None` for an assistant that works in its own folder (spec 46.2).
    pub work_folder: Option<&'a Path>,
    pub permission_mode: PermissionMode,
    /// The value of Claude Code's `--model`: the version the bot is held at
    /// (spec 53.4); `None` leaves the flag out.
    pub model: Option<&'a str>,
    pub effort: BotEffort,
    /// The model of a bot not on Claude Code, as its agent names it.
    pub agent_model: Option<&'a str>,
    /// The claude.ai connectors it may use, and the tool-name servers it
    /// must not get (spec 34.5); both empty for most bots.
    pub connectors: &'a [String],
    pub blocked_servers: &'a [String],
    /// Whether the owner gave it their own Chrome (spec 37.2).
    pub chrome: bool,
    /// The copies of the owner's plugins it loads (spec 41.3).
    pub plugin_dirs: &'a [PathBuf],
}

/// What an agent needs to write the files it reads at start, once the bot
/// has its token for this process.
pub struct LaunchFiles<'a> {
    pub workspace: &'a Path,
    /// The crew's work folder, as in [`LaunchPlan`].
    pub work_folder: Option<&'a Path>,
    pub port: u16,
    pub token: &'a str,
    /// Folders the bot must not read or edit with its own tools (spec 7.5).
    pub fenced: &'a [PathBuf],
    /// Command prefixes the owner lets the bot run without asking.
    pub allowed_commands: &'a [String],
}

/// What an agent that keeps a conversation with its process needs once the
/// process exists (spec 30): where the bot works, its token, what to resume.
#[derive(Debug, Clone)]
pub struct AttachInput {
    pub workspace: PathBuf,
    pub port: u16,
    /// The token of this process, in the clear: it goes to the agent's MCP
    /// configuration.
    pub token: String,
    /// The conversation to resume; `None` starts a new one.
    pub resume: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    /// Folders its tools must not touch (spec 7.5): a request that does is
    /// refused without asking the owner.
    pub fenced: Vec<PathBuf>,
    /// The crew's work folder, as in [`LaunchPlan`].
    pub work_folder: Option<PathBuf>,
    pub permission_mode: PermissionMode,
    /// The owner's connected tools (spec 25) by slug, secrets in place
    /// (`workspace::connected::with_secrets`).
    pub connected: Vec<(String, Value)>,
    /// The owner's plugins it was given (spec 41.10).
    pub plugins: Loaded,
    /// How long a call to Botloft's tools may take: one that asks the owner
    /// waits for them (spec 10.1).
    pub tool_wait: Duration,
}

/// Reads one process's output, line by line (already JSON). One per process,
/// so it may keep what it needs between lines.
pub trait OutputDecoder: Send {
    /// The piece of reply text this line carries while the reply is still
    /// being written, if that is what it is (spec 8.3).
    fn live_text<'a>(&mut self, event: &'a Value) -> Option<&'a str>;

    /// What the line means for the chat and the bot's state: it saves items
    /// and tells the supervisor, through `chat::sink` for what every agent has
    /// and its own code for the rest. Lines from a process that was replaced
    /// say nothing about the new one.
    fn handle(&mut self, daemon: &Arc<Daemon>, bot: &Seat, generation: u64, event: &Value);
}

/// Reads nothing: the reader of an agent whose real one comes from
/// [`Agent::attach`].
struct Silent;

impl OutputDecoder for Silent {
    fn live_text<'a>(&mut self, _event: &'a Value) -> Option<&'a str> {
        None
    }

    fn handle(&mut self, _daemon: &Arc<Daemon>, _bot: &Seat, _generation: u64, _event: &Value) {}
}

pub trait Agent: Send + Sync + 'static {
    fn kind(&self) -> AgentKind;

    /// The executable, from the configured path or the usual places.
    /// `claude` is the Claude Code the supervisor found, when it found one.
    fn locate(&self, configured: &str, claude: Option<&Path>) -> io::Result<PathBuf>;

    /// The oldest version that runs bots, when `version`, as `--version`
    /// said it, is older.
    fn needs(&self, _version: &str) -> Option<String> {
        None
    }

    /// Whether someone is signed in, asked of `program` itself; it may take
    /// seconds. The supervisor asks Claude Code (spec 7.3).
    fn signed_in(&self, _program: &Path) -> io::Result<bool> {
        Err(io::Error::other("asked elsewhere"))
    }

    /// How much of the owner's plan is used, asked of `program` itself; it
    /// may take seconds and uses none of it. `None` when it has no limit to
    /// show. Claude's comes from the account (`plan_usage`).
    fn plan_usage(&self, _program: &Path, _now_ms: i64) -> io::Result<Option<AgentUsage>> {
        Ok(None)
    }

    /// The arguments of the process, after the program.
    fn args(&self, plan: &LaunchPlan<'_>) -> Vec<OsString>;

    /// Where the engine keeps its login, in its user's home: what every
    /// agent's box shares of that home (spec 42.5).
    fn login_files(&self) -> &'static [&'static str] {
        &[]
    }

    /// Variables the agent needs beyond the ones every bot gets.
    fn extra_env(&self, workspace: &Path) -> Vec<(OsString, OsString)>;

    /// Writes what the agent reads from the bot's folder at start and that
    /// `workspace::prepare_bot` does not (spec 30.2).
    fn write_launch_files(&self, files: &LaunchFiles<'_>) -> io::Result<()>;

    /// Whether the conversation can be compacted on the owner's request
    /// (spec 8.6): Claude Code answers `/compact`, and the others have their
    /// own way.
    fn can_compact(&self) -> bool {
        self.speaks_control()
    }

    /// Whether the owner can stop what the bot is doing (spec 9.2): Claude
    /// Code answers an `interrupt` request, and the wrappers of the others turn
    /// it into their own.
    fn can_interrupt(&self) -> bool {
        self.speaks_control()
    }

    /// Whether the process answers Botloft's own requests on stdin (its
    /// settings, how full its conversation is, the state of its MCP servers,
    /// `/compact`). An agent that does not shows none of those (spec 30.2).
    fn speaks_control(&self) -> bool;

    /// How long the bot may wait inside a tool of Botloft's, for an engine
    /// that gives up by itself and cannot be told to wait for the owner
    /// (`tools/late.rs`). `None` waits as long as the owner takes.
    fn tool_patience(&self) -> Option<Duration> {
        None
    }

    /// One turn as the bytes written to the process's stdin; `uuid` is what
    /// the agent gives back when the turn begins, for those that do.
    fn encode_turn(&self, uuid: &str, turn: &Turn) -> Bytes;

    /// A reader for the output of one process.
    fn decoder(&self) -> Box<dyn OutputDecoder>;

    /// What the supervisor writes to and what reads the output, for a
    /// process that was just created. An agent that has a conversation with
    /// its process (Codex, Antigravity) wraps `control`; Claude Code leaves it
    /// as it is.
    fn attach(
        &self,
        control: Box<dyn ProcessControl>,
        _input: AttachInput,
    ) -> (Box<dyn ProcessControl>, Box<dyn OutputDecoder>) {
        (control, self.decoder())
    }
}

/// Botloft's own line for a turn, for an agent whose stdin is a protocol of
/// its own that a wrapper speaks (Codex, Antigravity): the text, then each image as a block
/// with its media type and base64 data.
pub(crate) fn neutral_turn_with_images(turn: &Turn) -> Bytes {
    let mut content = vec![serde_json::json!({ "type": "text", "text": turn.text })];
    content.extend(turn.images.iter().map(|image| {
        serde_json::json!({
            "type": "image",
            "media_type": image.media_type,
            "data": image.data,
        })
    }));
    let event = serde_json::json!({
        "event": "user",
        "message": { "role": "user", "content": content },
    });
    let mut line = event.to_string().into_bytes();
    line.push(b'\n');
    Bytes::from(line)
}

/// The rules `prepare_bot` wrote for Claude Code are the bot's rules; the
/// other agents read `AGENTS.md` from the bot's folder, with `own` at the end:
/// what only bots on that agent need to hear.
fn write_agents_md(workspace: &Path, own: &str) -> io::Result<()> {
    let rules = workspace.join(".claude").join("rules");
    if let Ok(mut text) = std::fs::read_to_string(rules.join("botloft.md")) {
        // What only the main assistant may do, the owner's instructions for
        // every agent, and the agent's keys, logins and skills, when there
        // are any (spec 49.8, 7.10, 32.4, 35.3, 38.6).
        for more in [
            "main-assistant.md",
            "owner.md",
            "keys.md",
            "logins.md",
            "skills.md",
        ] {
            if let Ok(extra) = std::fs::read_to_string(rules.join(more)) {
                text.push('\n');
                text.push_str(&extra);
            }
        }
        text.push_str(own);
        // Another conversation of the bot may be reading it.
        crate::workspace::write_atomic(&workspace.join("AGENTS.md"), text.as_bytes())?;
    }
    Ok(())
}

/// The first line `program --version` prints; `None` if it cannot run.
pub fn program_version(program: &Path) -> Option<String> {
    let mut command = std::process::Command::new(program);
    command.arg("--version");
    crate::platform::as_agent(&mut command);
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().next()?.trim();
    (!line.is_empty()).then(|| line.to_owned())
}

static CLAUDE: ClaudeAgent = ClaudeAgent;
static AGY: AgyAgent = AgyAgent;
static CODEX: CodexAgent = CodexAgent;

/// The agent that runs bots of `kind`.
pub fn of(kind: AgentKind) -> Option<&'static dyn Agent> {
    // Every agent has an implementation; whether it may run is the daemon's
    // setting (`Supervisor::agent_enabled`).
    match kind {
        AgentKind::Claude => Some(&CLAUDE),
        AgentKind::Agy => Some(&AGY),
        AgentKind::Codex => Some(&CODEX),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agents_md_has_the_bots_rules_then_the_owners_and_its_keys() {
        let dir = tempfile::tempdir().expect("dir");
        let rules = dir.path().join(".claude").join("rules");
        std::fs::create_dir_all(&rules).expect("rules");
        std::fs::write(rules.join("botloft.md"), "# You are Scout\n").expect("bot");
        std::fs::write(rules.join("keys.md"), "# Your keys\n").expect("keys");
        std::fs::write(rules.join("main-assistant.md"), "# The main one\n").expect("main");
        crate::workspace::write_owner_rules(dir.path(), "Answer in Portuguese.").expect("owner");

        write_agents_md(dir.path(), "\n## Your own tools\n").expect("write");
        let text = std::fs::read_to_string(dir.path().join("AGENTS.md")).expect("AGENTS.md");
        let at = |part: &str| {
            text.find(part)
                .unwrap_or_else(|| panic!("{part} in {text}"))
        };
        assert!(at("# You are Scout") < at("# The main one"));
        assert!(at("# The main one") < at("Answer in Portuguese."));
        assert!(at("Answer in Portuguese.") < at("# Your keys"));
        assert!(at("# Your keys") < at("## Your own tools"));
    }
}
