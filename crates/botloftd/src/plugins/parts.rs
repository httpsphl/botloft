//! Where the parts of a plugin are (spec 41.1): its skills, commands and
//! subagents, in the folders Claude Code looks in and in what the manifest
//! names. Nothing outside the plugin's folder counts.

use std::path::{Component, Path, PathBuf};

use serde_json::Value;

use crate::skills::{description, says};

/// A skill (its folder) or a subagent (its file), by the name the agent
/// calls it with, without the plugin's.
#[derive(Debug, PartialEq, Eq)]
pub(super) struct Part {
    pub name: String,
    pub at: PathBuf,
}

/// A command: a Markdown file, or the text the manifest has in its place.
pub(super) struct Command {
    pub name: String,
    pub source: Source,
}

pub(super) enum Source {
    File(PathBuf),
    Text(String),
}

impl Command {
    /// What it says it does.
    pub(super) fn description(&self) -> String {
        match &self.source {
            Source::File(file) => description(file).unwrap_or_default(),
            Source::Text(text) => says(text),
        }
    }

    pub(super) fn text(&self) -> Option<String> {
        match &self.source {
            Source::File(file) => std::fs::read_to_string(file).ok(),
            Source::Text(text) => Some(text.clone()),
        }
    }
}

/// A manifest key that takes one value or a list of them.
pub(super) fn many(value: &Value) -> Vec<&Value> {
    match value {
        Value::Array(list) => list.iter().collect(),
        Value::Null => Vec::new(),
        one => vec![one],
    }
}

/// `path`, as a manifest writes it, inside the plugin; `None` when it leads
/// anywhere else.
pub(super) fn inside(dir: &Path, path: &str) -> Option<PathBuf> {
    let path = Path::new(path);
    path.components()
        .all(|part| matches!(part, Component::Normal(_) | Component::CurDir))
        .then(|| dir.join(path))
}

/// The paths a manifest key names, inside the plugin.
fn paths(dir: &Path, value: &Value) -> Vec<PathBuf> {
    many(value)
        .into_iter()
        .filter_map(Value::as_str)
        .filter_map(|path| inside(dir, path))
        .collect()
}

fn parts_in(dir: &Path, wanted: impl Fn(&Path) -> Option<String>) -> Vec<Part> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter_map(|at| wanted(&at).map(|name| Part { name, at }))
        .collect()
}

fn stem(path: &Path) -> Option<String> {
    (path.extension()? == "md").then(|| {
        path.file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    })
}

fn folder_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

/// Its skills: each `<name>/SKILL.md` in `skills/` and in the folders the
/// manifest adds; a folder with a `SKILL.md` of its own is one skill. With
/// none of those, a `SKILL.md` at the root makes the plugin one skill.
pub(super) fn skills(dir: &Path, name: &str, extra: &Value) -> Vec<Part> {
    let default = dir.join("skills");
    let mut found: Vec<Part> = Vec::new();
    for folder in std::iter::once(default.clone()).chain(paths(dir, extra)) {
        if folder.join("SKILL.md").is_file() {
            let own = if folder == dir {
                name.to_owned()
            } else {
                folder_name(&folder)
            };
            found.push(Part {
                name: own,
                at: folder,
            });
        } else {
            found.extend(parts_in(&folder, |path| {
                path.join("SKILL.md").is_file().then(|| folder_name(path))
            }));
        }
    }
    // A manifest may name again what is in `skills/`.
    let mut seen: Vec<PathBuf> = Vec::new();
    found.retain(|part| {
        let new = !seen.contains(&part.at);
        seen.push(part.at.clone());
        new
    });
    if found.is_empty() && !default.is_dir() && extra.is_null() && dir.join("SKILL.md").is_file() {
        found.push(Part {
            name: name.to_owned(),
            at: dir.to_owned(),
        });
    }
    found
}

/// Its commands: the `.md` files in `commands/`, or what the manifest names
/// in its place (files, folders, or a map of names).
pub(super) fn commands(dir: &Path, listed: &Value) -> Vec<Command> {
    if let Some(map) = listed.as_object() {
        return map
            .iter()
            .map(|(name, command)| {
                let file = command["source"]
                    .as_str()
                    .and_then(|path| inside(dir, path));
                let text = || command["content"].as_str().unwrap_or_default().to_owned();
                Command {
                    name: name.clone(),
                    source: file.map_or_else(|| Source::Text(text()), Source::File),
                }
            })
            .collect();
    }
    let places = if listed.is_null() {
        vec![dir.join("commands")]
    } else {
        paths(dir, listed)
    };
    files(places)
        .into_iter()
        .map(|part| Command {
            name: part.name,
            source: Source::File(part.at),
        })
        .collect()
}

/// Its subagents: the `.md` files in `agents/`, or the files the manifest
/// names in its place.
pub(super) fn agents(dir: &Path, listed: &Value) -> Vec<Part> {
    if listed.is_null() {
        return parts_in(&dir.join("agents"), stem);
    }
    paths(dir, listed)
        .into_iter()
        .filter_map(|at| stem(&at).map(|name| Part { name, at }))
        .collect()
}

/// The Markdown files in `places`, which are files or folders of them.
fn files(places: Vec<PathBuf>) -> Vec<Part> {
    let mut found = Vec::new();
    for place in places {
        if place.is_dir() {
            found.extend(parts_in(&place, stem));
        } else if let Some(name) = stem(&place) {
            found.push(Part { name, at: place });
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_manifest_names_nothing_outside_the_plugin() {
        let dir = Path::new("plugin");
        assert_eq!(inside(dir, "./more"), Some(dir.join("more")));
        for path in ["../other", "more/../../x", "/etc", "C:/x", r"\\server\x"] {
            if path.contains('\\') || path.contains(':') {
                // Only Windows reads these as paths of their own.
                if cfg!(windows) {
                    assert_eq!(inside(dir, path), None, "{path}");
                }
                continue;
            }
            assert_eq!(inside(dir, path), None, "{path}");
        }
        assert!(agents(dir, &json!(["../../secret.md"])).is_empty());
    }

    #[test]
    fn a_command_is_a_file_or_the_text_of_the_manifest() {
        let dir = tempfile::tempdir().expect("dir");
        std::fs::write(dir.path().join("ship.md"), "Ship it.").expect("file");
        let listed = json!({
            "ship": { "source": "./ship.md" },
            "tea": { "content": "Boil." },
        });
        let texts: Vec<_> = commands(dir.path(), &listed)
            .iter()
            .map(|command| (command.name.clone(), command.text().expect("text")))
            .collect();
        assert_eq!(
            texts,
            [
                ("ship".to_owned(), "Ship it.".to_owned()),
                ("tea".to_owned(), "Boil.".to_owned())
            ]
        );
    }
}
