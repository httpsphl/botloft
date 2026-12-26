//! Botloft's words in those of the Agent Client Protocol, as `agy acp`
//! speaks it (spec 30.3).

use botloft_core::protocol::PermissionMode;
use serde_json::{Value, json};

use super::AttachInput;

/// The first `agy` whose `acp` obeys the `permissions` of `settings.json`,
/// which are the bot's fence (spec 30.3).
const OLDEST: (u32, u32, u32) = (1, 5, 30);

/// Why an `agy` of this version does not run a bot. One that cannot be read
/// passes.
pub(super) fn too_old(version: &str) -> Option<String> {
    let needs = needs(version)?;
    Some(format!(
        "Antigravity {version} is too old, Botloft needs {needs} or newer; run `agy update`"
    ))
}

/// The oldest version that works, when `version` is older.
pub(super) fn needs(version: &str) -> Option<String> {
    parts(version).filter(|version| *version < OLDEST)?;
    let (major, minor, patch) = OLDEST;
    Some(format!("{major}.{minor}.{patch}"))
}

/// The `initialize` of Botloft. Nothing is offered: files and commands are
/// `agy`'s own to handle, and the owner is asked with `ask_owner` (spec 23),
/// not with its forms.
pub(super) fn hello() -> Value {
    json!({
        "protocolVersion": 1,
        "clientCapabilities": {
            "fs": { "readTextFile": false, "writeTextFile": false },
            "terminal": false,
        },
        "clientInfo": { "name": "botloft", "version": env!("CARGO_PKG_VERSION") },
    })
}

/// A session: where the bot works and its MCP servers. Which of the crew's
/// tools are in the model's sight from the start is said by each tool
/// (`tools/plain.rs`).
pub(super) fn session_params(input: &AttachInput) -> Value {
    let mut servers = vec![json!({
        "type": "http",
        "name": "botloft",
        "url": format!("http://127.0.0.1:{}/mcp", input.port),
        "headers": [{ "name": "Authorization", "value": format!("Bearer {}", input.token) }],
    })];
    let connected = input.connected.iter();
    servers.extend(connected.map(|(slug, entry)| server(slug, entry)));
    json!({
        "cwd": input.workspace,
        "mcpServers": servers,
    })
}

/// `agy`'s own mode for the bot's. A bot that asks for nothing stays in the
/// default one: Botloft answers its requests (spec 30.3).
pub(super) fn mode_id(mode: PermissionMode) -> &'static str {
    match mode {
        PermissionMode::AcceptEdits => "accept-edits",
        PermissionMode::Plan => "plan",
        PermissionMode::Auto => "auto",
        PermissionMode::Default | PermissionMode::BypassPermissions => "default",
    }
}

/// Whether the entries of `list` have one whose `key` is `value`.
pub(super) fn lists(list: &Value, key: &str, value: &str) -> bool {
    list.as_array()
        .is_some_and(|entries| entries.iter().any(|entry| entry[key] == value))
}

/// "1.6.3" as numbers; what follows a dash is left out.
fn parts(version: &str) -> Option<(u32, u32, u32)> {
    let version = version.split(['-', '+']).next()?;
    let mut numbers = version.trim().split('.').map(str::parse);
    match (numbers.next(), numbers.next(), numbers.next()) {
        (Some(Ok(a)), Some(Ok(b)), Some(Ok(c))) => Some((a, b, c)),
        _ => None,
    }
}

/// The blocks of a neutral line as the protocol's.
pub(super) fn blocks(content: &Value) -> Vec<Value> {
    let blocks = content.as_array().map(Vec::as_slice).unwrap_or_default();
    blocks
        .iter()
        .filter_map(|block| match block["type"].as_str() {
            Some("text") => Some(json!({ "type": "text", "text": block["text"] })),
            Some("image") => Some(json!({
                "type": "image",
                "mimeType": block["media_type"],
                "data": block["data"],
            })),
            _ => None,
        })
        .collect()
}

/// A connected tool (`workspace::connected::with_secrets`) as the protocol
/// names it: headers and variables are lists of names and values there.
fn server(slug: &str, entry: &Value) -> Value {
    let pairs = |map: &Value| -> Vec<Value> {
        map.as_object()
            .into_iter()
            .flatten()
            .map(|(name, value)| json!({ "name": name, "value": value }))
            .collect()
    };
    if entry["url"].is_null() {
        json!({
            "name": slug,
            "command": entry["command"],
            "args": entry["args"],
            "env": pairs(&entry["env"]),
        })
    } else {
        json!({
            "type": "http",
            "name": slug,
            "url": entry["url"],
            "headers": pairs(&entry["http_headers"]),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_read_whatever_follows_it() {
        assert_eq!(parts("1.6.3"), Some((1, 6, 3)));
        assert_eq!(parts("1.5.30-beta.2"), Some((1, 5, 30)));
        assert_eq!(parts("soon"), None);
        assert_eq!(parts(""), None);
        assert!(too_old("1.5.4").is_some());
        assert_eq!(too_old("1.5.30"), None);
        assert_eq!(too_old("soon"), None);
    }

    #[test]
    fn a_connected_tool_has_its_secrets_as_names_and_values() {
        let http =
            json!({ "url": "https://x/mcp", "http_headers": { "Authorization": "Bearer k" } });
        assert_eq!(
            server("notes", &http),
            json!({ "type": "http", "name": "notes", "url": "https://x/mcp",
                "headers": [{ "name": "Authorization", "value": "Bearer k" }] })
        );
        let stdio = json!({ "command": "uvx", "args": ["notes"], "env": { "KEY": "v" } });
        assert_eq!(
            server("notes", &stdio),
            json!({ "name": "notes", "command": "uvx", "args": ["notes"],
                "env": [{ "name": "KEY", "value": "v" }] })
        );
        // The protocol wants the lists even when there is nothing in them.
        let bare = json!({ "command": "uvx", "args": [] });
        assert_eq!(server("notes", &bare)["env"], json!([]));
    }
}
