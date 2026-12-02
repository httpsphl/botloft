//! The list of steps an agent keeps while it works on something long (spec
//! 45): Claude Code's own task list, shown as a list.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;

text_enum!(
    /// Where a step of an agent's list stands (spec 45.1).
    TodoState, "todo state" {
        Pending => "pending",
        InProgress => "in_progress",
        Completed => "completed",
    }
);

/// One step of an agent's list (spec 45.1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TodoItem {
    /// The agent's own id for the step, such as `"3"`.
    pub id: String,
    /// What the step is, as the agent wrote it.
    pub subject: String,
    /// The step as it reads while under way ("Running the tests"); `null`
    /// when the agent gave none.
    pub active_form: Option<String>,
    pub state: TodoState,
}

/// Params of the `bot.todos` notification: the main conversation's whole
/// list, which replaces the one before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotTodosChanged {
    pub bot_id: BotId,
    pub todos: Vec<TodoItem>,
}
