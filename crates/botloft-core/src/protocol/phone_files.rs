//! The files between the phone and the computer (spec 28.14). Each waits on
//! the server, sealed with a key of its own; the key comes inside a sealed
//! message, so only the other side can open the file.

use serde::{Deserialize, Serialize};

use crate::ids::{AttachmentId, BotId};

/// The biggest file either side sends, in bytes, before the seal.
pub const PHONE_FILE_MAX: u64 = 20 << 20;

/// A file sealed for the other side: the phone's in a `send`, the
/// computer's in the answer to `file.get`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneFile {
    /// The file on the server (`fil_...`).
    pub id: String,
    /// The AES-256-GCM key that opens it, base64url; it seals this file only.
    pub key: String,
    pub name: String,
    pub media_type: String,
    /// The bytes of the file itself.
    pub size: u64,
}

impl std::fmt::Debug for PhoneFile {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        // Never the key: it opens the file.
        f.debug_struct("PhoneFile")
            .field("id", &self.id)
            .field("media_type", &self.media_type)
            .field("size", &self.size)
            .finish_non_exhaustive()
    }
}

/// A file in a conversation that the phone may ask the computer for: one
/// the owner sent with a message, or one an agent shared (spec 10).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum PhoneFileRef {
    Attachment {
        attachment_id: AttachmentId,
    },
    /// A `BotFile.path` of the agent's.
    BotFile {
        bot_id: BotId,
        path: String,
    },
}

/// A file as a conversation on the phone shows it, before it is opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct PhoneChatFile {
    pub file: PhoneFileRef,
    pub name: String,
    pub media_type: String,
    pub size: u64,
}
