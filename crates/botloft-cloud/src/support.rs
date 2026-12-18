//! A report of a problem or a message to who answers (spec 52.6). The owner
//! writes it in the app after seeing the text; the server mails it to the
//! address in `[support]`, with the account's e-mail to reply to, and keeps
//! nothing of it but the brake's mark. Never the text: not in the log, not in
//! a table.

use std::time::Duration;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use lettre::message::Mailbox;
use serde::Deserialize;

use crate::app::AppState;
use crate::error::ApiError;
use crate::html::escape;
use crate::limits::{self, SUPPORT_PER_ACCOUNT, SUPPORT_PER_ACCOUNT_DAY, SUPPORT_PER_DAY};
use crate::mail_text::Locale;
use crate::mailer::Mail;
use crate::session::Computer;
use crate::tokens;

/// The most characters of the owner's note.
pub const MAX_TEXT: usize = 4_000;
/// The most characters of the technical text the app adds.
pub const MAX_DETAILS: usize = 12_000;

/// `[support]` of `cloud.toml`: who answers. Without it the route says so.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Support {
    /// The address the reports go to. A plain address or `Name <address>`.
    pub to: String,
}

impl Support {
    pub fn check(&self) -> anyhow::Result<()> {
        // Parsing refuses line breaks and other control characters too.
        self.to
            .parse::<Mailbox>()
            .map(|_| ())
            .map_err(|_| anyhow::anyhow!("[support] to is not an e-mail address"))
    }
}

#[derive(Deserialize)]
pub struct Report {
    #[serde(default)]
    kind: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    details: String,
    #[serde(default)]
    locale: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Problem,
    Message,
}

impl Kind {
    fn parse(tag: &str) -> Option<Self> {
        match tag {
            "problem" => Some(Self::Problem),
            "message" => Some(Self::Message),
            _ => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Problem => "Problem report",
            Self::Message => "Message",
        }
    }
}

/// The longest the server waits for the mail server in all. The Botloft
/// service waits 30 s for this server (and the app 60 s for the service), so
/// this answers first.
const SEND_TIMEOUT: Duration = Duration::from_secs(20);

fn no_support() -> ApiError {
    ApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "no_support",
        "This server has nobody to send reports to.",
    )
}

fn bad_report() -> ApiError {
    ApiError::new(
        StatusCode::BAD_REQUEST,
        "bad_report",
        "A report needs a kind and some text to send.",
    )
}

fn report_too_big() -> ApiError {
    ApiError::new(
        StatusCode::PAYLOAD_TOO_LARGE,
        "too_big",
        "A note may be 4000 characters at most, and the details 12000.",
    )
}

/// What the owner typed, as plain text: line breaks and tabs stay, every other
/// control character (a carriage return, an escape, a NUL) goes, and the ends
/// are trimmed.
fn clean(text: &str) -> String {
    let kept: String = text
        .chars()
        .filter(|c| matches!(c, '\n' | '\t') || !c.is_control())
        .collect();
    kept.trim().to_owned()
}

fn chars(text: &str) -> usize {
    text.chars().count()
}

/// The subject: fixed words and the account's e-mail, with nothing in it that
/// could break a header.
fn subject(kind: Kind, email: &str) -> String {
    let email: String = email.chars().filter(|c| !c.is_control()).collect();
    format!("[Botloft] {} - {email}", kind.label())
}

fn or_none(text: &str) -> &str {
    if text.is_empty() { "(none)" } else { text }
}

fn plain(email: &str, locale: &str, note: &str, details: &str) -> String {
    format!(
        "Account: {email}\nLanguage: {locale}\n\nNote:\n{}\n\nDetails:\n{}\n",
        or_none(note),
        or_none(details)
    )
}

/// The same, with the owner's text escaped and kept in `<pre>`.
fn page(email: &str, locale: &str, note: &str, details: &str) -> String {
    let pre = |text: &str| {
        format!(
            "<pre style=\"white-space:pre-wrap;font-family:monospace\">{}</pre>",
            escape(or_none(text))
        )
    };
    format!(
        "<p>Account: {}<br>Language: {}</p><p>Note:</p>{}<p>Details:</p>{}",
        escape(email),
        escape(locale),
        pre(note),
        pre(details)
    )
}

/// `POST /v1/support {kind, text, details, locale}` → `202`. The mail goes
/// out before the answer, within 20 s in all: past that the answer is
/// `mail_failed` like any failed send, though the mail may or may not have
/// gone out. Three brakes count first, and a failed send still counts against
/// them, so a broken mailer cannot be hammered either: 10 an hour and 30 a day
/// per account, 300 a day for the whole server.
pub async fn send(
    State(state): State<AppState>,
    Computer(who): Computer,
    Json(report): Json<Report>,
) -> Result<StatusCode, ApiError> {
    let Some(support) = &state.config.support else {
        return Err(no_support());
    };
    let kind = Kind::parse(&report.kind).ok_or_else(bad_report)?;
    let (note, details) = (clean(&report.text), clean(&report.details));
    if chars(&note) > MAX_TEXT || chars(&details) > MAX_DETAILS {
        return Err(report_too_big());
    }
    if note.is_empty() && (kind == Kind::Message || details.is_empty()) {
        return Err(bad_report());
    }

    let (account, now) = (
        tokens::hash(&format!("support:{}", who.account_id)),
        state.clock.now(),
    );
    let taken = state.db.run(|conn| {
        limits::take(
            conn,
            now,
            &[
                (&SUPPORT_PER_ACCOUNT, &account),
                (&SUPPORT_PER_ACCOUNT_DAY, &account),
                (&SUPPORT_PER_DAY, "all"),
            ],
        )
    })?;
    taken.map_err(ApiError::rate_limited)?;

    let locale = Locale::parse(&report.locale).tag();
    let mail = Mail {
        to: support.to.clone(),
        reply_to: Some(who.email.clone()),
        subject: subject(kind, &who.email),
        body: plain(&who.email, locale, &note, &details),
        html: page(&who.email, locale, &note, &details),
    };
    match tokio::time::timeout(SEND_TIMEOUT, state.mailer.send(mail)).await {
        Ok(Ok(())) => {}
        Ok(Err(_)) => return Err(ApiError::mail_failed()),
        Err(_) => {
            tracing::error!("sending a support message timed out");
            return Err(ApiError::mail_failed());
        }
    }
    // Only that it happened: no text, no address.
    tracing::info!("a support message was relayed");
    Ok(StatusCode::ACCEPTED)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn control_characters_go_but_lines_and_tabs_stay() {
        assert_eq!(
            clean("  a\r\nb\tc\u{0}\u{1b}[31m\u{7f}d \n"),
            "a\nb\tc[31md"
        );
    }

    #[test]
    fn the_subject_takes_no_line_break() {
        assert_eq!(
            subject(Kind::Message, "a@example.org\r\nBcc: x@example.org"),
            "[Botloft] Message - a@example.orgBcc: x@example.org"
        );
    }

    #[test]
    fn what_was_typed_is_escaped_in_the_page_and_not_in_the_text() {
        let text = plain("a@example.org", "en", "<script>x()</script>", "");
        assert!(text.contains("<script>x()</script>"));
        let html = page("a@example.org", "en", "<script>x()</script>", "");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;x()&lt;/script&gt;"));
    }

    #[test]
    fn the_support_address_must_be_one() {
        let ok = |to: &str| Support { to: to.to_owned() }.check().is_ok();
        assert!(ok("support@example.org"));
        assert!(ok("Botloft support <support@example.org>"));
        assert!(!ok("not an address"));
        assert!(!ok("a@example.org\r\nBcc: b@example.org"));
    }

    #[test]
    fn the_section_is_optional_and_checked_when_there() {
        let base = "public_url = \"https://cloud.example.org\"\n[smtp]\nhost = \"mail\"\n\
                    user = \"u\"\nfrom = \"Botloft <a@example.org>\"\n";
        let parse = |to: Option<&str>| {
            let section = to.map_or(String::new(), |to| format!("[support]\nto = \"{to}\"\n"));
            crate::config::Config::parse(&format!("{base}{section}"), "test")
        };
        assert!(parse(None).expect("none").support.is_none());
        let config = parse(Some("support@example.org")).expect("parse");
        assert_eq!(config.support.expect("section").to, "support@example.org");
        assert!(parse(Some("nobody")).is_err());
    }

    #[test]
    fn the_kinds_are_the_two_the_app_sends() {
        assert!(Kind::parse("problem").is_some());
        assert!(Kind::parse("message").is_some());
        assert!(Kind::parse("Problem").is_none());
        assert!(Kind::parse("").is_none());
    }
}
