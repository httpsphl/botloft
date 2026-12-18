//! `cloud.support` (spec 52.5): the owner's report or message, relayed to
//! support by the account's server. The text and the details are never kept
//! here and never logged.

use botloft_core::protocol::{
    CloudSupportParams, SUPPORT_DETAILS_MAX_CHARS, SUPPORT_TEXT_MAX_CHARS, SupportKind,
};

use super::cloud::{fail, run, signed_in};
use super::{ApiError, ApiResult};
use crate::state::Daemon;

/// Checked before the network: a report with nothing in it, or too long,
/// never leaves this computer. Returns the trimmed text and details.
fn checked(params: &CloudSupportParams) -> ApiResult<(&str, &str)> {
    let (text, details) = (params.text.trim(), params.details.trim());
    let rule = |reason: &'static str, message: &str| ApiError::Rule {
        reason,
        message: message.to_owned(),
    };
    if text.chars().count() > SUPPORT_TEXT_MAX_CHARS {
        return Err(rule("too_big", "the message is too long"));
    }
    if details.chars().count() > SUPPORT_DETAILS_MAX_CHARS {
        return Err(rule("too_big", "the technical details are too long"));
    }
    let empty = match params.kind {
        SupportKind::Message => text.is_empty(),
        SupportKind::Problem => text.is_empty() && details.is_empty(),
    };
    if empty {
        return Err(rule("bad_report", "there is nothing to send"));
    }
    Ok((text, details))
}

/// `cloud.support`
pub fn send(daemon: &Daemon, params: CloudSupportParams) -> ApiResult<()> {
    let (text, details) = checked(&params)?;
    let (server, credentials) = signed_in(daemon)?;
    let kind = match params.kind {
        SupportKind::Problem => "problem",
        SupportKind::Message => "message",
    };
    run(server.support(
        &credentials.token,
        kind,
        text,
        details,
        &daemon.desktop.locale(),
    ))
    .map_err(|err| fail(daemon, err))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(kind: SupportKind, text: &str, details: &str) -> CloudSupportParams {
        CloudSupportParams {
            kind,
            text: text.to_owned(),
            details: details.to_owned(),
        }
    }

    #[test]
    fn a_message_needs_a_text_and_a_problem_needs_one_of_the_two() {
        assert!(checked(&params(SupportKind::Message, "  ", "details")).is_err());
        assert!(checked(&params(SupportKind::Problem, "", " ")).is_err());
        assert!(checked(&params(SupportKind::Problem, "", "details")).is_ok());
        assert!(checked(&params(SupportKind::Message, "hello", "")).is_ok());
    }

    #[test]
    fn the_limits_count_characters_not_bytes() {
        let text = "é".repeat(SUPPORT_TEXT_MAX_CHARS);
        assert!(checked(&params(SupportKind::Message, &text, "")).is_ok());
        let more = "é".repeat(SUPPORT_TEXT_MAX_CHARS + 1);
        assert!(checked(&params(SupportKind::Message, &more, "")).is_err());
        let details = "x".repeat(SUPPORT_DETAILS_MAX_CHARS + 1);
        assert!(checked(&params(SupportKind::Problem, "", &details)).is_err());
    }
}
