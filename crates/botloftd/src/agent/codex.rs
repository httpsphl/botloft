//! OpenAI's Codex as an agent (spec 30), through `codex app-server`: one
//! process per bot, JSON-RPC on stdin and stdout. Experimental. The thread
//! runs in a read-only sandbox; whatever needs more is asked of the owner in
//! the chat (`codex_decoder.rs`).

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use botloft_core::protocol::AgentKind;
use bytes::Bytes;
use serde_json::Value;

use super::codex_decoder::CodexDecoder;
use super::codex_wire::{CodexControl, Shared};
use super::{Agent, AttachInput, LaunchFiles, LaunchPlan, OutputDecoder, Turn};
use crate::runtime::ProcessControl;
use crate::seat::Seat;
use crate::state::Daemon;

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

    fn args(&self, _plan: &LaunchPlan<'_>) -> Vec<OsString> {
        let mut overrides = vec![
            // The owner's own apps, hooks, plugins and notifier are theirs
            // (spec 30.3); their MCP servers go by name below.
            "features.apps=false".to_owned(),
            "features.hooks=false".to_owned(),
            "features.plugins=false".to_owned(),
            "notify=[]".to_owned(),
        ];
        overrides.extend(
            owner_mcp_servers()
                .into_iter()
                .map(|name| format!("mcp_servers.{name}.enabled=false")),
        );
        let mut args = vec![OsString::from("app-server")];
        for value in overrides {
            args.push("-c".into());
            args.push(value.into());
        }
        args
    }

    fn login_files(&self) -> &'static [&'static str] {
        &[".codex/auth.json"]
    }

    fn extra_env(&self, _workspace: &Path) -> Vec<(OsString, OsString)> {
        Vec::new()
    }

    fn write_launch_files(&self, files: &LaunchFiles<'_>) -> io::Result<()> {
        super::copy_rules_to_agents_md(files.workspace)
    }

    fn speaks_control(&self) -> bool {
        false
    }

    fn can_compact(&self) -> bool {
        true
    }

    fn encode_turn(&self, _uuid: &str, turn: &Turn) -> Bytes {
        // The wrapper turns this neutral line into a `turn/start`.
        super::neutral_turn_with_images(turn)
    }

    fn decoder(&self) -> Box<dyn OutputDecoder> {
        // Not used: `attach` makes the decoder, which needs the process.
        Box::new(Silent)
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

struct Silent;

impl OutputDecoder for Silent {
    fn live_text<'a>(&mut self, _event: &'a Value) -> Option<&'a str> {
        None
    }

    fn handle(&mut self, _daemon: &Arc<Daemon>, _bot: &Seat, _generation: u64, _event: &Value) {}
}

/// The names of the MCP servers in the owner's `config.toml`, to switch off.
fn owner_mcp_servers() -> Vec<String> {
    codex_home(
        std::env::var_os("CODEX_HOME"),
        crate::platform::agents_home(),
    )
    .map(|home| mcp_servers_in(&home))
    .unwrap_or_default()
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
    let Ok(text) = std::fs::read_to_string(codex_home.join("config.toml")) else {
        return Vec::new();
    };
    let Ok(document) = text.parse::<toml_edit::DocumentMut>() else {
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
}
