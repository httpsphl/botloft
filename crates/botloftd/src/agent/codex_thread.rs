//! What a `codex app-server` thread is made with, and a message as the input
//! of its turn (spec 30.3.2).

use botloft_core::protocol::PermissionMode;
use serde_json::{Value, json};

use super::AttachInput;

/// Where the thread works, what it asks before doing, the model, and the MCP
/// servers: Botloft's, with the token of this process, and those the owner
/// connected. `plain` leaves out what only some versions of Codex know, and
/// `sandboxed` says that the owner's Codex has a sandbox to run commands in.
pub(super) fn thread_params(input: &AttachInput, plain: bool, sandboxed: bool) -> Value {
    let planning = input.permission_mode == PermissionMode::Plan;
    let mut params = json!({
        "cwd": input.workspace,
        // A plan only reads; otherwise whatever needs more than reading is
        // asked, and Botloft asks the owner (spec 30).
        "approvalPolicy": if planning { "never" } else { "on-request" },
        "sandbox": "read-only",
        "config": {
            "mcp_servers": {
                "botloft": {
                    "url": format!("http://127.0.0.1:{}/mcp", input.port),
                    "http_headers": { "Authorization": format!("Bearer {}", input.token) },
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

/// The blocks of a message: text as it is, and an image as the data URL
/// `turn/start` takes.
pub(super) fn input_of(content: &Value) -> Vec<Value> {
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
            permission_mode,
            connected: Vec::new(),
        }
    }

    #[test]
    fn a_plan_asks_nothing_and_can_read_without_a_sandbox_of_the_owners() {
        let planning = input(PermissionMode::Plan);
        let params = thread_params(&planning, false, false);
        assert_eq!(params["approvalPolicy"], "never");
        assert_eq!(params["sandbox"], "read-only");
        assert_eq!(params["config"]["windows"]["sandbox"], "unelevated");
        // The owner's own choice stays, and so does it in the other modes.
        let theirs = thread_params(&planning, false, true);
        assert!(theirs["config"]["windows"].is_null());
        let asking = thread_params(&input(PermissionMode::Default), false, false);
        assert_eq!(asking["approvalPolicy"], "on-request");
        assert!(asking["config"]["windows"].is_null());
    }
}
