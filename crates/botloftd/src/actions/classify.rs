//! Which tool calls did something outside the agent's folders (spec 33.11),
//! decided by the tool's name and input alone: no model is asked.

use botloft_core::chat::DELETE_TOOL;
use botloft_core::protocol::{ActionKind, ToolItem};
use serde_json::Value;

/// Tools of the engines that can act outside: commands and file changes.
pub(super) const NAMED: &[&str] = &[
    "Bash",
    "PowerShell",
    "Write",
    "Edit",
    "MultiEdit",
    "NotebookEdit",
    DELETE_TOOL,
];

/// Botloft's own tools that act on a page or an app; looking, scrolling
/// and opening do not count.
const BOTLOFT_ACTS: &[(&str, ActionKind)] = &[
    ("browser_click", ActionKind::Browser),
    ("browser_type", ActionKind::Browser),
    ("browser_select", ActionKind::Browser),
    ("browser_press", ActionKind::Browser),
    ("desktop_click", ActionKind::Desktop),
    ("desktop_click_at", ActionKind::Desktop),
    ("desktop_type", ActionKind::Desktop),
    ("desktop_select", ActionKind::Desktop),
    ("desktop_press", ActionKind::Desktop),
];

/// The owner's Chrome tools that act on a page (spec 37).
const CHROME_ACTS: &[&str] = &[
    "form_input",
    "file_upload",
    "upload_image",
    "javascript_tool",
];

/// The `computer` actions of the owner's Chrome that click, type or press.
const CHROME_COMPUTER_ACTS: &[&str] = &[
    "left_click",
    "right_click",
    "double_click",
    "triple_click",
    "left_click_drag",
    "type",
    "key",
];

/// Words that start the name of a tool that only reads.
const READS: &[&str] = &[
    "get", "list", "search", "read", "find", "fetch", "query", "describe", "count", "lookup",
    "view", "show", "preview", "inspect", "retrieve",
];

/// Words that start the name of a tool that changes something.
const ACTS: &[&str] = &[
    "create", "send", "delete", "update", "add", "remove", "trash", "move", "post", "publish",
    "reply", "forward", "share", "write", "edit", "set", "upload", "apply", "archive", "mark",
    "label", "merge", "cancel", "start", "stop", "run", "execute", "submit", "invite", "assign",
    "schedule", "book", "pay", "buy", "transfer", "rename", "copy", "import", "respond", "comment",
    "complete", "approve", "reject", "resolve", "attach", "restore",
];

/// What kind of action the call was, or `None` when it stayed inside.
/// `folders` are the agent's own, as [`normal`] gives them.
pub(super) fn kind_of(tool: &ToolItem, folders: &[String]) -> Option<ActionKind> {
    match tool.name.as_str() {
        "Bash" | "PowerShell" => return Some(ActionKind::Command),
        "Write" | "Edit" | "MultiEdit" | "NotebookEdit" => {
            return outside(tool.file.as_deref()?, folders).then_some(ActionKind::File);
        }
        // A file that is gone is not one of the files the agent changed.
        DELETE_TOOL => {
            let input: Value = serde_json::from_str(&tool.input).ok()?;
            let file = input["file_path"].as_str()?;
            return outside(file, folders).then_some(ActionKind::File);
        }
        _ => {}
    }
    let (server, name) = tool.name.strip_prefix("mcp__")?.split_once("__")?;
    match server {
        "botloft" => BOTLOFT_ACTS
            .iter()
            .find(|(act, _)| *act == name)
            .map(|(_, kind)| *kind),
        "claude-in-chrome" => {
            let acts = CHROME_ACTS.contains(&name)
                || (name == "computer"
                    && serde_json::from_str::<Value>(&tool.input).is_ok_and(|input| {
                        input["action"]
                            .as_str()
                            .is_some_and(|action| CHROME_COMPUTER_ACTS.contains(&action))
                    }));
            acts.then_some(ActionKind::Chrome)
        }
        _ => (!only_reads(name)).then_some(ActionKind::Connector),
    }
}

/// Whether `file` is in none of `folders`.
fn outside(file: &str, folders: &[String]) -> bool {
    let file = normal(file);
    !folders
        .iter()
        .any(|folder| file == *folder || file.starts_with(&format!("{folder}/")))
}

/// Whether a connected tool's name says it only reads: the first word it
/// starts with, out of its first three, that says what it does. A name that
/// says nothing counts as acting.
fn only_reads(name: &str) -> bool {
    words(name)
        .into_iter()
        .take(3)
        .find(|word| READS.contains(&word.as_str()) || ACTS.contains(&word.as_str()))
        .is_some_and(|word| READS.contains(&word.as_str()))
}

/// `clickup_get_task`, `search-threads` and `listEvents` in lowercase words.
fn words(name: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut last_lower = false;
    for c in name.chars() {
        let breaks = c == '_' || c == '-' || c == '.' || (c.is_uppercase() && last_lower);
        if breaks && !word.is_empty() {
            words.push(std::mem::take(&mut word));
        }
        if c.is_alphanumeric() {
            word.extend(c.to_lowercase());
        }
        last_lower = c.is_lowercase();
    }
    if !word.is_empty() {
        words.push(word);
    }
    words
}

/// A path to compare: forward slashes, no trailing one, and on Windows
/// without the `\\?\` prefix and in lowercase.
pub(super) fn normal(path: &str) -> String {
    let path = path
        .strip_prefix(r"\\?\")
        .unwrap_or(path)
        .replace('\\', "/");
    let path = path.trim_end_matches('/');
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_owned()
    }
}

#[cfg(test)]
mod tests;
