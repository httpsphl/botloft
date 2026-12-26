//! OpenAI's Codex as an agent (spec 30), through `codex app-server`: one
//! process per bot, JSON-RPC on stdin and stdout. Experimental. The thread
//! runs in a read-only sandbox; whatever needs more is asked of the owner in
//! the chat (`codex_decoder.rs`).

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{AgentKind, AgentUsage};
use bytes::Bytes;

use super::codex_decoder::CodexDecoder;
use super::codex_short::{Server, arguments};
use super::codex_wire::{CodexControl, Shared};
use super::{Agent, AttachInput, LaunchFiles, LaunchPlan, OutputDecoder, Turn};
use crate::runtime::ProcessControl;

pub struct CodexAgent;

impl Agent for CodexAgent {
    fn kind(&self) -> AgentKind {
        AgentKind::Codex
    }

    fn locate(&self, configured: &str, _claude: Option<&Path>) -> io::Result<PathBuf> {
        let configured = configured.trim();
        if !configured.is_empty() {
            return Ok(PathBuf::from(configured));
        }
        // The desktop app keeps the executable in a folder named by a hash.
        let mut first = Vec::new();
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let bin = PathBuf::from(local)
                .join("OpenAI")
                .join("Codex")
                .join("bin");
            let mut found: Vec<_> = std::fs::read_dir(bin)
                .into_iter()
                .flatten()
                .flatten()
                .map(|entry| entry.path())
                .filter(|dir| dir.join("codex.exe").is_file())
                .collect();
            found.sort_by_key(|dir| {
                std::fs::metadata(dir.join("codex.exe"))
                    .and_then(|m| m.modified())
                    .ok()
            });
            first.extend(found.into_iter().rev());
        }
        super::find::program("codex", Some("@openai/codex"), &first).ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::NotFound,
                "codex was not found; install Codex or set codex_path in config.toml",
            )
        })
    }

    fn signed_in(&self, program: &Path) -> io::Result<bool> {
        super::codex_models::signed_in(program)
    }

    fn plan_usage(&self, program: &Path, now_ms: i64) -> io::Result<Option<AgentUsage>> {
        super::codex_usage::read(program, now_ms)
    }

    fn args(&self, _plan: &LaunchPlan<'_>) -> Vec<OsString> {
        arguments(&without_the_owners())
    }

    fn login_files(&self) -> &'static [&'static str] {
        &[".codex/auth.json"]
    }

    fn extra_env(&self, _workspace: &Path) -> Vec<(OsString, OsString)> {
        Vec::new()
    }

    fn write_launch_files(&self, files: &LaunchFiles<'_>) -> io::Result<()> {
        super::write_agents_md(files.workspace, super::pictures::RULES)
    }

    fn speaks_control(&self) -> bool {
        false
    }

    fn can_compact(&self) -> bool {
        true
    }

    fn can_interrupt(&self) -> bool {
        true
    }

    fn encode_turn(&self, _uuid: &str, turn: &Turn) -> Bytes {
        // The wrapper turns this neutral line into a `turn/start`.
        super::neutral_turn_with_images(turn)
    }

    fn decoder(&self) -> Box<dyn OutputDecoder> {
        // Not used: `attach` makes the decoder, which needs the process.
        Box::new(super::Silent)
    }

    fn attach(
        &self,
        control: Box<dyn ProcessControl>,
        input: AttachInput,
    ) -> (Box<dyn ProcessControl>, Box<dyn OutputDecoder>) {
        let fenced = input.fenced.clone();
        let shared = Shared::begin(control, input);
        let decoder = CodexDecoder::new(Arc::clone(&shared), fenced);
        (Box::new(CodexControl { shared }), Box::new(decoder))
    }
}

/// What is switched off in the owner's configuration.
pub(super) fn without_the_owners() -> Vec<String> {
    let mut off = vec![
        // The owner's own apps, hooks, plugins and notifier are theirs
        // (spec 30.3); their MCP servers go by name below.
        "features.apps=false".to_owned(),
        "features.hooks=false".to_owned(),
        "features.plugins=false".to_owned(),
        // A goal makes Codex start turns by itself, with nobody asking.
        "features.goals=false".to_owned(),
        "notify=[]".to_owned(),
    ];
    off.extend(
        owner_mcp_servers()
            .into_iter()
            .map(|name| format!("mcp_servers.{name}.enabled=false")),
    );
    off
}

/// What Codex answers to `prompt` in a short run of its own, apart from every
/// conversation: `command` is the program, in the owner's environment.
pub(crate) fn codex_says(
    command: Command,
    folder: &Path,
    model: Option<&str>,
    system: &str,
    prompt: &str,
    limit: Duration,
) -> io::Result<String> {
    Server::start(command, &without_the_owners(), limit)?.one_turn(folder, model, system, prompt)
}

fn owner_home() -> Option<PathBuf> {
    codex_home(
        std::env::var_os("CODEX_HOME"),
        crate::platform::agents_home(),
    )
}

/// The names of the MCP servers in the owner's `config.toml`, to switch off.
fn owner_mcp_servers() -> Vec<String> {
    owner_home()
        .map(|home| mcp_servers_in(&home))
        .unwrap_or_default()
}

/// Whether commands run in a sandbox: always outside Windows, and there only
/// with one named in the owner's configuration.
pub(super) fn sandboxed() -> bool {
    !cfg!(windows) || owner_home().is_some_and(|home| names_a_sandbox(&home))
}

fn names_a_sandbox(codex_home: &Path) -> bool {
    configuration(codex_home).is_some_and(|config| {
        config
            .get("windows")
            .and_then(|windows| windows.get("sandbox"))
            .is_some()
    })
}

fn configuration(codex_home: &Path) -> Option<toml_edit::DocumentMut> {
    std::fs::read_to_string(codex_home.join("config.toml"))
        .ok()?
        .parse()
        .ok()
}

/// Where Codex keeps the owner's configuration: `CODEX_HOME`, or `.codex`
/// in the home folder (`USERPROFILE` on Windows, `HOME` elsewhere).
pub(crate) fn codex_home(set: Option<OsString>, home: Option<PathBuf>) -> Option<PathBuf> {
    set.filter(|set| !set.is_empty())
        .map(PathBuf::from)
        .or_else(|| home.map(|home| home.join(".codex")))
}

/// The MCP servers named in the `config.toml` of `codex_home`.
fn mcp_servers_in(codex_home: &Path) -> Vec<String> {
    let Some(document) = configuration(codex_home) else {
        return Vec::new();
    };
    document
        .get("mcp_servers")
        .and_then(toml_edit::Item::as_table_like)
        .map(|servers| {
            servers
                .iter()
                .map(|(name, _)| name.to_owned())
                // A name that is not plain would need quoting in the flag.
                .filter(|name| {
                    name.chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                })
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_owners_servers_are_found_in_the_home_folder_on_every_system() {
        let home = tempfile::tempdir().expect("home");
        let codex = home.path().join(".codex");
        std::fs::create_dir_all(&codex).expect("codex");
        std::fs::write(
            codex.join("config.toml"),
            "[mcp_servers.node_repl]\ncommand = \"node\"\n[mcp_servers.\"has space\"]\ncommand = \"x\"\n",
        )
        .expect("config");

        // No `CODEX_HOME`: the home folder's `.codex`, which is what was
        // missed outside Windows, where there is no `USERPROFILE`.
        let found = codex_home(None, Some(home.path().to_path_buf())).expect("home");
        assert_eq!(found, codex);
        assert_eq!(mcp_servers_in(&found), ["node_repl"]);
        let set = Some(OsString::from("/elsewhere"));
        assert_eq!(
            codex_home(set, Some(home.path().to_path_buf())),
            Some(PathBuf::from("/elsewhere"))
        );
        let empty = Some(OsString::new());
        assert_eq!(codex_home(empty, None), None);
    }

    #[test]
    fn a_sandbox_is_the_one_the_owners_configuration_names() {
        let home = tempfile::tempdir().expect("home");
        assert!(!names_a_sandbox(home.path()));
        let config = home.path().join("config.toml");
        std::fs::write(&config, "model = \"m\"\n").expect("config");
        assert!(!names_a_sandbox(home.path()));
        std::fs::write(&config, "[windows]\nsandbox = \"elevated\"\n").expect("config");
        assert!(names_a_sandbox(home.path()));
    }
}
