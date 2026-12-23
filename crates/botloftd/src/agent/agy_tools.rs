//! Antigravity's tools in the words the chat knows (spec 8.4, 30.3), so that
//! a command shows as a command, an edit as an edit and its list of steps as
//! the agent's checklist.

use serde_json::{Map, Value, json};

/// The tool of a `tool_call` and its input, as Claude Code would name them.
/// Others keep their own name and parameters.
pub(super) fn named(call: &Value) -> (String, Value) {
    let name = call["name"].as_str().unwrap_or("tool");
    let args = if call["args"].is_object() {
        &call["args"]
    } else {
        &call["rawInput"]
    };
    let renamed = |to: &str, fields: &[(&str, &str)]| {
        let mut input = Map::new();
        for (field, from) in fields {
            if !args[*from].is_null() {
                input.insert((*field).to_owned(), args[*from].clone());
            }
        }
        (to.to_owned(), Value::Object(input))
    };
    match name {
        "run_command" => renamed(
            "Bash",
            &[("command", "CommandLine"), ("description", "toolSummary")],
        ),
        "read_file" => renamed("Read", &[("file_path", "Path")]),
        "write_file" => renamed("Write", &[("file_path", "Path"), ("content", "Content")]),
        "edit_file" => renamed(
            "Edit",
            &[
                ("file_path", "Path"),
                ("old_string", "Target"),
                ("new_string", "Replacement"),
            ],
        ),
        "search_web" => renamed("WebSearch", &[("query", "query")]),
        "update_steps" => ("TodoWrite".to_owned(), steps(&args["steps"])),
        // A tool of a server that is not in the model's sight from the start.
        "call_mcp_tool" => (
            format!(
                "mcp__{}__{}",
                args["ServerName"].as_str().unwrap_or("mcp"),
                args["ToolName"].as_str().unwrap_or("tool")
            ),
            args["Arguments"].clone(),
        ),
        _ => match name.strip_prefix("mcp_botloft_") {
            Some(tool) => {
                let mut input = args.clone();
                if let Some(input) = input.as_object_mut() {
                    // `agy`'s own words about the call, not the tool's.
                    input.remove("toolSummary");
                }
                (format!("mcp__botloft__{tool}"), input)
            }
            None => (name.to_owned(), args.clone()),
        },
    }
}

/// The whole list of steps, as the older `TodoWrite` of Claude Code has it.
fn steps(steps: &Value) -> Value {
    let todos: Vec<Value> = steps
        .as_array()
        .into_iter()
        .flatten()
        .map(|step| {
            let status = match step["status"].as_str() {
                Some("done" | "completed") => "completed",
                Some("in_progress") => "in_progress",
                _ => "pending",
            };
            json!({ "content": step["title"], "status": status })
        })
        .collect();
    json!({ "todos": todos })
}

/// The document of a plan the owner is asked to read: `agy` writes it in a
/// folder of its own, where the owner would never see it.
pub(super) fn plan(call: &Value) -> Option<&str> {
    let args = &call["args"];
    let about = &args["ArtifactMetadata"];
    (call["name"] == "write_file"
        && (about["RequestFeedback"] == true || about["UserFacing"] == true))
        .then(|| args["Content"].as_str())
        .flatten()
        .filter(|text| !text.trim().is_empty())
}

/// What the tool gave back, as text.
pub(super) fn output(update: &Value) -> String {
    let raw = &update["rawOutput"];
    if let Some(text) = raw.as_str().or_else(|| raw["output"].as_str()) {
        return printed(text).to_owned();
    }
    update["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|part| part["content"]["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

/// What a command printed, without the words `agy` puts before it when all
/// went well.
fn printed(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("Command exited with code 0.") else {
        return text;
    };
    let rest = rest.trim_start();
    let rest = rest.strip_prefix("Command output:").unwrap_or(rest);
    rest.trim_matches(['\r', '\n'])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(name: &str, args: Value) -> (String, Value) {
        named(&json!({ "name": name, "args": args }))
    }

    #[test]
    fn a_command_and_a_file_take_the_names_the_chat_knows() {
        let (name, input) = call(
            "run_command",
            json!({ "CommandLine": "echo hi", "WaitMsBeforeAsync": 500, "toolSummary": "Say hi" }),
        );
        assert_eq!(name, "Bash");
        assert_eq!(
            input,
            json!({ "command": "echo hi", "description": "Say hi" })
        );
        let (name, input) = call(
            "edit_file",
            json!({ "Path": "C:/a/b.txt", "Target": "two", "Replacement": "TWO" }),
        );
        assert_eq!(name, "Edit");
        assert_eq!(
            input,
            json!({ "file_path": "C:/a/b.txt", "old_string": "two", "new_string": "TWO" })
        );
        let (name, input) = call(
            "write_file",
            json!({ "Path": "C:/a/b.txt", "Content": "x", "Overwrite": false }),
        );
        assert_eq!(name, "Write");
        assert_eq!(input, json!({ "file_path": "C:/a/b.txt", "content": "x" }));
    }

    #[test]
    fn the_tools_of_a_server_are_named_after_it() {
        let (name, input) = call(
            "mcp_botloft_send_message",
            json!({ "to": "writer", "toolSummary": "Tell the writer" }),
        );
        assert_eq!(name, "mcp__botloft__send_message");
        assert_eq!(input, json!({ "to": "writer" }));
        let (name, input) = call(
            "call_mcp_tool",
            json!({ "ServerName": "my-notes", "ToolName": "read_note", "Arguments": { "id": 3 } }),
        );
        assert_eq!(name, "mcp__my-notes__read_note");
        assert_eq!(input, json!({ "id": 3 }));
        assert_eq!(call("swarm", json!({ "a": 1 })).0, "swarm");
    }

    #[test]
    fn the_steps_become_the_checklist() {
        let (name, input) = call(
            "update_steps",
            json!({ "steps": [
                { "status": "done", "title": "Read" },
                { "status": "in_progress", "title": "Edit" },
                { "status": "todo", "title": "Tell" },
            ] }),
        );
        assert_eq!(name, "TodoWrite");
        let states: Vec<&str> = input["todos"]
            .as_array()
            .expect("todos")
            .iter()
            .filter_map(|todo| todo["status"].as_str())
            .collect();
        assert_eq!(states, ["completed", "in_progress", "pending"]);
        assert_eq!(input["todos"][0]["content"], "Read");
    }

    #[test]
    fn only_a_document_for_the_owner_is_a_plan() {
        let plan_of = |about: Value| {
            let call = json!({ "name": "write_file", "args": {
                "Path": "C:/x/plan.md", "Content": "## Plan", "ArtifactMetadata": about } });
            plan(&call).map(str::to_owned)
        };
        assert_eq!(
            plan_of(json!({ "RequestFeedback": true })).as_deref(),
            Some("## Plan")
        );
        assert_eq!(plan_of(json!({ "UserFacing": false })), None);
        assert_eq!(plan_of(Value::Null), None);
    }

    #[test]
    fn the_output_is_text_wherever_it_comes() {
        assert_eq!(output(&json!({ "rawOutput": "a" })), "a");
        assert_eq!(output(&json!({ "rawOutput": { "output": "b" } })), "b");
        let ran = |text: &str| output(&json!({ "rawOutput": text }));
        assert_eq!(
            ran("Command exited with code 0.\n\nCommand output:\nfim\n"),
            "fim"
        );
        assert_eq!(ran("Command exited with code 0."), "");
        let failed = "Command exited with code 1.\n\nCommand output:\nno";
        assert_eq!(ran(failed), failed);
        let content = json!({ "rawOutput": {}, "content": [
            { "type": "diff", "path": "p" },
            { "type": "content", "content": { "type": "text", "text": "c" } },
        ] });
        assert_eq!(output(&content), "c");
    }
}
