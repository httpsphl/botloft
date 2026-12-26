//! Google's Antigravity as an agent (spec 30.3), through `agy acp`: one
//! process per bot that speaks the Agent Client Protocol. Experimental.
//!
//! It runs in the owner's own home, so their sign-in holds, with
//! `--gemini-dir` pointing at a folder of the bot,
//! `<bot folder>/.botloft/agy-home/.gemini`: the settings, rules, plugins, MCP
//! servers and conversations of the owner's own Antigravity stay out, and the
//! bot's are its own.

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{AgentKind, AgentUsage};
use bytes::Bytes;

use super::agy_decoder::AgyDecoder;
use super::agy_pictures::Pictures;
use super::agy_settings::{gemini_dir, own_settings, set_aside, settings};
use super::agy_wire::{AgyControl, Shared};
use super::{Agent, AttachInput, LaunchFiles, LaunchPlan, OutputDecoder, Turn, pictures};
use crate::runtime::ProcessControl;
use crate::workspace;

/// What only a bot on Antigravity needs to hear, after the bot's rules.
const RULES: &str = "
## Your own tools

- To do something later or again, use Botloft's `schedule_routine`. Never use your own `schedule`:
  it is forgotten when your process stops.
- To ask the owner something, use Botloft's `ask_owner`. Never use your own `ask_question`.
- While your helper makes a picture, write only `...` and nothing else: the owner sees it being
  made. Several pictures take a helper each, all called at once.
";

/// Antigravity ends a call to a tool at 180 s, whatever its session asks for
/// (seen on 1.6.4): Botloft answers before that.
const TOOL_PATIENCE: Duration = Duration::from_secs(150);

pub struct AgyAgent;

impl Agent for AgyAgent {
    fn kind(&self) -> AgentKind {
        AgentKind::Agy
    }

    fn locate(&self, configured: &str, _claude: Option<&Path>) -> io::Result<PathBuf> {
        let configured = configured.trim();
        if !configured.is_empty() {
            return Ok(PathBuf::from(configured));
        }
        let mut first = Vec::new();
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            first.push(PathBuf::from(local).join("agy").join("bin"));
        }
        super::find::program("agy", None, &first).ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::NotFound,
                "agy was not found; install Antigravity or set agy_path in config.toml",
            )
        })
    }

    fn needs(&self, version: &str) -> Option<String> {
        // "agy 1.6.3" or only the number.
        version.split_whitespace().find_map(super::agy_acp::needs)
    }

    fn signed_in(&self, program: &Path) -> io::Result<bool> {
        super::agy_cli::signed_in(program)
    }

    fn plan_usage(&self, program: &Path, now_ms: i64) -> io::Result<Option<AgentUsage>> {
        super::agy_usage::read(program, now_ms)
    }

    fn args(&self, plan: &LaunchPlan<'_>) -> Vec<OsString> {
        // `<bot folder>/.botloft/mcp.json`: the folder is two up.
        let workspace = plan.mcp_config.ancestors().nth(2).unwrap_or(Path::new(""));
        // The crew's work folder is not one of `agy`'s own with `--add-dir`:
        // it would run the hooks and servers of a project the owner only
        // opened. The settings let the bot read it.
        vec![
            "acp".into(),
            "--gemini-dir".into(),
            gemini_dir(workspace).into_os_string(),
            // What the owner chose about it is in their own settings, which
            // are not read here.
            "--disable-telemetry".into(),
        ]
    }

    fn extra_env(&self, _workspace: &Path) -> Vec<(OsString, OsString)> {
        Vec::new()
    }

    fn write_launch_files(&self, files: &LaunchFiles<'_>) -> io::Result<()> {
        let [settings_file, config] = own_settings(files.workspace);
        std::fs::create_dir_all(&config)?;
        if let Some(cli) = settings_file.parent() {
            std::fs::create_dir_all(cli)?;
        }
        // Botloft's server goes in the session. An older version wrote it
        // here, with a token that is no longer good.
        match std::fs::remove_file(config.join("mcp_config.json")) {
            Err(err) if err.kind() != io::ErrorKind::NotFound => return Err(err),
            _ => {}
        }
        set_aside(files.workspace)?;
        // Whole at every moment: another conversation of the bot may be
        // reading them, and the fence is in the first.
        let settings = serde_json::to_vec_pretty(&settings(files))?;
        workspace::write_atomic(&settings_file, &settings)?;
        super::write_agents_md(files.workspace, &format!("{RULES}{}", pictures::RULES))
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

    fn tool_patience(&self) -> Option<Duration> {
        Some(TOOL_PATIENCE)
    }

    fn encode_turn(&self, _uuid: &str, turn: &Turn) -> Bytes {
        super::neutral_turn_with_images(turn)
    }

    fn decoder(&self) -> Box<dyn OutputDecoder> {
        // The real one needs the conversation with the process (`attach`).
        Box::new(super::Silent)
    }

    fn attach(
        &self,
        control: Box<dyn ProcessControl>,
        input: AttachInput,
    ) -> (Box<dyn ProcessControl>, Box<dyn OutputDecoder>) {
        let mut fenced = input.fenced.clone();
        fenced.extend(own_settings(&input.workspace));
        let work_folder = input.work_folder.clone();
        let pictures = Pictures::new(&input.workspace);
        let shared = Shared::begin(control, input);
        let decoder = AgyDecoder::new(Arc::clone(&shared), fenced, work_folder, pictures);
        (Box::new(AgyControl { shared }), Box::new(decoder))
    }
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;
    use crate::agent::TurnImage;

    #[test]
    fn a_turn_carries_its_images() {
        let turn = Turn {
            text: "hi".into(),
            images: vec![TurnImage {
                media_type: "image/png".into(),
                data: "AAAA".into(),
            }],
        };
        let line = AgyAgent.encode_turn("ignored", &turn);
        assert!(line.ends_with(b"\n"));
        let json: Value = serde_json::from_slice(&line).expect("json");
        assert_eq!(json["message"]["content"][0]["text"], "hi");
        assert_eq!(json["message"]["content"][1]["data"], "AAAA");
    }
}
