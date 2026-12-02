//! Claude Code's task list, read from its tool calls (spec 45.3): what each
//! call that worked does to the list an agent keeps.

use serde_json::Value;

use crate::chat::one_line;
use crate::protocol::{TodoItem, TodoState};

/// The most steps kept in one list.
pub const MAX_TODOS: usize = 100;
/// The longest step kept, in characters.
const MAX_TEXT: usize = 200;

/// The tools that change the list: `TaskCreate` adds a step, `TaskUpdate`
/// changes one and the older `TodoWrite` writes the whole list.
pub fn changes_todos(name: &str) -> bool {
    matches!(name, "TaskCreate" | "TaskUpdate" | "TodoWrite")
}

/// Claude Code's tools for its list, the ones that only read it included
/// (`TaskList`, `TaskGet`). The app shows the list instead of these calls.
pub fn is_todo_tool(name: &str) -> bool {
    changes_todos(name) || matches!(name, "TaskList" | "TaskGet")
}

/// What a call that worked did to `list`; `false` when nothing changed.
/// `output` is what the tool printed and `result` Claude Code's own record
/// of it (`tool_use_result`), `null` when there is none.
pub fn apply(
    list: &mut Vec<TodoItem>,
    name: &str,
    input: &Value,
    output: &str,
    result: &Value,
) -> bool {
    let before = list.clone();
    match name {
        "TaskCreate" => create(list, input, output, result),
        "TaskUpdate" => update(list, input),
        "TodoWrite" => write(list, input),
        _ => {}
    }
    *list != before
}

fn text(input: &Value, name: &str) -> Option<String> {
    input[name]
        .as_str()
        .map(|text| one_line(text, MAX_TEXT))
        .filter(|text| !text.is_empty())
}

/// An id given as text or as a number.
fn id_of(value: &Value) -> Option<String> {
    match value {
        Value::String(id) if !id.is_empty() => Some(id.clone()),
        Value::Number(id) => Some(id.to_string()),
        _ => None,
    }
}

/// The id Claude Code gave a new step: in its record, else in what it
/// printed ("Task #3 created successfully: …").
fn created_id(output: &str, result: &Value) -> Option<String> {
    id_of(&result["task"]["id"]).or_else(|| {
        let rest = output.split_once('#')?.1;
        let id: String = rest.chars().take_while(char::is_ascii_digit).collect();
        (!id.is_empty()).then_some(id)
    })
}

fn create(list: &mut Vec<TodoItem>, input: &Value, output: &str, result: &Value) {
    let (Some(subject), Some(id)) = (text(input, "subject"), created_id(output, result)) else {
        return;
    };
    // Once every step is done, the next one starts a new list (spec 45.2).
    if list.iter().all(|todo| todo.state == TodoState::Completed) {
        list.clear();
    }
    if list.len() >= MAX_TODOS || list.iter().any(|todo| todo.id == id) {
        return;
    }
    list.push(TodoItem {
        id,
        subject,
        active_form: text(input, "activeForm"),
        state: TodoState::Pending,
    });
}

fn update(list: &mut Vec<TodoItem>, input: &Value) {
    let Some(id) = id_of(&input["taskId"]) else {
        return;
    };
    let Some(at) = list.iter().position(|todo| todo.id == id) else {
        return;
    };
    match input["status"].as_str() {
        Some("deleted") => {
            list.remove(at);
            return;
        }
        Some(status) => {
            if let Ok(state) = status.parse() {
                list[at].state = state;
            }
        }
        None => {}
    }
    if let Some(subject) = text(input, "subject") {
        list[at].subject = subject;
    }
    if let Some(active) = text(input, "activeForm") {
        list[at].active_form = Some(active);
    }
}

fn write(list: &mut Vec<TodoItem>, input: &Value) {
    let Some(todos) = input["todos"].as_array() else {
        return;
    };
    *list = todos
        .iter()
        .enumerate()
        .filter_map(|(at, todo)| {
            Some(TodoItem {
                id: id_of(&todo["id"]).unwrap_or_else(|| (at + 1).to_string()),
                subject: text(todo, "content")?,
                active_form: text(todo, "activeForm"),
                state: todo["status"].as_str()?.parse().ok()?,
            })
        })
        .take(MAX_TODOS)
        .collect();
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn created(list: &mut Vec<TodoItem>, id: &str, subject: &str) -> bool {
        apply(
            list,
            "TaskCreate",
            &json!({ "subject": subject, "description": "…", "activeForm": format!("{subject}ing") }),
            &format!("Task #{id} created successfully: {subject}"),
            &json!({ "task": { "id": id, "subject": subject } }),
        )
    }

    fn updated(list: &mut Vec<TodoItem>, input: Value) -> bool {
        apply(list, "TaskUpdate", &input, "Updated task", &Value::Null)
    }

    fn states(list: &[TodoItem]) -> Vec<(&str, TodoState)> {
        list.iter()
            .map(|todo| (todo.id.as_str(), todo.state))
            .collect()
    }

    #[test]
    fn created_steps_wait_and_updates_move_them_on() {
        let mut list = Vec::new();
        assert!(created(&mut list, "1", "Read"));
        assert!(created(&mut list, "2", "Test"));
        assert_eq!(list[0].active_form.as_deref(), Some("Reading"));
        assert!(updated(
            &mut list,
            json!({ "taskId": "1", "status": "in_progress" })
        ));
        assert!(updated(
            &mut list,
            json!({ "taskId": 2, "status": "completed", "subject": "Run the tests" })
        ));
        assert_eq!(
            states(&list),
            [("1", TodoState::InProgress), ("2", TodoState::Completed)]
        );
        assert_eq!(list[1].subject, "Run the tests");
        // Unknown steps and states change nothing.
        assert!(!updated(
            &mut list,
            json!({ "taskId": "9", "status": "completed" })
        ));
        assert!(!updated(
            &mut list,
            json!({ "taskId": "1", "status": "sideways" })
        ));
        assert!(updated(
            &mut list,
            json!({ "taskId": "1", "status": "deleted" })
        ));
        assert_eq!(states(&list), [("2", TodoState::Completed)]);
    }

    #[test]
    fn the_id_comes_from_the_record_or_the_printed_line() {
        let mut list = Vec::new();
        let input = json!({ "subject": "Draft" });
        assert!(apply(
            &mut list,
            "TaskCreate",
            &input,
            "Task #7 created successfully: Draft",
            &Value::Null,
        ));
        assert_eq!(list[0].id, "7");
        assert_eq!(list[0].active_form, None);
        // Nothing to go by: no step rather than a wrong one.
        assert!(!apply(
            &mut list,
            "TaskCreate",
            &input,
            "created",
            &Value::Null
        ));
    }

    #[test]
    fn a_finished_list_makes_room_for_the_next() {
        let mut list = Vec::new();
        created(&mut list, "1", "Old");
        updated(&mut list, json!({ "taskId": "1", "status": "completed" }));
        created(&mut list, "2", "New");
        assert_eq!(states(&list), [("2", TodoState::Pending)]);
        // One still open keeps the list going.
        created(&mut list, "3", "More");
        assert_eq!(list.len(), 2);
    }

    #[test]
    fn todo_write_replaces_the_whole_list() {
        let mut list = Vec::new();
        created(&mut list, "1", "Old");
        let input = json!({ "todos": [
            { "content": "Read the code", "status": "completed", "activeForm": "Reading the code" },
            { "content": "Fix it", "status": "in_progress", "activeForm": "Fixing it" },
            { "content": "", "status": "pending" },
            { "content": "Odd", "status": "unknown" },
        ] });
        assert!(apply(&mut list, "TodoWrite", &input, "", &Value::Null));
        assert_eq!(
            states(&list),
            [("1", TodoState::Completed), ("2", TodoState::InProgress)]
        );
        assert_eq!(list[1].active_form.as_deref(), Some("Fixing it"));
        assert!(!apply(&mut list, "TodoWrite", &input, "", &Value::Null));
    }

    #[test]
    fn reading_tools_count_but_change_nothing() {
        assert!(is_todo_tool("TaskList"));
        assert!(!changes_todos("TaskGet"));
        assert!(!is_todo_tool("Task"));
        let mut list = Vec::new();
        assert!(!apply(&mut list, "TaskList", &json!({}), "", &Value::Null));
    }
}
