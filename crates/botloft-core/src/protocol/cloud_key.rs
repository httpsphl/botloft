//! A new computer asking the account's other computers for the copy key
//! (spec 47.4), and the owner agreeing on one of them.

use serde::{Deserialize, Serialize};

/// `cloud.key_ask`: this computer's request, and the code both screens show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudKeyAsk {
    pub id: String,
    /// Six digits.
    pub code: String,
    /// Unix time in milliseconds.
    pub expires_at: i64,
}

/// Where this computer's request stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum CloudKeyAskState {
    Waiting,
    /// The key came and is kept.
    Ready,
    Refused,
    Expired,
}

/// `cloud.key_ask_check`
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudKeyAskCheck {
    pub state: CloudKeyAskState,
}

/// Another computer of the account asking for the key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudKeyRequest {
    pub id: String,
    /// The name of the computer that asks.
    pub device: String,
    /// The six digits its screen shows.
    pub code: String,
    /// Unix time in milliseconds.
    pub created_at: i64,
}

/// `cloud.key_requests` and the notification of the same name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudKeyRequests {
    pub requests: Vec<CloudKeyRequest>,
}

/// `cloud.key_approve` and `cloud.key_refuse`: which request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CloudKeyRequestParams {
    pub id: String,
}
