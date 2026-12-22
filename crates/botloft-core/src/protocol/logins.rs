//! Shared site logins (spec 35): the owner signs in to a site once, in a
//! Botloft window, and chooses which agents use that login.

use serde::{Deserialize, Serialize};

use crate::ids::BotId;

/// A site the owner signed in to, and the agents that have the login.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct SiteLogin {
    /// The host in lowercase without `www.`, as in spec 21.5: "reddit.com".
    pub site: String,
    /// When the owner last signed in, in Unix milliseconds.
    pub signed_at: i64,
    pub bot_ids: Vec<BotId>,
}

/// What `logins.list` answers, and `logins.changed` brings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginList {
    pub logins: Vec<SiteLogin>,
    /// The site of the window open for the owner to sign in, if any.
    pub window: Option<String>,
}

/// `logins.changed`: the list after a change. When a window closed,
/// `closed` names its site and `found` says whether a login was there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsChanged {
    pub list: LoginList,
    pub closed: Option<String>,
    pub found: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsOpenParams {
    /// The page to sign in on: "reddit.com" or "https://www.reddit.com/login".
    pub address: String,
    /// The agent that needs the login, which gets it once the owner signed
    /// in; its open request to sign in there is then done (spec 35.7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub bot_id: Option<BotId>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsOpenResult {
    pub site: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsShareParams {
    pub site: String,
    /// The agents to give the login to. Only what changes is sent, so two
    /// changes one after the other never undo each other.
    #[serde(default)]
    pub give: Vec<BotId>,
    /// The agents to take it from; the ones in neither list stay as they are.
    #[serde(default)]
    pub take: Vec<BotId>,
}

/// What `logins.share` answers: the login as it is now, and the agents it
/// could not be given to or taken from, which stay as they were.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsShareResult {
    pub login: SiteLogin,
    pub refused: Vec<LoginRefused>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginRefused {
    pub bot_id: BotId,
    pub why: LoginRefusal,
}

/// Why an agent's browser did not take a login.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum LoginRefusal {
    /// It is open in a window of its own (spec 21.11).
    Window,
    /// The agent is in the middle of something with it closed, such as
    /// waiting for the owner to allow a site.
    Busy,
    /// It did not open, or did not answer.
    Browser,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LoginsSiteParams {
    pub site: String,
}
