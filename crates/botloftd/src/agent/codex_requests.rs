//! What Codex asks before it does something (spec 30.3.2). Botloft's own
//! tools go through, a folder it fences is refused at once, and for the rest
//! the bot's mode, a rule or the owner decides, one file at a time.

use std::path::PathBuf;
use std::sync::Arc;

use botloft_core::protocol::PermissionMode;
use serde_json::{Value, json};

use super::asking::{self, touches};
use super::codex_decoder::CodexDecoder;
use super::codex_tools::{self, Tool};
use crate::seat::Seat;
use crate::state::Daemon;

/// Why a fenced folder is refused (spec 7.5).
const FENCED: &str = "That folder belongs to another crew or to Botloft, and is not yours to use.";

/// The answer for a yes or a no.
type Reply = fn(bool) -> Value;

fn decision(allow: bool) -> Value {
    json!({ "decision": if allow { "accept" } else { "decline" } })
}

fn action(allow: bool) -> Value {
    json!({ "action": if allow { "accept" } else { "decline" }, "content": null })
}

impl CodexDecoder {
    pub(super) fn server_request(
        &self,
        daemon: &Arc<Daemon>,
        bot: &Seat,
        generation: u64,
        method: &str,
        id: &Value,
        params: &Value,
    ) {
        let item = params["itemId"].as_str().unwrap_or_default().to_owned();
        match method {
            "mcpServer/elicitation/request" if params["serverName"] == "botloft" => {
                self.shared.respond(id, action(true));
            }
            "mcpServer/elicitation/request" => match self.connected(params) {
                Some((item, tool)) => {
                    self.decide(daemon, bot, generation, id, item, vec![tool], action);
                }
                // A server with a form of its own for the owner.
                None => self.shared.respond(id, action(false)),
            },
            "item/commandExecution/requestApproval" => {
                let tool = self.command(&item, params);
                self.decide(daemon, bot, generation, id, item, vec![tool], decision);
            }
            "item/fileChange/requestApproval" => {
                let files = self.open.get(&item);
                let files = files.map(|open| open.tools.clone()).unwrap_or_default();
                // Nobody can answer for files that are not named.
                if files.is_empty() {
                    self.shared.respond(id, decision(false));
                } else {
                    self.decide(daemon, bot, generation, id, item, files, decision);
                }
            }
            // More of the computer for the rest of the turn: each command
            // that needs it asks by itself.
            "item/permissions/requestApproval" => {
                let none = json!({ "permissions": {}, "scope": "turn" });
                self.shared.respond(id, none);
            }
            _ => self.shared.refuse(id, "not supported by Botloft"),
        }
    }

    /// The tool of a connected server that a request is about, with its item:
    /// the request names the tool and not the item.
    fn connected(&self, params: &Value) -> Option<(String, Tool)> {
        let about = &params["_meta"]["tool_params"];
        let tool = tool_in(params["message"].as_str().unwrap_or_default());
        if tool.is_none() && about.is_null() {
            return None;
        }
        let server = params["serverName"].as_str().unwrap_or("mcp");
        let name = format!("mcp__{server}__{}", tool.unwrap_or("tool"));
        let running = self
            .open
            .values()
            .flat_map(|open| &open.tools)
            .find(|tool| tool.name == name && tool.input == *about);
        let id = running.map(|tool| tool.id.clone()).unwrap_or_default();
        let tool = Tool {
            id: id.clone(),
            name,
            input: about.clone(),
        };
        Some((id, tool))
    }

    /// The command a request is about, with what the bot says it is for.
    fn command(&self, item: &str, params: &Value) -> Tool {
        // What it types into a command that already runs is another matter
        // than that command, whose item it names.
        let typed = params["kind"] == "writeStdin";
        let known = self.open.get(item).and_then(|open| open.tools.first());
        let command = match known.filter(|_| !typed) {
            Some(tool) => tool.input["command"].clone(),
            None if typed => params["command"].clone(),
            None => json!(codex_tools::command(params)),
        };
        let mut input = json!({ "command": command });
        if let Some(why) = params["reason"].as_str().filter(|_| !typed) {
            input["description"] = json!(why);
        }
        Tool {
            id: item.to_owned(),
            name: "Bash".to_owned(),
            input,
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn decide(
        &self,
        daemon: &Arc<Daemon>,
        bot: &Seat,
        generation: u64,
        id: &Value,
        item: String,
        tools: Vec<Tool>,
        reply: Reply,
    ) {
        // Another crew's folder, or Botloft's own: not for the owner to be
        // asked about (spec 7.5).
        if let Some(tool) = tools.iter().find(|tool| fenced(&self.fenced, tool)) {
            let about = (tool.name.as_str(), &tool.input);
            self.shared.deny(id, reply(false), &item, about, FENCED);
            return;
        }
        let (daemon, shared) = (Arc::clone(daemon), Arc::clone(&self.shared));
        let (bot, id) = (bot.clone(), id.clone());
        // The owner may take a while: the output goes on in the meantime.
        tokio::spawn(async move {
            for tool in &tools {
                if let Err(why) = allowed(&daemon, &bot, generation, tool).await {
                    let about = (tool.name.as_str(), &tool.input);
                    shared.deny(&id, reply(false), &item, about, &why);
                    return;
                }
            }
            shared.respond(&id, reply(true));
        });
    }
}

/// Whether the tool goes ahead: the bot's mode, a rule of the bot, or the
/// owner (spec 10.1). An error is why not, for the bot.
async fn allowed(daemon: &Daemon, bot: &Seat, generation: u64, tool: &Tool) -> Result<(), String> {
    let mode = asking::mode(daemon, bot);
    let edit = matches!(
        tool.name.as_str(),
        "Write" | "Edit" | "MultiEdit" | "Delete"
    );
    if mode == PermissionMode::BypassPermissions || (mode == PermissionMode::AcceptEdits && edit) {
        return Ok(());
    }
    asking::decide(daemon, bot, generation, &tool.name, &tool.input, &tool.id).await
}

fn fenced(folders: &[PathBuf], tool: &Tool) -> bool {
    ["file_path", "command"]
        .iter()
        .filter(|_| !tool.name.starts_with("mcp__"))
        .filter_map(|key| tool.input[*key].as_str())
        .any(|text| touches(folders, text))
}

/// The tool a request of an MCP server is about: the name in quotes in its
/// message ("Allow the x MCP server to run tool \"y\"?").
fn tool_in(message: &str) -> Option<&str> {
    let (_, rest) = message.split_once("tool \"")?;
    rest.split_once('"').map(|(name, _)| name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_tool_is_the_name_in_quotes_of_the_message() {
        assert_eq!(
            tool_in("Allow the linkedin MCP server to run tool \"read_profile\"?"),
            Some("read_profile")
        );
        assert_eq!(tool_in("something else"), None);
    }
}
