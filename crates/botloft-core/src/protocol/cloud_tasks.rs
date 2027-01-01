//! Routines in Claude's own cloud (spec 54): the private GitHub folder a
//! crew's tasks work in, and exactly what of an agent goes there. With the
//! params of the `cloudTasks.*` methods, all of them the owner's only.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;

/// The crew's repository on GitHub, a "folder" to the owner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskFolder {
    /// `owner/name`.
    pub name: String,
    /// Its page on GitHub.
    pub url: String,
}

/// What `cloudTasks.folder` and `cloudTasks.setFolder` answer.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskFolderState {
    /// `null` until the owner gives one.
    pub folder: Option<TaskFolder>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SetTaskFolderParams {
    /// Any agent of the crew: the folder is the whole crew's.
    pub bot_id: BotId,
    /// As GitHub shows it: the page's address, the clone address or
    /// `owner/name`.
    pub address: String,
}

text_enum!(
    /// What a file of the copy is (spec 54.5).
    TaskFileKind, "task file kind" {
        /// The rules of the task, the same for every agent.
        Rules => "rules",
        /// Who the agent is and its instructions.
        Instructions => "instructions",
        /// The notes of its memory the owner chose.
        Memory => "memory",
        /// A file the owner chose.
        File => "file",
    }
);

/// One file that goes to the cloud.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskFile {
    /// Where it is in the repository.
    pub path: String,
    pub kind: TaskFileKind,
    pub size: u64,
    /// The whole text of what Botloft writes; `null` for the owner's files,
    /// which `files.read` shows.
    pub text: Option<String>,
    /// Where a chosen file is on this computer.
    pub source: Option<String>,
}

text_enum!(
    /// Why something chosen cannot go.
    TaskProblemKind, "task problem" {
        /// It has a key or a password in it.
        Key => "key",
        /// Not there any more, or not one of the agent's files.
        Gone => "gone",
        /// Bigger than one file, or than all of them together, may be.
        TooBig => "too_big",
        /// More files than fit.
        TooMany => "too_many",
    }
);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskProblem {
    pub kind: TaskProblemKind,
    /// What has it: instructions, the memory, or the file in `source`.
    pub part: TaskFileKind,
    pub source: Option<String>,
}

/// What to send of an agent. A list left out is the one last sent, or
/// nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskCopyParams {
    pub bot_id: BotId,
    /// Notes of its memory, as `memory.notes` gives their lines.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub memory: Option<Vec<String>>,
    /// Paths of its files, as `files.list` gives them.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub files: Option<Vec<String>>,
}

/// What `cloudTasks.preview` answers: what would be sent now, whole.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskCopyPreview {
    pub folder: Option<TaskFolder>,
    pub files: Vec<TaskFile>,
    /// With any, nothing can be sent.
    pub problems: Vec<TaskProblem>,
    /// The notes that go, out of the ones asked for: one no longer in the
    /// memory is left out.
    pub memory: Vec<String>,
    /// Stands for all of `files` and the folder: `cloudTasks.send` sends
    /// only what has it.
    pub fingerprint: String,
    /// When a copy was last sent, Unix ms.
    pub sent_at: Option<i64>,
    /// The copy last sent is this one.
    pub up_to_date: bool,
}

/// The owner's OK to what a preview showed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskSendParams {
    pub bot_id: BotId,
    pub memory: Vec<String>,
    pub files: Vec<String>,
    pub fingerprint: String,
}

/// What `cloudTasks.send` answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct TaskSent {
    pub folder: TaskFolder,
    /// The commit that has it.
    pub commit: String,
    pub sent_at: i64,
}
