//! What Codex does, by the names the chat knows (spec 30.3.2): each item of
//! a turn as one or more tools, with an input like Claude Code's, so a file
//! shows its changed lines and the owner's rules hold for every engine.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use botloft_core::chat::PICTURE_TOOL;
use serde_json::{Value, json};

/// One line in the chat, and one thing to ask the owner about.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Tool {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) input: Value,
}

/// The tools `item` is. None for an item that is no tool, or that does not
/// say yet what it does (a web search as it starts).
pub(super) fn of(item: &Value) -> Vec<Tool> {
    let id = item["id"].as_str().unwrap_or_default();
    let text = |value: &Value| value.as_str().unwrap_or_default().to_owned();
    let one = |name: &str, input: Value| {
        vec![Tool {
            id: id.to_owned(),
            name: name.to_owned(),
            input,
        }]
    };
    match item["type"].as_str() {
        Some("commandExecution") => one("Bash", json!({ "command": command(item) })),
        Some("fileChange") => files(id, &item["changes"]),
        Some("mcpToolCall") => {
            let server = item["server"].as_str().unwrap_or("mcp");
            let tool = item["tool"].as_str().unwrap_or("tool");
            one(&format!("mcp__{server}__{tool}"), item["arguments"].clone())
        }
        Some("webSearch") => {
            let action = &item["action"];
            let (url, query) = (text(&action["url"]), text(&item["query"]));
            if !url.is_empty() {
                one("WebFetch", json!({ "url": url }))
            } else if !query.is_empty() {
                one("WebSearch", json!({ "query": query }))
            } else {
                Vec::new()
            }
        }
        Some("imageGeneration") => one(PICTURE_TOOL, json!({ "prompt": item["revisedPrompt"] })),
        Some("imageView") => one("Read", json!({ "file_path": item["path"] })),
        Some("sleep") => one("Sleep", json!({ "duration_ms": item["durationMs"] })),
        _ => Vec::new(),
    }
}

/// The command as the agent wrote it, without the shell around it.
pub(super) fn command(about: &Value) -> String {
    about["commandActions"][0]["command"]
        .as_str()
        .or_else(|| about["command"].as_str())
        .unwrap_or_default()
        .to_owned()
}

/// Whether the item went wrong, and what it gave back.
pub(super) fn outcome(item: &Value) -> (bool, String) {
    let status = item["status"].as_str();
    // Not every item has a status; those end only when they are done.
    let failed = status.is_some_and(|status| status != "completed");
    match item["type"].as_str() {
        Some("commandExecution") => {
            let bad = item["exitCode"].as_i64().is_some_and(|code| code != 0);
            let output = item["aggregatedOutput"].as_str().unwrap_or_default();
            (failed || bad, output.to_owned())
        }
        Some("mcpToolCall") => {
            let parts = item["result"]["content"].as_array().map(|parts| {
                parts
                    .iter()
                    .filter_map(|part| part["text"].as_str())
                    .collect::<Vec<_>>()
                    .join("\n")
            });
            let error = || item["error"]["message"].as_str().map(str::to_owned);
            (failed, parts.or_else(error).unwrap_or_default())
        }
        _ => (failed, String::new()),
    }
}

/// The picture an `imageGeneration` item made, or why it made none.
pub(super) fn picture(item: &Value) -> Result<Vec<u8>, &'static str> {
    if item["failure"]["type"] == "usageLimitExceeded" {
        return Err("The plan's limit of pictures was reached.");
    }
    if !item["failure"].is_null() || item["status"] == "failed" {
        return Err("");
    }
    let saved = item["savedPath"].as_str().and_then(|path| {
        let small = std::fs::metadata(path).ok()?.len() <= super::pictures::MAX_BYTES;
        small.then(|| std::fs::read(path).ok())?
    });
    let sent = || BASE64.decode(item["result"].as_str()?).ok();
    saved.or_else(sent).ok_or("The picture could not be read.")
}

/// A patch, one file at a time: the owner sees and answers for each.
fn files(item: &str, changes: &Value) -> Vec<Tool> {
    let mut tools: Vec<Tool> = Vec::new();
    let mut add = |name: &str, input: Value| {
        // The first keeps the item's id; ids are the chat's alone.
        let id = match tools.len() {
            0 => item.to_owned(),
            n => format!("{item}#{n}"),
        };
        tools.push(Tool {
            id,
            name: name.to_owned(),
            input,
        });
    };
    for change in changes.as_array().into_iter().flatten() {
        let (path, kind) = (&change["path"], &change["kind"]);
        let diff = change["diff"].as_str().unwrap_or_default();
        match kind["type"].as_str() {
            Some("add") => add("Write", json!({ "file_path": path, "content": diff })),
            Some("delete") => add("Delete", json!({ "file_path": path })),
            _ => {
                let to = &kind["move_path"];
                let moved = to.as_str().is_some_and(|to| path != to);
                let file = if moved { to } else { path };
                let mut edits = hunks(diff);
                match edits.len() {
                    0 if moved => add("Write", json!({ "file_path": file })),
                    0 => add("Edit", json!({ "file_path": file })),
                    1 => {
                        let mut edit = edits.remove(0);
                        edit["file_path"] = file.clone();
                        add("Edit", edit);
                    }
                    _ => add("MultiEdit", json!({ "file_path": file, "edits": edits })),
                }
                // A file that goes somewhere else leaves its old place.
                if moved {
                    add("Delete", json!({ "file_path": path }));
                }
            }
        }
    }
    tools
}

/// The parts of a unified diff, each as the text it replaces and the new one.
fn hunks(diff: &str) -> Vec<Value> {
    let mut lines = diff.lines();
    let mut found = Vec::new();
    while let Some(line) = lines.next() {
        let Some((mut before, mut after)) = sizes(line) else {
            continue;
        };
        let (mut old, mut new) = (Vec::new(), Vec::new());
        // By the sizes the header gives: the text may look like anything.
        while before > 0 || after > 0 {
            let Some(line) = lines.next() else {
                break;
            };
            let text = line.get(1..).unwrap_or_default();
            match line.as_bytes().first() {
                Some(b'-') => {
                    old.push(text);
                    before = before.saturating_sub(1);
                }
                Some(b'+') => {
                    new.push(text);
                    after = after.saturating_sub(1);
                }
                Some(b'\\') => {}
                _ => {
                    old.push(text);
                    new.push(text);
                    before = before.saturating_sub(1);
                    after = after.saturating_sub(1);
                }
            }
        }
        found.push(json!({ "old_string": old.join("\n"), "new_string": new.join("\n") }));
    }
    found
}

/// How many lines a hunk has before and after, from its `@@ -1,3 +1,4 @@`.
fn sizes(header: &str) -> Option<(usize, usize)> {
    let (ranges, _) = header.strip_prefix("@@ -")?.split_once(" @@")?;
    let (before, after) = ranges.split_once(" +")?;
    let size = |range: &str| match range.split_once(',') {
        Some((_, size)) => size.parse().ok(),
        None => Some(1),
    };
    Some((size(before)?, size(after)?))
}

/// The list of steps of `turn/plan/updated`, as Claude Code's `TodoWrite`
/// has it (spec 45).
pub(super) fn steps(plan: &Value) -> Value {
    let todos: Vec<Value> = plan
        .as_array()
        .into_iter()
        .flatten()
        .map(|step| {
            let status = match step["status"].as_str() {
                Some("completed") => "completed",
                Some("inProgress") => "in_progress",
                _ => "pending",
            };
            json!({ "content": step["step"], "status": status })
        })
        .collect();
    json!({ "todos": todos })
}

#[cfg(test)]
#[path = "codex_tools_tests.rs"]
mod tests;
