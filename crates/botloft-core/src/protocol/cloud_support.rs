//! Reporting a problem or writing to support (spec 52.5).

use serde::{Deserialize, Serialize};

/// The most characters of the owner's note or message.
pub const SUPPORT_TEXT_MAX_CHARS: usize = 4_000;
/// The most characters of the technical details that go along.
pub const SUPPORT_DETAILS_MAX_CHARS: usize = 12_000;

/// What the owner sends to support.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum SupportKind {
    /// What the app registered about a problem, with an optional note.
    Problem,
    /// What the owner wrote, with the technical details if they allow.
    Message,
}

/// `cloud.support`: relayed by e-mail through the account's server. Neither
/// field is ever logged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudSupportParams {
    pub kind: SupportKind,
    /// The owner's note or message; up to 4 000 characters.
    #[serde(default)]
    pub text: String,
    /// What the screen showed under "what goes along"; up to 12 000.
    #[serde(default)]
    pub details: String,
}
