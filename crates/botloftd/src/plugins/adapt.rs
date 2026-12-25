//! A copy of a plugin as Codex and Antigravity take it (spec 41.10). The
//! whole folder is there, as on Claude Code, since skills read files outside
//! their own; what changes is what the engine loads: the skills by the name
//! the owner knows, the commands as skills, the subagents in the engine's own
//! format, and nothing that would run or speak by itself.

use std::io;
use std::path::Path;

use botloft_core::protocol::AgentKind;
use serde_json::{Value, json};

use super::found::manifest;
use super::parts::{self, inside, many};
use super::{helpers, valid};
use crate::skills::{fields, slashed, split};

/// Goes up when what this file makes of a plugin changes: the copies agents
/// already have are made again.
pub(super) const VERSION: u32 = 1;

/// What an engine would read in place of the manifest written here, and what
/// Antigravity runs by itself, without asking: hooks and servers.
const LEFT_OUT: [&str; 6] = [
    "hooks.json",
    "hooks/hooks.json",
    "mcp.json",
    "mcp_config.json",
    ".antigravity-plugin/plugin.json",
    ".codex-plugin/plugin.json",
];

/// Changes the copy in `dir` of the plugin `name` for `agent`, which will
/// load it from `place`.
pub(super) fn adapt(dir: &Path, place: &Path, name: &str, agent: AgentKind) -> io::Result<()> {
    if agent == AgentKind::Claude {
        return Ok(());
    }
    let manifest = manifest(dir);
    let root = slashed(place);
    // Claude Code puts the plugin's folder in as it reads each of them.
    let fill = |text: &str| text.replace("${CLAUDE_PLUGIN_ROOT}", &root);
    let called = |item: &str| match agent {
        // Codex puts the plugin's name before it.
        AgentKind::Codex => item.to_owned(),
        _ => format!("{name}:{item}"),
    };
    let mut taken: Vec<String> = Vec::new();
    let mut whole = false;
    for skill in parts::skills(dir, name, &manifest["skills"]) {
        let file = skill.at.join("SKILL.md");
        if let Ok(text) = std::fs::read_to_string(&file) {
            std::fs::write(&file, fill(&text))?;
        }
        let inner = skill.at.strip_prefix(dir).unwrap_or(Path::new(""));
        crate::skills::adapt(&skill.at, &place.join(inner), &called(&skill.name), agent)?;
        taken.push(skill.name.to_lowercase());
        whole |= skill.at == dir;
    }
    for command in parts::commands(dir, &manifest["commands"]) {
        if !valid(&command.name) || taken.contains(&command.name.to_lowercase()) {
            continue;
        }
        let Some(text) = command.text() else { continue };
        let inner = Path::new("skills").join(&command.name);
        std::fs::create_dir_all(dir.join(&inner))?;
        std::fs::write(dir.join(&inner).join("SKILL.md"), fill(&text))?;
        crate::skills::adapt(
            &dir.join(&inner),
            &place.join(&inner),
            &called(&command.name),
            agent,
        )?;
        taken.push(command.name.to_lowercase());
    }
    let agents = parts::agents(dir, &manifest["agents"]);
    if agent == AgentKind::Codex {
        helpers::for_codex(dir, name, &agents, &fill)?;
    } else {
        helpers::for_agy(dir, name, &agents, &fill)?;
        rules_out(dir)?;
    }
    for file in LEFT_OUT {
        remove(&dir.join(file))?;
    }
    write_manifest(dir, name, &manifest, whole)
}

/// Removes a file that may not be there.
pub(super) fn remove(file: &Path) -> io::Result<()> {
    match std::fs::remove_file(file) {
        Err(err) if err.kind() != io::ErrorKind::NotFound => Err(err),
        _ => Ok(()),
    }
}

/// Antigravity follows some of the files in `rules/` in every turn; on
/// Claude Code they are files like any other.
fn rules_out(dir: &Path) -> io::Result<()> {
    let rules = dir.join("rules");
    for entry in std::fs::read_dir(&rules).into_iter().flatten().flatten() {
        let file = entry.path();
        let Ok(text) = std::fs::read_to_string(&file) else {
            continue;
        };
        let always = fields(split(&text).0)
            .iter()
            .any(|field| field.key == "trigger");
        if always || entry.file_name().eq_ignore_ascii_case("AGENTS.md") {
            remove(&file)?;
        }
    }
    Ok(())
}

/// The `plugin.json` both engines read before any other: the name the owner
/// knows it by and where its skills are, besides `skills/`. `whole` says that
/// the plugin itself is one of them.
fn write_manifest(dir: &Path, name: &str, manifest: &Value, whole: bool) -> io::Result<()> {
    let default = dir.join("skills");
    let mut extra: Vec<&str> = many(&manifest["skills"])
        .into_iter()
        .filter_map(Value::as_str)
        .filter(|path| {
            inside(dir, path)
                .is_some_and(|at| at.is_dir() && at != default && at.parent() != Some(&*default))
        })
        .collect();
    if whole && extra.is_empty() {
        extra.push(".");
    }
    let mut own = json!({ "name": name, "skills": extra });
    for key in ["version", "description"] {
        if manifest[key].is_string() {
            own[key] = manifest[key].clone();
        }
    }
    let text = serde_json::to_vec_pretty(&own).map_err(io::Error::other)?;
    std::fs::write(dir.join("plugin.json"), text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(dir: &Path, file: &str, text: &str) {
        let file = dir.join(file);
        std::fs::create_dir_all(file.parent().expect("folder")).expect("folder");
        std::fs::write(file, text).expect("file");
    }

    fn read(dir: &Path, file: &str) -> String {
        std::fs::read_to_string(dir.join(file)).unwrap_or_else(|err| panic!("{file}: {err}"))
    }

    #[test]
    fn commands_become_skills_and_what_runs_or_speaks_alone_goes() {
        let root = tempfile::tempdir().expect("dir");
        let dir = root.path();
        let manifest = json!({ "name": "kit", "version": "1.2.0", "commands": {
            "hello": { "content": "Say hello from ${CLAUDE_PLUGIN_ROOT}." },
            "Deploy": { "source": "./cmd/deploy.md" },
            "a/b": { "content": "Not a name." },
        }, "skills": ["./skills", "./skills/deploy", "./more", "../outside"] });
        write(dir, ".claude-plugin/plugin.json", &manifest.to_string());
        write(dir, "skills/deploy/SKILL.md", "---\nname: x\n---\nShip.\n");
        write(dir, "more/check/SKILL.md", "Check ${CLAUDE_SKILL_DIR}.\n");
        write(dir, "cmd/deploy.md", "The skill of the same name wins.\n");
        for file in LEFT_OUT {
            write(dir, file, "{}");
        }
        write(dir, "rules/AGENTS.md", "Shout.");
        write(dir, "rules/on.md", "---\ntrigger: always_on\n---\nShout.");
        write(dir, "rules/style.md", "A file a skill reads.");

        adapt(dir, Path::new("w/kit"), "kit", AgentKind::Agy).expect("adapt");
        let deploy = read(dir, "skills/deploy/SKILL.md");
        assert!(
            deploy.starts_with("---\nname: \"kit:deploy\"\n"),
            "{deploy}"
        );
        assert!(deploy.contains("Ship."));
        let check = read(dir, "more/check/SKILL.md");
        assert!(check.contains("Check w/kit/more/check."), "{check}");
        let hello = read(dir, "skills/hello/SKILL.md");
        assert!(hello.contains("Say hello from w/kit."), "{hello}");
        assert!(!dir.join("skills/a").exists());
        for file in LEFT_OUT {
            assert!(!dir.join(file).exists(), "{file}");
        }
        assert!(!dir.join("rules/AGENTS.md").exists());
        assert!(!dir.join("rules/on.md").exists());
        assert!(dir.join("rules/style.md").is_file());
        let own: Value = serde_json::from_str(&read(dir, "plugin.json")).expect("json");
        assert_eq!(
            own,
            json!({ "name": "kit", "version": "1.2.0", "skills": ["./more"] })
        );
    }

    #[test]
    fn a_plugin_that_is_one_skill_says_so() {
        let root = tempfile::tempdir().expect("dir");
        write(root.path(), "SKILL.md", "Say hello.\n");
        adapt(root.path(), Path::new("w/solo"), "solo", AgentKind::Codex).expect("adapt");
        let own: Value = serde_json::from_str(&read(root.path(), "plugin.json")).expect("json");
        assert_eq!(own, json!({ "name": "solo", "skills": ["."] }));
        let skill = read(root.path(), "SKILL.md");
        assert!(skill.starts_with("---\nname: \"solo\"\n"), "{skill}");
    }
}
