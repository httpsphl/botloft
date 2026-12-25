//! What an agent loads of the plugins it was given (spec 41.3, 41.10), read
//! from the copies in its folder.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use botloft_core::protocol::AgentKind;

use super::found::read_json;
use super::helpers::{self, CodexHelper};
use super::parts::{inside, many, skills};
use super::{copy, folder};

/// The parts of the copies that an engine has to be told about.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Loaded {
    /// The copies: Claude Code takes each with `--plugin-dir`, and
    /// Antigravity finds them by itself.
    pub dirs: Vec<PathBuf>,
    /// Folders of skills, for Codex.
    pub skill_folders: Vec<PathBuf>,
    /// The subagents, for Codex.
    pub helpers: Vec<CodexHelper>,
    /// Their `bin` folders, which Claude Code finds by itself.
    pub programs: Vec<PathBuf>,
}

pub(super) fn read(copies: Vec<(String, PathBuf)>, agent: AgentKind) -> Loaded {
    let mut loaded = Loaded::default();
    for (name, dir) in copies {
        if agent != AgentKind::Claude {
            loaded
                .programs
                .extend(Some(dir.join("bin")).filter(|bin| bin.is_dir()));
        }
        if agent == AgentKind::Codex {
            let manifest = read_json(&dir.join("plugin.json"));
            let more = many(&manifest["skills"])
                .into_iter()
                .filter_map(|path| inside(&dir, path.as_str()?));
            loaded.skill_folders.extend(
                std::iter::once(dir.join("skills"))
                    .chain(more)
                    .filter(|folder| folder.is_dir()),
            );
            loaded.helpers.extend(helpers::of_codex(&dir, &name));
        }
        loaded.dirs.push(dir);
    }
    loaded
}

/// The skills of the plugins in the folder of an agent on Codex or
/// Antigravity, called `<plugin>:<skill>`, with the file of each.
pub(crate) fn skills_in(workspace: &Path) -> Vec<(String, PathBuf)> {
    let mut found = Vec::new();
    let plugins = folder(workspace, AgentKind::Codex);
    for entry in std::fs::read_dir(plugins).into_iter().flatten().flatten() {
        let dir = entry.path();
        if !copy::is_ours(&dir) {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let manifest = read_json(&dir.join("plugin.json"));
        for skill in skills(&dir, &name, &manifest["skills"]) {
            found.push((format!("{name}:{}", skill.name), skill.at.join("SKILL.md")));
        }
    }
    found
}

/// Puts the programs of the plugins at the end of the agent's `PATH`: they
/// never take the place of one the computer has.
pub(crate) fn on_path(env: &mut Vec<(OsString, OsString)>, programs: &[PathBuf]) {
    if programs.is_empty() {
        return;
    }
    let separator = if cfg!(windows) { ";" } else { ":" };
    let at = env
        .iter()
        .position(|(name, _)| name.eq_ignore_ascii_case("PATH"));
    let (name, mut value) = at.map_or_else(
        || (OsString::from("PATH"), OsString::new()),
        |at| env.remove(at),
    );
    for folder in programs {
        if !value.is_empty() {
            value.push(separator);
        }
        value.push(folder);
    }
    env.push((name, value));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_programs_of_a_plugin_come_last_in_the_path() {
        let mut env = vec![
            (OsString::from("Path"), OsString::from("first")),
            (OsString::from("OTHER"), OsString::from("x")),
        ];
        on_path(&mut env, &[]);
        assert_eq!(env[0].1, "first");
        on_path(&mut env, &[PathBuf::from("kit"), PathBuf::from("data")]);
        let path = &env[1];
        assert_eq!(path.0, "Path");
        let separator = if cfg!(windows) { ";" } else { ":" };
        assert_eq!(path.1, ["first", "kit", "data"].join(separator).as_str());
    }
}
