//! The library (spec 51): what every agent made, in one answer.

use serde::{Deserialize, Serialize};

use super::{BotFile, ChatItem};
use crate::ids::{BotId, CrewId};

/// The most documents `library.list` answers with, the newest ones.
pub const LIBRARY_DOCUMENTS_MAX: u32 = 200;

/// `library.list`: what the agents of every active crew made, and the
/// assistants, newest first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Library {
    /// The documents the agents showed (spec 48), at most
    /// [`LIBRARY_DOCUMENTS_MAX`], by when each last changed.
    pub documents: Vec<ChatItem>,
    /// The files (spec 8.5), each once, by when each last changed.
    pub files: Vec<LibraryFile>,
}

/// A file in the library, with whose it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LibraryFile {
    pub crew_id: CrewId,
    /// The agent that made it, or, when nobody is known to have, one of the
    /// crew through which `files.read` reaches it.
    pub bot_id: BotId,
    /// `bot_id` made it: its own calls wrote it, or it is in its own folder.
    /// False for a file that only showed up in the crew's work folder.
    pub own: bool,
    pub file: BotFile,
}
