//! Copies of plugins (spec 41.3): Botloft's own copy of each plugin given to
//! an agent, and the copy in the agent's own folder of plugins. A copy never
//! follows a link, leaves the plugin's MCP servers and mods out, and has a
//! mark with a print of what it was copied from, so an unchanged plugin is
//! not copied again and Botloft only ever replaces or removes what it put
//! there.

use std::io;
use std::path::{Path, PathBuf};

use botloft_core::protocol::AgentKind;
use serde_json::Value;
use tracing::warn;

use super::adapt::{self, adapt};
use super::files::{self, MARK};
use super::mods;

/// In the mark of a copy without the plugin's downloaded packages.
const WITHOUT_PACKAGES: &str = "without its packages";
/// In the mark of a copy of a plugin that has mods.
const WITHOUT_MODS: &str = "without its mods";
/// Where a plugin says what Claude Code runs by itself: hooks, language
/// servers and monitors (spec 19).
const RUNS_ALONE: [&str; 3] = ["hooks/hooks.json", ".lsp.json", "monitors/monitors.json"];

fn mark_of(dir: &Path) -> Option<String> {
    std::fs::read_to_string(dir.join(MARK)).ok()
}

pub(super) fn is_ours(dir: &Path) -> bool {
    dir.join(MARK).is_file()
}

fn mark_says(dir: &Path, what: &str) -> bool {
    mark_of(dir).is_some_and(|mark| mark.lines().any(|line| line == what))
}

/// Whether the copy in `dir` was made without the plugin's packages.
pub(super) fn is_without_packages(dir: &Path) -> bool {
    mark_says(dir, WITHOUT_PACKAGES)
}

/// Whether the plugin copied in `dir` had mods, which stayed out.
pub(super) fn is_without_mods(dir: &Path) -> bool {
    mark_says(dir, WITHOUT_MODS)
}

/// Puts a copy of the plugin in `from` at `to`, marked, unless `to` already
/// is a copy of it as it is now. Whatever was at `to` goes: callers check
/// that it was Botloft's. Without its downloaded packages, nothing in it
/// runs by itself either: a hook that needs them would fail in every turn,
/// or download them again for each agent.
pub(super) fn copy_plugin(from: &Path, to: &Path, packages: bool) -> io::Result<()> {
    if packages {
        return copy_changed(from, to, true, "", |_| Ok(()));
    }
    copy_changed(from, to, false, &format!("{WITHOUT_PACKAGES}\n"), quiet)
}

/// The same, with `change` done to the copy before it takes its place;
/// `how` tells copies changed in another way apart.
fn copy_changed(
    from: &Path,
    to: &Path,
    packages: bool,
    how: &str,
    change: impl FnOnce(&Path) -> io::Result<()>,
) -> io::Result<()> {
    let print = files::print(from, packages)?;
    let mut mark = format!("Copied by Botloft (spec 41.3).\nfrom {print}\n{how}");
    // In the mark, so the copies made with the mods in them are made again.
    if mods::brings(from) {
        mark.push_str(WITHOUT_MODS);
        mark.push('\n');
    }
    if mark_of(to).as_deref() == Some(mark.as_str()) {
        return Ok(());
    }
    // Next to it, with a dot, so a half-made copy is never taken for it.
    let name = to.file_name().unwrap_or_default().to_string_lossy();
    let staging = to.with_file_name(format!(".{name}.botloft-new"));
    if staging.exists() {
        std::fs::remove_dir_all(&staging)?;
    }
    let copied = files::copy(from, &staging, packages)
        .and_then(|()| without(&staging, &["mcpServers", "channels"]))
        .and_then(|()| mods::take_out(&staging))
        .and_then(|()| change(&staging))
        .and_then(|()| std::fs::write(staging.join(MARK), &mark));
    if let Err(err) = copied {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(err);
    }
    if to.exists() {
        std::fs::remove_dir_all(to)?;
    }
    std::fs::rename(&staging, to)
}

/// The copy in `dir` with nothing that Claude Code runs by itself.
fn quiet(dir: &Path) -> io::Result<()> {
    for file in RUNS_ALONE {
        adapt::remove(&dir.join(file))?;
    }
    without(dir, &["hooks", "lspServers", "monitors"])
}

/// The copy's manifest without `keys`, at its top or among the experimental
/// ones.
fn without(dir: &Path, keys: &[&str]) -> io::Result<()> {
    let path = dir.join(".claude-plugin").join("plugin.json");
    let Ok(bytes) = std::fs::read(&path) else {
        return Ok(());
    };
    let Ok(Value::Object(mut manifest)) = serde_json::from_slice::<Value>(&bytes) else {
        // Claude Code will say what is wrong with it (spec 41.4).
        return Ok(());
    };
    let mut gone = 0;
    for key in keys {
        gone += usize::from(manifest.remove(*key).is_some());
        if let Some(Value::Object(more)) = manifest.get_mut("experimental") {
            gone += usize::from(more.remove(*key).is_some());
        }
    }
    if gone > 0 {
        let text = serde_json::to_vec_pretty(&manifest).map_err(io::Error::other)?;
        std::fs::write(&path, text)?;
    }
    Ok(())
}

/// The folder where `agent` has its plugins holds Botloft's copies of
/// `chosen`, from `library`, and none of the others Botloft put there or
/// where another engine has them. A folder of the same name that the agent
/// made stays as it is. Answers the copies, by name.
pub(super) fn sync(
    library: &Path,
    workspace: &Path,
    agent: AgentKind,
    chosen: &[String],
) -> io::Result<Vec<(String, PathBuf)>> {
    let dir = super::folder(workspace, agent);
    for each in super::folders(workspace) {
        for entry in std::fs::read_dir(&each).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let path = entry.path();
            if is_ours(&path) && (each != dir || !chosen.contains(&name)) {
                std::fs::remove_dir_all(&path)?;
            }
        }
    }
    let mut loaded = Vec::new();
    for name in chosen {
        let from = library.join(name);
        if !from.is_dir() {
            continue;
        }
        let to = dir.join(name);
        if to.exists() && !is_ours(&to) {
            warn!("an agent has a plugin folder of its own with the name of one it was given");
            continue;
        }
        std::fs::create_dir_all(&dir)?;
        // One plugin that cannot be copied does not keep the agent from
        // starting with the others.
        let how = match agent {
            AgentKind::Claude => String::new(),
            // The copy has its own path written in it.
            _ => format!(
                "for {} {} at {}\n",
                agent.as_str(),
                adapt::VERSION,
                to.display()
            ),
        };
        match copy_changed(&from, &to, true, &how, |copy| adapt(copy, &to, name, agent)) {
            Ok(()) => loaded.push((name.clone(), to)),
            Err(err) => warn!("could not give an agent a plugin: {err}"),
        }
    }
    Ok(loaded)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(dir: &Path, path: &str, text: &str) {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        std::fs::write(path, text).expect("write");
    }

    fn plugin(dir: &Path) {
        write(
            dir,
            ".claude-plugin/plugin.json",
            r#"{"name":"kit","mcpServers":{"api":{}},"channels":[{"server":"api"}]}"#,
        );
        write(dir, "skills/review/SKILL.md", "review v1");
        write(dir, "refs/note.md", "note");
        write(dir, ".mcp.json", "{}");
        write(dir, ".in_use/lock", "session");
        write(dir, ".git/HEAD", "ref");
    }

    #[test]
    fn a_copy_leaves_the_servers_out_and_is_made_again_only_when_the_plugin_changed() {
        let root = tempfile::tempdir().expect("dir");
        let (from, to) = (root.path().join("kit"), root.path().join("library/kit"));
        plugin(&from);
        std::fs::create_dir_all(to.parent().expect("parent")).expect("library");
        copy_plugin(&from, &to, true).expect("copy");
        assert!(is_ours(&to));
        assert!(to.join("refs/note.md").is_file());
        for gone in [".mcp.json", ".in_use", ".git"] {
            assert!(!to.join(gone).exists(), "{gone}");
        }
        let manifest =
            std::fs::read_to_string(to.join(".claude-plugin/plugin.json")).expect("json");
        assert!(
            manifest.contains("\"kit\"") && !manifest.contains("mcpServers"),
            "{manifest}"
        );
        assert!(!manifest.contains("channels"), "{manifest}");

        // Unchanged, the copy stays as it is: a file put in it survives.
        write(&to, "left.txt", "here");
        copy_plugin(&from, &to, true).expect("again");
        assert!(to.join("left.txt").is_file());
        // A change in the plugin makes a new copy.
        write(&from, "skills/review/SKILL.md", "review v2, longer");
        copy_plugin(&from, &to, true).expect("changed");
        assert!(!to.join("left.txt").exists());
        let skill = std::fs::read_to_string(to.join("skills/review/SKILL.md")).expect("skill");
        assert_eq!(skill, "review v2, longer");
    }

    #[test]
    fn without_its_packages_nothing_in_a_copy_runs_by_itself() {
        let root = tempfile::tempdir().expect("dir");
        let (from, to) = (root.path().join("kit"), root.path().join("copy"));
        write(
            &from,
            ".claude-plugin/plugin.json",
            r#"{"name":"kit","hooks":"./more.json","lspServers":{"go":{}},
                "experimental":{"monitors":[],"themes":"./themes"}}"#,
        );
        write(&from, "skills/review/SKILL.md", "review");
        write(&from, "hooks/start.mjs", "a skill may run it too");
        write(&from, "node_modules/dep/index.js", "dep");
        for file in RUNS_ALONE {
            write(&from, file, "{}");
        }
        copy_plugin(&from, &to, true).expect("whole");
        assert!(to.join("node_modules/dep/index.js").is_file());
        assert!(RUNS_ALONE.iter().all(|file| to.join(file).is_file()));
        assert!(!is_without_packages(&to));

        // Too big now, it is copied again though nothing else changed.
        copy_plugin(&from, &to, false).expect("without");
        assert!(is_without_packages(&to) && is_ours(&to));
        assert!(!to.join("node_modules").exists());
        assert!(!RUNS_ALONE.iter().any(|file| to.join(file).exists()));
        assert!(to.join("hooks/start.mjs").is_file());
        assert!(to.join("skills/review/SKILL.md").is_file());
        let manifest = std::fs::read(to.join(".claude-plugin/plugin.json")).expect("json");
        let manifest: Value = serde_json::from_slice(&manifest).expect("manifest");
        let left = serde_json::json!({"name": "kit", "experimental": {"themes": "./themes"}});
        assert_eq!(manifest, left);
    }

    #[test]
    fn the_agent_gets_marked_copies_and_keeps_its_own_folders() {
        let root = tempfile::tempdir().expect("dir");
        let library = root.path().join("library");
        let workspace = root.path().join("bot");
        plugin(&library.join("kit"));
        plugin(&library.join("data"));
        // A plugin folder the agent made itself, with a name it was given.
        write(&workspace, ".claude/plugins/data/own.md", "its own");
        let both = ["data".to_owned(), "kit".to_owned()];
        let loaded = sync(&library, &workspace, AgentKind::Claude, &both).expect("sync");
        let kit = workspace.join(".claude/plugins/kit");
        assert_eq!(loaded, [("kit".to_owned(), kit.clone())]);
        assert!(kit.join("skills/review/SKILL.md").is_file());
        assert!(workspace.join(".claude/plugins/data/own.md").is_file());

        // On another engine they go where that one looks, in its own way.
        let moved = sync(&library, &workspace, AgentKind::Codex, &both).expect("codex");
        assert_eq!(moved.len(), 2);
        assert!(!kit.exists());
        let there = workspace.join(".agents/plugins/kit");
        assert!(there.join("plugin.json").is_file());

        let none = sync(&library, &workspace, AgentKind::Claude, &[]).expect("none");
        assert!(none.is_empty() && !there.exists());
        assert!(workspace.join(".claude/plugins/data").is_dir());
    }
}
