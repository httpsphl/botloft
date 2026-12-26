//! The mods of a plugin (spec 41.4): code that Claude Code runs inside
//! itself, which the plugin's hooks name under `modules`. A mod answers the
//! permission question before the owner sees it, and what it runs or reads
//! by itself goes past the rules Botloft gives the agent (spec 19). So none
//! goes to an agent: a plugin goes without its mods, and one that is only a
//! mod stays in the owner's Claude Code.

use std::io;
use std::path::Path;

use serde_json::{Map, Value};

use super::found::manifest;
use super::parts::{inside, many};
use super::{adapt, copy, meta};

/// The plugin's own file of hooks; its manifest may name others.
const HOOKS: &str = "hooks/hooks.json";

/// A file of hooks, or `None` when it cannot be read.
fn read(file: &Path) -> Option<Map<String, Value>> {
    match serde_json::from_slice(&std::fs::read(file).ok()?) {
        Ok(Value::Object(config)) => Some(config),
        _ => None,
    }
}

/// Whether the hooks of the plugin in `dir` name a mod.
fn has(dir: &Path) -> bool {
    let modded = |file: &Path| read(file).is_some_and(|config| config.contains_key("modules"));
    modded(&dir.join(HOOKS))
        || many(&manifest(dir)["hooks"])
            .into_iter()
            .any(|each| match each.as_str() {
                Some(path) => inside(dir, path).is_some_and(|file| modded(&file)),
                None => each.get("modules").is_some(),
            })
}

/// Whether the plugin in `dir`, the owner's or a copy, brings a mod.
pub(super) fn brings(dir: &Path) -> bool {
    copy::is_without_mods(dir) || has(dir)
}

/// Whether nothing is left of the plugin in `dir` without its mods. The
/// programs in `bin/` do not count: nothing would tell the agent of them.
pub(super) fn only(dir: &Path, name: &str) -> bool {
    brings(dir)
        && meta::read(dir, name).is_some_and(|meta| {
            meta.skills.is_empty()
                && meta.agents.is_empty()
                && meta.hooks.is_empty()
                && meta.language_servers.is_empty()
        })
}

/// Takes the mods out of the copy in `dir`, and the hooks Botloft cannot
/// read, which could name one.
pub(super) fn take_out(dir: &Path) -> io::Result<()> {
    let own = dir.join(HOOKS);
    if own.exists() && !clean(&own)? {
        adapt::remove(&own)?;
    }
    let mut manifest = manifest(dir);
    let named: Vec<Value> = many(&manifest["hooks"]).into_iter().cloned().collect();
    let mut kept = Vec::new();
    for mut each in named.clone() {
        let stays = match &mut each {
            Value::String(path) => match inside(dir, path) {
                // One that is not there names nothing.
                Some(file) => !file.exists() || clean(&file)?,
                None => false,
            },
            Value::Object(events) => {
                events.remove("modules");
                true
            }
            _ => true,
        };
        if stays {
            kept.push(each);
        }
    }
    if kept != named {
        manifest["hooks"] = Value::Array(kept);
        let text = serde_json::to_vec_pretty(&manifest).map_err(io::Error::other)?;
        std::fs::write(dir.join(".claude-plugin").join("plugin.json"), text)?;
    }
    Ok(())
}

/// Leaves only the hooks in `file`; `false` when nothing of it may stay.
fn clean(file: &Path) -> io::Result<bool> {
    let Some(mut config) = read(file) else {
        return Ok(false);
    };
    if config.remove("modules").is_none() {
        return Ok(true);
    }
    if !config.contains_key("hooks") {
        return Ok(false);
    }
    let text = serde_json::to_vec_pretty(&config).map_err(io::Error::other)?;
    std::fs::write(file, text)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use botloft_core::protocol::AgentKind;
    use serde_json::json;

    fn write(dir: &Path, path: &str, text: &str) {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        std::fs::write(path, text).expect("write");
    }

    fn text(dir: &Path, path: &str) -> String {
        std::fs::read_to_string(dir.join(path)).expect("read")
    }

    #[test]
    fn the_hooks_stay_and_the_mods_go_wherever_the_plugin_names_them() {
        let root = tempfile::tempdir().expect("dir");
        let dir = root.path();
        let hooks = json!({ "SessionStart": [] });
        let both = json!({ "modules": ["./mod.ts"], "hooks": hooks }).to_string();
        write(dir, HOOKS, &both);
        write(dir, "more/both.json", &both);
        write(dir, "more/mod.json", r#"{"modules":["./mod.ts"]}"#);
        write(dir, "more/broken.json", "// a mod?");
        let named = json!({ "name": "kit", "hooks": [
            "./more/both.json", "./more/mod.json", "./more/broken.json", "../out.json",
            "./more/gone.json",
            { "modules": ["./mod.ts"], "Stop": [] },
        ]});
        write(dir, ".claude-plugin/plugin.json", &named.to_string());

        assert!(brings(dir) && !only(dir, "kit"));
        take_out(dir).expect("out");
        assert!(!brings(dir));
        for file in [HOOKS, "more/both.json"] {
            let left = text(dir, file);
            assert!(
                left.contains("SessionStart") && !left.contains("modules"),
                "{left}"
            );
        }
        let left = manifest(dir);
        assert_eq!(left["name"], "kit");
        let hooks = json!(["./more/both.json", "./more/gone.json", { "Stop": [] }]);
        assert_eq!(left["hooks"], hooks);
    }

    #[test]
    fn a_plugin_that_is_only_a_mod_has_nothing_for_an_agent() {
        let root = tempfile::tempdir().expect("dir");
        let dir = root.path();
        write(dir, HOOKS, r#"{"modules":["./mod.ts"]}"#);
        write(dir, "bin/clock.py", "");
        assert!(only(dir, "clock"));
        write(dir, "skills/wait/SKILL.md", "Wait.");
        assert!(brings(dir) && !only(dir, "clock"));
        take_out(dir).expect("out");
        assert!(!dir.join(HOOKS).exists());

        // Hooks alone are not a mod, and stay as they are.
        let hooks = r#"{"hooks":{"Stop":[]}}"#;
        write(dir, HOOKS, hooks);
        take_out(dir).expect("nothing");
        assert!(!brings(dir));
        assert_eq!(text(dir, HOOKS), hooks);
        // What Botloft cannot read could name one.
        write(dir, HOOKS, "// a mod?");
        take_out(dir).expect("unreadable");
        assert!(!dir.join(HOOKS).exists());
    }

    #[test]
    fn a_copy_made_with_a_mod_in_it_is_made_again_without() {
        let root = tempfile::tempdir().expect("dir");
        let library = root.path().join("library");
        let workspace = root.path().join("bot");
        let hooks = r#"{"modules":["./mod.ts"],"hooks":{"Stop":[]}}"#;
        write(&library, "kit/skills/review/SKILL.md", "review");
        write(&library, "kit/hooks/hooks.json", hooks);
        // As Botloft left them before: the plugin whole, and only its print.
        let print = crate::plugins::files::print(&library.join("kit"), true).expect("print");
        let mark = format!("Copied by Botloft (spec 41.3).\nfrom {print}\n");
        write(&workspace, ".claude/plugins/kit/hooks/hooks.json", hooks);
        write(&workspace, ".claude/plugins/kit/.botloft-plugin", &mark);

        let kit = ["kit".to_owned()];
        copy::sync(&library, &workspace, AgentKind::Claude, &kit).expect("sync");
        let copy = workspace.join(".claude/plugins/kit");
        let left = std::fs::read_to_string(copy.join("hooks/hooks.json")).expect("hooks");
        assert!(left.contains("Stop") && !left.contains("modules"), "{left}");
        assert!(brings(&copy) && !has(&copy));
    }
}
