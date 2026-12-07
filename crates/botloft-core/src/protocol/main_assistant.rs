//! The owner's main assistant (spec 49.1): the one assistant the app and the
//! phone open on. The daemon keeps which one it is, so every app and the
//! phone agree.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;

/// Which assistant is the main one; `null` when the owner chose none. Also
/// the params of `assistants.setMain`, where `null` takes the choice back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MainAssistant {
    pub bot_id: Option<BotId>,
}

/// Params of `assistants.meet` (spec 49.2): what the owner chose to call
/// the main assistant in its welcome.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MeetParams {
    pub bot_id: BotId,
    pub name: String,
    /// The app's language (`en`, `pt-BR`, `es`), for the assistant's first
    /// words; another value is ignored.
    #[serde(default)]
    #[cfg_attr(test, ts(optional))]
    pub language: Option<String>,
}
