//! The phone's connection (spec 28.2 and 28.4): the relay, the phones the
//! owner connected and the code that connects a new one.

use serde::{Deserialize, Serialize};

/// Whether the computer's connection to the relay is up.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub enum MobileRelay {
    /// No phone is connected and none is being: nothing is open.
    Off,
    Connecting,
    Connected,
}

/// A phone the owner connected.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePhone {
    pub id: String,
    pub name: String,
    /// Unix time in milliseconds.
    pub paired_at: i64,
    /// When the phone last sent anything, in Unix milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub last_seen_at: Option<i64>,
    pub online: bool,
    /// The phone said its PIN is on (spec 28.13). Known only while it is
    /// connected, from its `hello`; false before that and for an old page.
    #[serde(default)]
    pub pin: bool,
}

/// A phone that opened the QR code and waits for the owner to compare the
/// code and accept it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileJoined {
    pub name: String,
    /// Six digits, the same on the phone's screen.
    pub code: String,
}

/// A QR code on screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairing {
    pub pair_id: String,
    /// Unix time in milliseconds the code stops working.
    pub expires_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub joined: Option<MobileJoined>,
}

/// `mobile.status`, and the `mobile.changed` notification.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileStatus {
    pub relay: MobileRelay,
    pub phones: Vec<MobilePhone>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(test, ts(optional))]
    pub pending: Option<MobilePairing>,
    /// The phones' powers (28.5) are on: a phone with its PIN on may allow
    /// for good and allow what is answered at the computer.
    #[serde(default)]
    pub powers: bool,
}

/// `mobile.pair_start`: what the QR code carries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairStarted {
    pub pair_id: String,
    /// The address the QR code holds, `#` and all.
    pub url: String,
    /// Seconds the code works.
    pub expires_in: u32,
}

/// `mobile.pair_cancel`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairIdParams {
    pub pair_id: String,
}

/// `mobile.pair_confirm`: the owner compared the codes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairConfirmParams {
    pub pair_id: String,
    pub accept: bool,
}

/// `mobile.revoke`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobileRevokeParams {
    pub phone_id: String,
}

/// The `mobile.pair_request` notification: a phone opened the code.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePairRequest {
    pub pair_id: String,
    pub name: String,
    pub code: String,
}

/// `mobile.set_powers`: turns the phones' powers (28.5) on or off.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MobilePowersParams {
    pub on: bool,
}
