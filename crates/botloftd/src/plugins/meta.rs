//! What a plugin brings (spec 41.1), read from its files without running
//! anything: its manifest, skills, commands, subagents, hooks, language
//! servers, MCP servers and programs.

use std::path::Path;

use serde_json::Value;

use super::found::{manifest, read_json};
use super::parts::{agents, commands, inside, many, skills};

/// What the owner sees of a plugin.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(super) struct Meta {
    pub description: String,
    pub version: Option<String>,
    /// Skills and commands, as the agent calls them.
    pub skills: Vec<String>,
    pub agents: Vec<String>,
    /// The hook events its hooks run on.
    pub hooks: Vec<String>,
    pub language_servers: Vec<String>,
    pub mcp_servers: Vec<String>,
    pub programs: bool,
    pub needs_settings: bool,
}

/// What the plugin in `dir`, called `name`, brings; nothing when the folder
/// is gone.
pub(super) fn read(dir: &Path, name: &str) -> Option<Meta> {
    if !dir.is_dir() {
        return None;
    }
    let manifest = manifest(dir);
    let text = |key: &str| manifest[key].as_str().map(str::to_owned);
    let mut called: Vec<String> = skills(dir, name, &manifest["skills"])
        .into_iter()
        .map(|skill| skill.name)
        .collect();
    called.extend(
        commands(dir, &manifest["commands"])
            .into_iter()
            .map(|command| command.name),
    );
    let mut meta = Meta {
        description: text("description").unwrap_or_default(),
        version: text("version"),
        skills: called
            .into_iter()
            .map(|each| format!("{name}:{each}"))
            .collect(),
        agents: agents(dir, &manifest["agents"])
            .into_iter()
            .map(|each| format!("{name}:{}", each.name))
            .collect(),
        hooks: Vec::new(),
        language_servers: servers(dir, ".lsp.json", &manifest["lspServers"]),
        mcp_servers: servers(dir, ".mcp.json", &manifest["mcpServers"]),
        programs: dir
            .join("bin")
            .read_dir()
            .is_ok_and(|mut each| each.next().is_some()),
        needs_settings: manifest["userConfig"]
            .as_object()
            .is_some_and(|options| !options.is_empty()),
    };
    // `hooks/hooks.json` wraps its events in "hooks"; inline config does not.
    events(
        &read_json(&dir.join("hooks/hooks.json"))["hooks"],
        &mut meta.hooks,
    );
    for each in many(&manifest["hooks"]) {
        match each.as_str() {
            Some(path) => {
                if let Some(file) = inside(dir, path) {
                    events(&read_json(&file)["hooks"], &mut meta.hooks);
                }
            }
            None => events(each, &mut meta.hooks),
        }
    }
    for list in [&mut meta.skills, &mut meta.agents, &mut meta.hooks] {
        list.sort();
        list.dedup();
    }
    Some(meta)
}

/// The names of the servers in the plugin's own file (`.mcp.json`,
/// `.lsp.json`) and in what its manifest declares: a map of servers, a file
/// of them, or for MCP a bundle, named by its file.
fn servers(dir: &Path, file: &str, declared: &Value) -> Vec<String> {
    let mut found = Vec::new();
    take_servers(&read_json(&dir.join(file)), &mut found);
    for each in many(declared) {
        match each.as_str() {
            Some(path) if path.ends_with(".json") => {
                if let Some(file) = inside(dir, path) {
                    take_servers(&read_json(&file), &mut found);
                }
            }
            Some(path) => found.push(path.rsplit('/').next().unwrap_or(path).to_owned()),
            None => take_servers(each, &mut found),
        }
    }
    found.sort();
    found.dedup();
    found
}

/// The server names of a config: a map of servers, under `mcpServers` or
/// not.
fn take_servers(config: &Value, into: &mut Vec<String>) {
    let map = config.get("mcpServers").unwrap_or(config);
    if let Some(map) = map.as_object() {
        into.extend(map.keys().cloned());
    }
}

/// The hook events of a hooks config (`{"SessionStart": [...], ...}`).
fn events(config: &Value, into: &mut Vec<String>) {
    if let Some(map) = config.as_object() {
        into.extend(map.keys().cloned());
    }
}

/// What each of its skills and commands says it does, by the name the agent
/// calls it with. A skill wins over a command of the same name.
pub(super) fn descriptions(dir: &Path, name: &str) -> Vec<(String, String)> {
    let manifest = manifest(dir);
    let mut found: Vec<(String, String)> = commands(dir, &manifest["commands"])
        .into_iter()
        .map(|command| (format!("{name}:{}", command.name), command.description()))
        .collect();
    found.extend(
        skills(dir, name, &manifest["skills"])
            .into_iter()
            .map(|skill| {
                let says = crate::skills::description(&skill.at.join("SKILL.md"));
                (format!("{name}:{}", skill.name), says.unwrap_or_default())
            }),
    );
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn write(dir: &Path, path: &str, text: &str) {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        std::fs::write(path, text).expect("write");
    }

    #[test]
    fn a_plugin_says_what_it_brings() {
        let dir = tempfile::tempdir().expect("dir");
        let d = dir.path();
        let manifest = json!({
            "name": "kit", "version": "0.5.0", "description": "Ships things.",
            "skills": ["./extra/"],
            "commands": ["./commands/deploy.md", "./more/"],
            "hooks": { "PostToolUse": [] },
            "mcpServers": { "api": { "command": "node" } },
            "lspServers": "./lsp.json",
            "userConfig": { "token": { "type": "string" } },
        });
        write(d, ".claude-plugin/plugin.json", &manifest.to_string());
        write(d, "skills/review/SKILL.md", "review");
        write(d, "skills/notes.txt", "not a skill");
        write(d, "extra/audit/SKILL.md", "audit");
        write(d, "commands/deploy.md", "deploy");
        write(d, "commands/ignored.md", "the manifest names its commands");
        write(d, "more/status.md", "status");
        write(d, "agents/helper.md", "helper");
        write(
            d,
            "hooks/hooks.json",
            r#"{"hooks":{"SessionStart":[],"PostToolUse":[]}}"#,
        );
        write(d, ".mcp.json", r#"{"mcpServers":{"docs":{"type":"http"}}}"#);
        write(d, "lsp.json", r#"{"go":{"command":"gopls"}}"#);
        write(d, "bin/tool.cmd", "@echo tool");

        let meta = read(d, "kit").expect("meta");
        assert_eq!(meta.description, "Ships things.");
        assert_eq!(meta.version.as_deref(), Some("0.5.0"));
        assert_eq!(
            meta.skills,
            ["kit:audit", "kit:deploy", "kit:review", "kit:status"]
        );
        assert_eq!(meta.agents, ["kit:helper"]);
        assert_eq!(meta.hooks, ["PostToolUse", "SessionStart"]);
        assert_eq!(meta.mcp_servers, ["api", "docs"]);
        assert_eq!(meta.language_servers, ["go"]);
        assert!(meta.programs);
        assert!(meta.needs_settings);
    }

    #[test]
    fn a_plugin_with_only_a_skill_at_its_root_is_one_skill() {
        let dir = tempfile::tempdir().expect("dir");
        write(dir.path(), "SKILL.md", "one");
        let meta = read(dir.path(), "solo").expect("meta");
        assert_eq!(meta.skills, ["solo:solo"]);
        assert!(meta.hooks.is_empty() && meta.mcp_servers.is_empty());
        assert!(!meta.programs && !meta.needs_settings);
        assert_eq!(read(&dir.path().join("gone"), "gone"), None);
    }
}
