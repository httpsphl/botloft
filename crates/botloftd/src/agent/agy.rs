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

use botloft_core::protocol::AgentKind;
use bytes::Bytes;
use serde_json::{Value, json};

use super::agy_decoder::AgyDecoder;
use super::agy_wire::{AgyControl, Shared};
use super::{Agent, AttachInput, LaunchFiles, LaunchPlan, OutputDecoder, Turn};
use crate::runtime::ProcessControl;

/// What `agy` takes for the owner's `~/.gemini`.
fn gemini_dir(workspace: &Path) -> PathBuf {
    workspace.join(".botloft").join("agy-home").join(".gemini")
}

/// The files that say what the bot may do: not for the bot to change.
fn own_settings(workspace: &Path) -> [PathBuf; 2] {
    let dir = gemini_dir(workspace);
    [
        dir.join("antigravity-cli").join("settings.json"),
        dir.join("config"),
    ]
}

/// What only a bot on Antigravity needs to hear, after the bot's rules.
const RULES: &str = "
## Your own tools

- To do something later or again, use Botloft's `schedule_routine`. Never use your own `schedule`:
  it is forgotten when your process stops.
- To ask the owner something, use Botloft's `ask_owner`. Never use your own `ask_question`.
";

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

    fn args(&self, plan: &LaunchPlan<'_>) -> Vec<OsString> {
        // `<bot folder>/.botloft/mcp.json`: the folder is two up.
        let workspace = plan.mcp_config.ancestors().nth(2).unwrap_or(Path::new(""));
        let mut args: Vec<OsString> = vec![
            "acp".into(),
            "--gemini-dir".into(),
            gemini_dir(workspace).into_os_string(),
            // What the owner chose about it is in their own settings, which
            // are not read here.
            "--disable-telemetry".into(),
        ];
        if let Some(folder) = plan.work_folder {
            args.push("--add-dir".into());
            args.push(folder.as_os_str().to_owned());
        }
        args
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
        let settings = settings(
            files.fenced,
            &own_settings(files.workspace),
            files.allowed_commands,
        );
        std::fs::write(
            &settings_file,
            serde_json::to_string_pretty(&settings).unwrap_or_default(),
        )?;
        super::copy_rules_to_agents_md(files.workspace)?;
        let rules = files.workspace.join("AGENTS.md");
        if let Ok(mut text) = std::fs::read_to_string(&rules) {
            text.push_str(RULES);
            std::fs::write(rules, text)?;
        }
        Ok(())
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
        let shared = Shared::begin(control, input);
        let decoder = AgyDecoder::new(Arc::clone(&shared), fenced);
        (Box::new(AgyControl { shared }), Box::new(decoder))
    }
}

/// A path as `agy`'s rules match it: forward slashes, drive letter kept
/// (without the drive the rule matched nothing).
fn rule_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    let text = text.strip_prefix(r"\\?\").unwrap_or(&text);
    text.replace('\\', "/")
}

/// `settings.json` (spec 30.3): Botloft's own tools and the commands the
/// owner allowed run without asking; the fenced folders are out of reach, in
/// every mode, and so are the bot's own settings, `own`.
fn settings(fenced: &[PathBuf], own: &[PathBuf], commands: &[String]) -> Value {
    let mut deny = Vec::new();
    for folder in fenced {
        let folder = rule_path(folder);
        deny.push(format!("read_file({folder})"));
        deny.push(format!("write_file({folder})"));
    }
    deny.extend(
        own.iter()
            .map(|path| format!("write_file({})", rule_path(path))),
    );
    let mut allow = vec!["mcp(botloft/*)".to_owned()];
    allow.extend(commands.iter().map(|command| format!("command({command})")));
    json!({ "permissions": { "allow": allow, "deny": deny } })
}

#[cfg(test)]
mod tests {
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

    #[test]
    fn rules_name_folders_with_the_drive_and_forward_slashes() {
        assert_eq!(
            rule_path(Path::new(r"C:\Users\x\Botloft\a")),
            "C:/Users/x/Botloft/a"
        );
        assert_eq!(rule_path(Path::new(r"\\?\C:\Users\x")), "C:/Users/x");
        let settings = settings(
            &[PathBuf::from(r"C:\Data")],
            &[PathBuf::from(r"C:\Bot\settings.json")],
            &["git status".to_owned()],
        );
        assert_eq!(
            settings["permissions"],
            json!({
                "allow": ["mcp(botloft/*)", "command(git status)"],
                "deny": [
                    "read_file(C:/Data)",
                    "write_file(C:/Data)",
                    "write_file(C:/Bot/settings.json)",
                ],
            })
        );
    }
}
