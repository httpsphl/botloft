//! What a `codex app-server` thread is made with, and a message as the input
//! of its turn (spec 30.3.2).

use std::path::{Path, PathBuf};

use botloft_core::protocol::PermissionMode;
use serde_json::{Value, json};

use super::AttachInput;

/// The most of an `AGENTS.md` Codex reads, in bytes: more than one can have.
const RULES_MAX: usize = 1024 * 1024;

/// Where the thread works, what it asks before doing, the model, and the MCP
/// servers: Botloft's, with the token of this process, and those the owner
/// connected. `plain` leaves out what only some versions of Codex know, and
/// `sandboxed` says that the owner's Codex has a sandbox to run commands in.
/// `off` are the skills it must not see ([`skills_off`]).
pub(super) fn thread_params(
    input: &AttachInput,
    plain: bool,
    sandboxed: bool,
    off: &[Value],
) -> Value {
    let planning = input.permission_mode == PermissionMode::Plan;
    let mut params = json!({
        "cwd": input.workspace,
        // A plan only reads; otherwise whatever needs more than reading is
        // asked, and Botloft asks the owner (spec 30).
        "approvalPolicy": if planning { "never" } else { "on-request" },
        "sandbox": "read-only",
        "config": {
            // Its rules, whole: Codex cuts an `AGENTS.md` at 32 KiB, and the
            // owner's instructions alone may be that long.
            "project_doc_max_bytes": RULES_MAX,
            "mcp_servers": {
                "botloft": {
                    "url": format!("http://127.0.0.1:{}/mcp", input.port),
                    "http_headers": { "Authorization": format!("Bearer {}", input.token) },
                    // By itself it gives up after 5 minutes, and the request
                    // the owner was about to answer expires.
                    "tool_timeout_sec": input.tool_wait.as_secs(),
                },
            },
        },
    });
    if let Some(model) = &input.model {
        params["model"] = json!(model);
    }
    for (slug, entry) in &input.connected {
        params["config"]["mcp_servers"][slug] = entry.clone();
    }
    if !plain {
        // The list of steps the owner follows (spec 45) is off by default.
        params["config"]["tools"] = json!({ "update_plan": { "enabled": true } });
        if !off.is_empty() {
            params["config"]["skills"] = json!({ "config": off });
        }
        // The subagents of the plugins it was given (spec 41.10).
        for helper in &input.plugins.helpers {
            params["config"]["agents"][&helper.name] = json!({
                "description": helper.description,
                "config_file": helper.file,
            });
        }
        // Without a sandbox, a bot that may not ask cannot even read: Codex
        // refuses every command.
        if planning && !sandboxed {
            params["config"]["windows"] = json!({ "sandbox": "unelevated" });
        }
    }
    params
}

/// Whether the thread was refused for the settings it was asked with.
pub(super) fn about_config(error: &Value) -> bool {
    error["message"]
        .as_str()
        .is_some_and(|message| message.contains("configuration"))
}

/// The skills to switch off in a thread, out of what `skills/list` gave:
/// the owner's own, which an agent only has when it was given them (spec
/// 38.3), and the ones they switched off, since this takes the place of what
/// their configuration says. Those in `given`, the folders of its plugins,
/// count as the owner's to Codex, and stay.
pub(super) fn skills_off(listed: &Value, given: &[PathBuf]) -> Vec<Value> {
    let is_given = |path: &str| {
        let path = Path::new(path);
        given.iter().any(|folder| {
            path.starts_with(folder)
                // A folder reached through a link, as macOS's `/var`.
                || std::fs::canonicalize(folder).is_ok_and(|real| path.starts_with(real))
        })
    };
    listed["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|folder| folder["skills"].as_array())
        .flatten()
        .filter(|skill| {
            matches!(skill["scope"].as_str(), Some("user" | "admin")) || skill["enabled"] == false
        })
        .filter(|skill| skill["path"].as_str().is_some_and(|path| !is_given(path)))
        .map(|skill| json!({ "path": skill["path"], "enabled": false }))
        .collect()
}

/// The blocks of a message: text as it is, and an image as the data URL
/// `turn/start` takes. One that begins by calling a skill of the agent's
/// folder or of a plugin (`/name`) brings the skill along: Codex does not know the slash.
pub(super) fn input_of(content: &Value, workspace: &Path) -> Vec<Value> {
    let called = content[0]["text"]
        .as_str()
        .and_then(|text| crate::skills::called(workspace, text))
        .map(|(name, path)| json!({ "type": "skill", "name": name, "path": path }));
    content
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|block| match block["type"].as_str() {
            Some("text") => Some(json!({ "type": "text", "text": block["text"] })),
            Some("image") => Some(json!({
                "type": "image",
                "url": format!(
                    "data:{};base64,{}",
                    block["media_type"].as_str().unwrap_or("image/png"),
                    block["data"].as_str().unwrap_or_default()
                ),
            })),
            _ => None,
        })
        .chain(called)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(permission_mode: PermissionMode) -> AttachInput {
        AttachInput {
            workspace: "w".into(),
            port: 45710,
            token: "tok".into(),
            resume: None,
            model: None,
            effort: None,
            fenced: Vec::new(),
            work_folder: None,
            permission_mode,
            connected: Vec::new(),
            plugins: Default::default(),
            tool_wait: std::time::Duration::from_secs(3720),
        }
    }

    #[test]
    fn a_plan_asks_nothing_and_can_read_without_a_sandbox_of_the_owners() {
        let planning = input(PermissionMode::Plan);
        let params = thread_params(&planning, false, false, &[]);
        assert_eq!(params["approvalPolicy"], "never");
        assert_eq!(params["sandbox"], "read-only");
        assert_eq!(params["config"]["windows"]["sandbox"], "unelevated");
        // The owner's own choice stays, and so does it in the other modes.
        let theirs = thread_params(&planning, false, true, &[]);
        assert!(theirs["config"]["windows"].is_null());
        let asking = thread_params(&input(PermissionMode::Default), false, false, &[]);
        assert_eq!(asking["approvalPolicy"], "on-request");
        assert!(asking["config"]["windows"].is_null());
        assert!(asking["config"]["skills"].is_null());
    }

    #[test]
    fn the_owners_skills_are_off_and_the_agents_and_codexs_stay() {
        let skill = |scope: &str, enabled: bool| json!({ "name": scope, "scope": scope, "path": format!("{scope}/SKILL.md"), "enabled": enabled });
        let listed = json!({ "data": [{ "cwd": "w", "errors": [], "skills": [
            skill("user", true), skill("repo", true), skill("system", true), skill("admin", true),
            { "name": "x", "scope": "system", "path": "x/SKILL.md", "enabled": false },
        ] }] });
        let off = skills_off(&listed, &[]);
        let paths: Vec<_> = off.iter().map(|skill| skill["path"].clone()).collect();
        assert_eq!(paths, ["user/SKILL.md", "admin/SKILL.md", "x/SKILL.md"]);
        let params = thread_params(&input(PermissionMode::Default), false, true, &off);
        assert_eq!(params["config"]["skills"]["config"][0]["enabled"], false);
        // A Codex that did not take the settings, or has no such list.
        let plain = thread_params(&input(PermissionMode::Default), true, true, &off);
        assert!(plain["config"]["skills"].is_null());
        assert!(skills_off(&Value::Null, &[]).is_empty());
    }

    #[test]
    fn a_message_that_calls_a_skill_brings_it_along() {
        let workspace = tempfile::tempdir().expect("dir");
        for name in ["tea", "tea time"] {
            let skill = workspace.path().join(".agents/skills").join(name);
            std::fs::create_dir_all(&skill).expect("skill");
            std::fs::write(skill.join("SKILL.md"), "Text").expect("skill");
        }
        let of =
            |text: &str| input_of(&json!([{ "type": "text", "text": text }]), workspace.path());
        let input = of("/tea for two");
        assert_eq!(input[0]["text"], "/tea for two");
        assert_eq!(input[1]["type"], "skill");
        assert_eq!(input[1]["name"], "tea");
        let path = input[1]["path"].as_str().expect("path");
        assert!(Path::new(path).is_file(), "{path}");
        assert_eq!(of("/tea time")[1]["name"], "tea time");
        for text in ["/teapot", "/coffee", "Make /tea", "/", "/../tea"] {
            assert_eq!(of(text).len(), 1, "{text}");
        }
    }
}
