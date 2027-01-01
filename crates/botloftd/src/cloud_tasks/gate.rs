//! Who answers Claude Code when it asks to make or change a task (spec
//! 54.6): a small MCP server with one tool, open only while Botloft's own
//! short run is on. It says yes once, to the very request the owner
//! confirmed, and no to anything else. No agent has its token.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};

use crate::secrets::TokenHash;
use crate::state::Daemon;

/// The path of its address.
pub const PATH: &str = "/cloud-tasks/mcp";
/// The tool, as `--permission-prompt-tool` names it.
pub const TOOL: &str = "mcp__owner__permission_prompt";
const NAME: &str = "permission_prompt";
/// The tool of Claude Code it is about.
pub const TRIGGER: &str = "RemoteTrigger";
/// MCP revisions that open with `initialize`, newest first.
const VERSIONS: [&str; 3] = ["2025-11-25", "2025-06-18", "2025-03-26"];

/// The request that is open now.
struct Open {
    token: TokenHash,
    want: Value,
    allowed: bool,
}

#[derive(Default)]
pub struct Gate(Mutex<Option<Open>>);

impl Gate {
    fn lock(&self) -> MutexGuard<'_, Option<Open>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Lets `want` through once, for who has `token`.
    pub fn open(&self, token: &str, want: Value) {
        *self.lock() = Some(Open {
            token: TokenHash::of(token),
            want,
            allowed: false,
        });
    }

    /// Nothing more goes through. Whether the request did.
    pub fn close(&self) -> bool {
        self.lock().take().is_some_and(|open| open.allowed)
    }

    fn knows(&self, token: &str) -> bool {
        self.lock()
            .as_ref()
            .is_some_and(|open| open.token.matches(token))
    }

    /// The answer to a permission request, as Claude Code reads it.
    pub fn decide(&self, token: &str, asked: &Value) -> Value {
        let mut open = self.lock();
        let Some(open) = open.as_mut().filter(|open| open.token.matches(token)) else {
            return no("Nothing is waiting for an answer.");
        };
        if open.allowed {
            return no("It was done already. Do not do it again.");
        }
        if asked["tool_name"] != TRIGGER || asked["input"] != open.want {
            return no("Not the request the owner confirmed. Send it exactly as it was given.");
        }
        open.allowed = true;
        json!({ "behavior": "allow", "updatedInput": open.want })
    }
}

fn no(message: &str) -> Value {
    json!({ "behavior": "deny", "message": message })
}

/// `POST /cloud-tasks/mcp`.
pub async fn handle(
    State(daemon): State<Arc<Daemon>>,
    headers: HeaderMap,
    Json(request): Json<Value>,
) -> Response {
    // Claude Code sends no Origin; a browser always does (DNS rebinding).
    if headers.contains_key(header::ORIGIN) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let gate = &daemon.cloud_tasks.gate;
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok()?.strip_prefix("Bearer "))
        .filter(|token| gate.knows(token));
    let Some(token) = token else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let Some(id) = request.get("id") else {
        return StatusCode::ACCEPTED.into_response();
    };
    let params = &request["params"];
    let result = match request["method"].as_str().unwrap_or_default() {
        "initialize" => {
            let asked = params["protocolVersion"].as_str().unwrap_or_default();
            let version = VERSIONS.iter().find(|version| **version == asked);
            json!({
                "protocolVersion": version.unwrap_or(&VERSIONS[0]),
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "owner", "version": env!("CARGO_PKG_VERSION") },
            })
        }
        "ping" => json!({}),
        "tools/list" => json!({ "tools": [{
            "name": NAME,
            "description": "Asks the owner.",
            "inputSchema": { "type": "object", "additionalProperties": true },
        }] }),
        "tools/call" if params["name"] == NAME => {
            let answer = gate.decide(token, &params["arguments"]).to_string();
            json!({ "content": [{ "type": "text", "text": answer }] })
        }
        _ => {
            let error = json!({ "code": -32601, "message": "method not found" });
            let body = json!({ "jsonrpc": "2.0", "id": id, "error": error });
            return (StatusCode::BAD_REQUEST, Json(body)).into_response();
        }
    };
    Json(json!({ "jsonrpc": "2.0", "id": id, "result": result })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_confirmed_request_passes_and_only_once() {
        let gate = Gate::default();
        let want = json!({ "action": "update", "trigger_id": "t", "body": { "enabled": false } });
        let ask = |input: Value| json!({ "tool_name": TRIGGER, "input": input });
        let allowed = |answer: Value| answer["behavior"] == "allow";

        assert!(!allowed(gate.decide("key", &ask(want.clone()))));
        gate.open("key", want.clone());
        assert!(!allowed(gate.decide("other", &ask(want.clone()))));
        let mut other = want.clone();
        other["body"]["enabled"] = json!(true);
        assert!(!allowed(gate.decide("key", &ask(other))));
        let shell = json!({ "tool_name": "Bash", "input": want });
        assert!(!allowed(gate.decide("key", &shell)));

        assert!(allowed(gate.decide("key", &ask(want.clone()))));
        assert!(!allowed(gate.decide("key", &ask(want.clone()))));
        assert!(gate.close());
        assert!(!allowed(gate.decide("key", &ask(want))));
    }
}
