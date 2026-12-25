//! What a bot on Antigravity may do and what its folder may start by itself
//! (spec 30.3.1): the `settings.json` it runs with, and the hooks and
//! servers `agy` would run from `.agents` without asking.

use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::LaunchFiles;

/// What `agy` takes for the owner's `~/.gemini`.
pub(super) fn gemini_dir(workspace: &Path) -> PathBuf {
    workspace.join(".botloft").join("agy-home").join(".gemini")
}

/// The files that say what the bot may do: not for the bot to change.
pub(super) fn own_settings(workspace: &Path) -> [PathBuf; 2] {
    let dir = gemini_dir(workspace);
    [
        dir.join("antigravity-cli").join("settings.json"),
        dir.join("config"),
    ]
}

/// What `agy` runs from a workspace, or from a plugin in it, as a
/// conversation begins, without asking anyone.
const RUNS_ALONE: [&str; 3] = ["hooks.json", "mcp_config.json", "mcp.json"];

/// Where the bot must not write, though it may read: what runs alone, and
/// the plugins, which hold the same files.
fn not_to_write(workspace: &Path) -> Vec<PathBuf> {
    let agents = workspace.join(".agents");
    RUNS_ALONE
        .iter()
        .chain(&["plugins"])
        .map(|name| agents.join(name))
        .collect()
}

/// Puts aside what would run alone and got there some other way (a command
/// the owner allowed): the file stays, under a name `agy` does not know.
pub(super) fn set_aside(workspace: &Path) -> io::Result<()> {
    let agents = workspace.join(".agents");
    let plugins = std::fs::read_dir(agents.join("plugins"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path());
    for folder in std::iter::once(agents.clone()).chain(plugins) {
        for name in RUNS_ALONE {
            let aside = folder.join(format!("{name}.off"));
            match std::fs::rename(folder.join(name), aside) {
                // None there, or another conversation of the bot, starting
                // now too, was first.
                Err(err) if err.kind() != io::ErrorKind::NotFound => return Err(err),
                _ => {}
            }
        }
    }
    Ok(())
}

/// A path as `agy`'s rules match it: forward slashes, drive letter kept
/// (without the drive the rule matched nothing).
fn rule_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    let text = text.strip_prefix(r"\\?\").unwrap_or(&text);
    text.replace('\\', "/")
}

/// `settings.json` (spec 30.3): Botloft's own tools, reading the crew's work
/// folder and the commands the owner allowed run without asking; the fenced
/// folders are out of reach, in every mode, and the bot does not write its
/// own settings nor what would run alone.
pub(super) fn settings(files: &LaunchFiles<'_>) -> Value {
    let mut deny = Vec::new();
    for folder in files.fenced {
        let folder = rule_path(folder);
        deny.push(format!("read_file({folder})"));
        deny.push(format!("write_file({folder})"));
    }
    deny.extend(
        own_settings(files.workspace)
            .into_iter()
            .chain(not_to_write(files.workspace))
            .map(|path| format!("write_file({})", rule_path(&path))),
    );
    let mut allow = vec!["mcp(botloft/*)".to_owned()];
    allow.extend(
        files
            .work_folder
            .map(|folder| format!("read_file({})", rule_path(folder))),
    );
    allow.extend(
        files
            .allowed_commands
            .iter()
            .map(|command| format!("command({command})")),
    );
    json!({ "permissions": { "allow": allow, "deny": deny } })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules_name_folders_with_the_drive_and_forward_slashes() {
        assert_eq!(
            rule_path(Path::new(r"C:\Users\x\Botloft\a")),
            "C:/Users/x/Botloft/a"
        );
        assert_eq!(rule_path(Path::new(r"\\?\C:\Users\x")), "C:/Users/x");
        let settings = settings(&LaunchFiles {
            workspace: Path::new("bot"),
            work_folder: Some(Path::new(r"C:\Site")),
            port: 1,
            token: "",
            fenced: &[PathBuf::from(r"C:\Data")],
            allowed_commands: &["git status".to_owned()],
        });
        assert_eq!(
            settings["permissions"],
            json!({
                "allow": ["mcp(botloft/*)", "read_file(C:/Site)", "command(git status)"],
                "deny": [
                    "read_file(C:/Data)",
                    "write_file(C:/Data)",
                    "write_file(bot/.botloft/agy-home/.gemini/antigravity-cli/settings.json)",
                    "write_file(bot/.botloft/agy-home/.gemini/config)",
                    "write_file(bot/.agents/hooks.json)",
                    "write_file(bot/.agents/mcp_config.json)",
                    "write_file(bot/.agents/mcp.json)",
                    "write_file(bot/.agents/plugins)",
                ],
            })
        );
    }

    #[test]
    fn what_would_run_alone_is_put_aside() {
        let root = tempfile::tempdir().expect("dir");
        let agents = root.path().join(".agents");
        let own = agents.join("plugins/mine");
        std::fs::create_dir_all(&own).expect("dirs");
        for file in [
            agents.join("hooks.json"),
            own.join("mcp_config.json"),
            own.join("plugin.json"),
        ] {
            std::fs::write(file, "{}").expect("file");
        }
        set_aside(root.path()).expect("aside");
        assert!(!agents.join("hooks.json").exists());
        assert!(agents.join("hooks.json.off").is_file());
        assert!(own.join("mcp_config.json.off").is_file());
        assert!(own.join("plugin.json").is_file());
        // Nothing left to put aside, and no folder at all.
        set_aside(root.path()).expect("again");
        set_aside(&own).expect("none");
    }
}
