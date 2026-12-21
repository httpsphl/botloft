//! What an agent did outside its folders, with the message it was working
//! on (spec 33.11): the Actions part of its Overview.

use serde::{Deserialize, Serialize};

use super::ApprovalOrigin;
use crate::ids::{ChatItemId, ConversationId};

/// Most actions `overview.actions` lists.
pub const OUTSIDE_ACTIONS_MAX: usize = 50;

text_enum!(
    /// What kind of thing an action did.
    ActionKind, "action kind" {
        /// A command (`Bash`, `PowerShell`): Botloft cannot tell what it changes.
        Command => "command",
        /// A file written or edited outside the agent's folders.
        File => "file",
        /// A click, a text or a key on a page of the agent's browser.
        Browser => "browser",
        /// A click, a text or a key in an app of the owner's computer.
        Desktop => "desktop",
        /// A click, a text or a key on a page of the owner's Chrome.
        Chrome => "chrome",
        /// A connected tool whose name does not say it only reads.
        Connector => "connector",
    }
);

text_enum!(
    /// How an action came to run.
    ActionAllowed, "action allowed" {
        /// The owner allowed it on its request.
        Owner => "owner",
        /// It ran without a request: a rule, the agent's mode or something
        /// the owner allowed before (a site, an app).
        Already => "already",
    }
);

/// One thing an agent did outside its folders.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct OutsideAction {
    /// The tool item in the chat.
    pub item_id: ChatItemId,
    pub conversation_id: ConversationId,
    pub kind: ActionKind,
    pub tool_name: String,
    /// The tool item's summary: the command, the file, the tool's input.
    pub summary: String,
    /// What the agent said a command is for (spec 10.1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub explanation: Option<String>,
    /// The call ended with an error: it may have done part of it.
    pub failed: bool,
    pub allowed: ActionAllowed,
    /// The message its conversation was working on when it ran (10.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub origin: Option<ApprovalOrigin>,
    pub at: i64,
}

/// What `overview.actions` answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct OverviewActions {
    /// Newest first, at most [`OUTSIDE_ACTIONS_MAX`].
    pub actions: Vec<OutsideAction>,
}
