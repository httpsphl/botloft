//! The tools `tools/list` returns (spec 10), in a fixed order so clients
//! can cache the list.

use serde_json::{Value, json};

use super::routine::PROMPT_MAX;
use super::suggest::{INSTRUCTIONS_MAX, REASON_MAX};
use crate::service::tasks::MAX_DEADLINE_MINUTES;
use botloft_core::validate::{NAME_MAX_CHARS, ROLE_MAX_CHARS};

pub const CREW_ROSTER: &str = "crew_roster";
pub const SEND_MESSAGE: &str = "send_message";
pub const COMPLETE_TASK: &str = "complete_task";
pub const MY_TASKS: &str = "my_tasks";
/// The chief's tool (spec 10.2); Claude Code names it `mcp__botloft__suggest_bot`.
pub const SUGGEST_BOT: &str = "suggest_bot";
/// Any bot's tool to ask for a routine (spec 20.12).
pub const SCHEDULE_ROUTINE: &str = "schedule_routine";
/// Claude Code's `--permission-prompt-tool` (spec 10.1).
pub const PERMISSION_PROMPT: &str = "permission_prompt";

/// Every tool, in order. On a server the ones that need the owner's own
/// computer are left out: the desktop and the owner's Chrome (spec 42.2).
pub fn tools(server: bool) -> Value {
    let mut tools = crew_tools();
    if let Value::Array(list) = &mut tools {
        // Before permission_prompt, which stays last.
        let at = list.len() - 1;
        let more: Vec<Value> = [
            super::share::tool(),
            super::question::tool(),
            super::question::note_tool(),
            super::card::tool(),
            super::document::tool(),
            super::history::tool(),
            super::key::tool(),
            super::plan::tool(),
            super::signal::tool(),
            super::wait::tool(),
        ]
        .into_iter()
        .chain(super::routine_catalog::tools())
        .chain([super::nothing_new::tool()])
        .chain(super::tracker_catalog::tools())
        .chain([super::news::tool()])
        .chain([
            super::bot_change::tool(),
            super::crew_access::tool(),
            super::connector::tool(),
            super::chrome::tool(),
            super::skill::tool(),
        ])
        .chain(super::templates::tools())
        .chain([super::retry::tool()])
        .chain([super::build::tool(), super::overview::tool()])
        .chain(super::activity::tools())
        .chain([super::crew_logo::tool()])
        .chain(super::crew_reach::tools())
        .chain(super::browser_catalog::tools())
        .chain(super::desktop_catalog::tools())
        .filter(|tool| !server || !needs_own_computer(tool))
        .collect();
        list.splice(at..at, more);
    }
    tools
}

/// A tool that works on the owner's own computer, not on a server.
fn needs_own_computer(tool: &Value) -> bool {
    tool["name"].as_str().is_some_and(|name| {
        name.starts_with(super::desktop::PREFIX) || name == super::chrome::ASK_CHROME
    })
}

/// The ids of the bot catalog, for `suggest_bot`'s `template`.
pub(super) fn template_ids() -> Vec<String> {
    crate::catalog::list(None)
        .into_iter()
        .map(|template| template.id)
        .collect()
}

/// The schedule's schema, as `schedule_routine` takes it, for the tools
/// that change a routine.
pub(super) fn schedule_schema() -> Value {
    crew_tools()
        .as_array()
        .and_then(|tools| tools.iter().find(|tool| tool["name"] == SCHEDULE_ROUTINE))
        .map(|tool| tool["inputSchema"]["properties"]["schedule"].clone())
        .unwrap_or_default()
}

fn crew_tools() -> Value {
    json!([
        {
            "name": CREW_ROSTER,
            "title": "Crew roster",
            "description": "Lists the other bots of your crew with their handle, name, role and \
                current state (idle, busy, offline...). Use it to find who can help and the \
                handle to send a message to. Each bot also shows its model, effort and \
                `week_cost_usd`: what its work of the last 7 days would cost at API prices, in \
                US dollars, to compare the bots (the owner's plan does not charge it; null for a \
                bot whose engine gives no price). `other_crews` lists the other crews the owner \
                linked you to, with the handles you may talk to and whose files you may read or \
                edit. With `crew`, the bots of another crew you reach.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "crew": {
                        "type": "string",
                        "description": "Another crew's name, only once the owner let you reach it.",
                    },
                },
                "additionalProperties": false,
            },
            "annotations": { "readOnlyHint": true },
        },
        {
            "name": SEND_MESSAGE,
            "title": "Send a message",
            "description": "Sends a note, or a task, to another bot of your crew. It is queued and \
                delivered when that bot can read it; do not wait for the answer, it arrives later \
                as a new message. With kind \"task\" the other bot must report back with \
                complete_task before the deadline.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "to": {
                        "type": "string",
                        "description": "Handle of the bot, as crew_roster shows it (\"revisor\" or \"@revisor\").",
                    },
                    "crew": {
                        "type": "string",
                        "description": "Another crew's name, for a bot of a crew the owner let you \
                            reach (ask_crew_access), or to answer a bot of another crew that wrote \
                            to you. Leave it out for your own crew.",
                    },
                    "body": {
                        "type": "string",
                        "description": "The message. Write it so it makes sense on its own.",
                    },
                    "kind": {
                        "type": "string",
                        "enum": ["note", "task"],
                        "description": "\"note\" (default) informs; \"task\" asks for work and a result.",
                    },
                    "deadline_minutes": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": MAX_DEADLINE_MINUTES,
                        "description": "For a task: minutes until it is due. Defaults to the crew setting.",
                    },
                },
                "required": ["to", "body"],
                "additionalProperties": false,
            },
        },
        {
            "name": COMPLETE_TASK,
            "title": "Complete a task",
            "description": "Reports the result of a task assigned to you. The bot that asked \
                receives the result as a message. Also works after the deadline.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": {
                        "type": "string",
                        "description": "The id from the task message, like tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0.",
                    },
                    "result": {
                        "type": "string",
                        "description": "What you did and found, or why it could not be done.",
                    },
                    "status": {
                        "type": "string",
                        "enum": ["done", "failed"],
                        "description": "\"done\" (default) or \"failed\".",
                    },
                },
                "required": ["task_id", "result"],
                "additionalProperties": false,
            },
        },
        {
            "name": MY_TASKS,
            "title": "My tasks",
            "description": "Lists the unfinished tasks assigned to you and those you asked other \
                bots for, with who, what was asked and the time left.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "role": {
                        "type": "string",
                        "enum": ["assigned", "requested"],
                        "description": "Only tasks assigned to you, or only those you requested. Both when absent.",
                    },
                },
                "additionalProperties": false,
            },
            "annotations": { "readOnlyHint": true },
        },
        {
            "name": SUGGEST_BOT,
            "title": "Suggest a new bot",
            "description": "Only for the crew's chief (crew_roster marks it). Suggests a new bot \
                for work that needs a specialist the crew lacks. The owner sees the suggestion in \
                your chat, may change it, and approves or declines it; the call waits for that. \
                Once approved the bot starts at once: give it work with send_message. If the owner \
                declines, do the work yourself or with the bots you have.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "maxLength": NAME_MAX_CHARS,
                        "description": "A short name, like \"Designer\". Its handle comes from it.",
                    },
                    "role": {
                        "type": "string",
                        "maxLength": ROLE_MAX_CHARS,
                        "description": "One line: what the bot does in the crew.",
                    },
                    "instructions": {
                        "type": "string",
                        "maxLength": INSTRUCTIONS_MAX,
                        "description": "Written to the new bot: what it works on, how, what it \
                            hands back and when to ask.",
                    },
                    "model": super::model::schema("\"haiku\" for simple, repetitive work; \
                        \"sonnet\" for most work; \"opus\" or \"fable\" for the hardest \
                        reasoning. The owner's plan default when absent."),
                    "effort": {
                        "type": "string",
                        "enum": ["default", "low", "medium", "high", "xhigh", "max"],
                        "description": "How much the bot thinks before it answers: \"low\" for \
                            quick, simple work, higher for hard problems. Its model's own level \
                            when absent.",
                    },
                    "runs_on": super::runs_on::schema(),
                    "reason": {
                        "type": "string",
                        "maxLength": REASON_MAX,
                        "description": "For the owner: why the crew needs this bot now.",
                    },
                    "template": {
                        "type": "string",
                        "enum": template_ids(),
                        "description": "A role of the bot catalog (list_bot_templates). Its \
                            role, instructions, model and effort are used for what you leave \
                            out, and your `instructions` are added after them under \"For this \
                            crew\". Without it, `role` and `instructions` are required.",
                    },
                },
                "required": ["name", "reason"],
                "additionalProperties": false,
            },
        },
        {
            "name": SCHEDULE_ROUTINE,
            "title": "Schedule a routine",
            "description": "Asks the owner for a routine: work done at set times, such as every \
                weekday at 08:00 or every 2 hours, or whenever a bot of the crew sends a signal \
                (send_signal), such as \"report-ready\". Each time, the bot gets your prompt as a \
                message, even after restarts. The owner sees the routine in your chat, may change \
                it, and approves or declines it; the call waits for that. Approved, it shows among \
                the bot's routines in the Botloft app. This is the only way to schedule work.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "maxLength": 80,
                        "description": "A short name the owner recognizes, like \"Morning inbox\".",
                    },
                    "prompt": {
                        "type": "string",
                        "maxLength": PROMPT_MAX,
                        "description": "What to do each time, written to the bot that runs it. \
                            Make it complete on its own: it arrives with no other context.",
                    },
                    "schedule": {
                        "description": "When it runs, in the owner's time zone. Runs must be at \
                            least 5 minutes apart.",
                        "oneOf": [
                            {
                                "type": "object",
                                "properties": {
                                    "kind": { "const": "weekly" },
                                    "days": {
                                        "type": "array",
                                        "items": { "type": "integer", "minimum": 1, "maximum": 7 },
                                        "minItems": 1,
                                        "description": "1 = Monday … 7 = Sunday.",
                                    },
                                    "time": { "type": "string", "description": "HH:MM, 24-hour." },
                                },
                                "required": ["kind", "days", "time"],
                                "additionalProperties": false,
                            },
                            {
                                "type": "object",
                                "properties": {
                                    "kind": { "const": "interval" },
                                    "minutes": { "type": "integer", "minimum": 5, "maximum": 10_080 },
                                },
                                "required": ["kind", "minutes"],
                                "additionalProperties": false,
                            },
                            {
                                "type": "object",
                                "properties": {
                                    "kind": { "const": "cron" },
                                    "expr": {
                                        "type": "string",
                                        "description": "5 fields: minute hour day month weekday.",
                                    },
                                },
                                "required": ["kind", "expr"],
                                "additionalProperties": false,
                            },
                            {
                                "type": "object",
                                "properties": {
                                    "kind": { "const": "signal" },
                                    "name": {
                                        "type": "string",
                                        "description": "The signal it waits for, like \
                                            \"report-ready\".",
                                    },
                                },
                                "required": ["kind", "name"],
                                "additionalProperties": false,
                            },
                        ],
                    },
                    "bot": {
                        "type": "string",
                        "description": "Handle of another bot of your crew the routine is for. \
                            Leave it out for a routine of your own.",
                    },
                },
                "required": ["name", "prompt", "schedule"],
                "additionalProperties": false,
            },
        },
        {
            "name": PERMISSION_PROMPT,
            "title": "Permission prompt",
            "description": "Used by Claude Code to ask the owner before a tool runs. Never call \
                it yourself: it decides nothing about what you do.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tool_name": { "type": "string" },
                    "input": { "type": "object" },
                    "tool_use_id": { "type": "string" },
                },
                "required": ["tool_name", "input"],
            },
        },
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(at: &str, schema: &Value) {
        match schema {
            Value::Object(map) => {
                if map.get("type").is_some_and(|kind| kind == "array") {
                    let items = map.get("items");
                    assert!(items.is_some_and(Value::is_object), "{at} has no items");
                }
                for (key, value) in map {
                    check(&format!("{at}.{key}"), value);
                }
            }
            Value::Array(list) => list.iter().for_each(|value| check(at, value)),
            _ => {}
        }
    }

    /// Google's models refuse every message of a bot when one tool leaves
    /// that out (spec 30.4).
    #[test]
    fn every_list_of_every_tool_says_what_is_in_it() {
        for tool in tools(false).as_array().expect("tools") {
            check(tool["name"].as_str().expect("name"), &tool["inputSchema"]);
        }
    }
}
