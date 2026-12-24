//! How a turn of Codex ends (spec 30.3.2): as the bot meant, stopped, out of
//! the account's limit, without a sign-in or with an error.

use botloft_core::protocol::{ChatBody, NoticeCode, NoticeItem, NoticeLevel};
use serde_json::{Value, json};

use super::codex_decoder::CodexDecoder;
use crate::chat::{items, sink};
use crate::context;
use crate::seat::Seat;
use crate::service::resume;
use crate::state::Daemon;

impl CodexDecoder {
    pub(super) fn turn_completed(
        &mut self,
        daemon: &Daemon,
        bot: &Seat,
        generation: u64,
        turn: &Value,
    ) {
        let error = &turn["error"];
        let status = turn["status"].as_str().unwrap_or("error");
        let by_botloft = daemon.supervisor.took_quiet_stop(bot, generation);
        let stopped = match (status, by_botloft) {
            ("interrupted", true) => sink::Stopped::ByBotloft,
            ("interrupted", false) => sink::Stopped::ByOwner,
            _ => sink::Stopped::No,
        };
        self.close_left(daemon, bot, generation);
        if std::mem::take(&mut self.compacting) {
            self.compaction_over(daemon, bot, generation, status, error);
            return;
        }
        if signed_out(error) {
            self.signed_out(daemon, bot, generation);
            self.shared.turn_done();
            return;
        }
        if error["codexErrorInfo"] == "usageLimitExceeded" {
            self.limit_reached(daemon, bot, generation);
            self.shared.turn_done();
            return;
        }
        let error = (!matches!(status, "completed" | "interrupted"))
            .then(|| words(error).unwrap_or_else(|| status.to_owned()));
        let failed = error.is_some();
        let duration = turn["durationMs"].as_u64().unwrap_or_default();
        let tokens = self.tally.take();
        sink::turn_finished(daemon, bot, duration, tokens, None, error, stopped);
        self.shared.turn_done();
        sink::finish_turn(daemon, bot, generation, failed);
    }

    /// A compaction ends like a turn; its notice says what happened.
    fn compaction_over(
        &mut self,
        daemon: &Daemon,
        bot: &Seat,
        generation: u64,
        status: &str,
        error: &Value,
    ) {
        self.tally.take();
        match status {
            "completed" => {}
            "interrupted" => compact_failed(daemon, bot, None),
            _ => compact_failed(daemon, bot, words(error)),
        }
        self.shared.turn_done();
        sink::finish_turn(daemon, bot, generation, status != "completed");
    }

    /// Codex did not take the message: it is read, and its turn failed.
    pub(super) fn turn_refused(
        &self,
        daemon: &Daemon,
        bot: &Seat,
        generation: u64,
        why: Option<String>,
    ) {
        if let Some(uuid) = daemon.supervisor.oldest_message_began(bot, generation) {
            sink::message_read(daemon, bot, &uuid);
        }
        let error = why.unwrap_or_else(|| "the turn was refused".to_owned());
        let stopped = sink::Stopped::No;
        sink::turn_finished(daemon, bot, 0, None, None, Some(error), stopped);
        sink::finish_turn(daemon, bot, generation, true);
    }

    /// Nobody is signed in to Codex: only the owner can fix that, so the bot
    /// stops until they restart it (spec 7.3).
    pub(super) fn signed_out(&self, daemon: &Daemon, bot: &Seat, generation: u64) {
        notice(
            daemon,
            bot,
            NoticeCode::EngineSignedOut,
            "Codex is not signed in. Sign in to Codex (codex login), then restart this bot.",
        );
        daemon.supervisor.signed_out(bot, generation);
    }

    /// The account reached its usage limit: messages wait until it resets,
    /// and the bot carries on then (spec 7.3).
    fn limit_reached(&self, daemon: &Daemon, bot: &Seat, generation: u64) {
        notice(
            daemon,
            bot,
            NoticeCode::EngineLimit,
            "Codex reached its usage limit. Messages wait until it resets, and then the agent \
             carries on where it stopped.",
        );
        resume::cut_turn(daemon, bot, generation, self.limit_resets_at);
    }
}

/// The conversation was not compacted, and why when it is not the owner's
/// own doing.
pub(super) fn compact_failed(daemon: &Daemon, bot: &Seat, why: Option<String>) {
    context::status(daemon, bot, &json!({ "compact_result": "failed" }));
    if let Some(why) = why.filter(|why| !why.is_empty()) {
        notice(daemon, bot, NoticeCode::CompactFailed, &why);
    }
}

fn notice(daemon: &Daemon, bot: &Seat, code: NoticeCode, text: &str) {
    items::add_to(
        daemon,
        bot,
        ChatBody::Notice(NoticeItem {
            level: NoticeLevel::Error,
            code: Some(code),
            text: text.to_owned(),
        }),
    );
}

/// Whether a turn failed for want of a sign-in: Codex says so by name, or
/// only gives the status its service answered with.
fn signed_out(error: &Value) -> bool {
    let info = &error["codexErrorInfo"];
    info == "unauthorized"
        || info
            .as_object()
            .is_some_and(|kinds| kinds.values().any(|kind| kind["httpStatusCode"] == 401))
}

/// The words of an error. The service's own answer comes as it is, JSON and
/// all: only what it says is for the owner.
fn words(error: &Value) -> Option<String> {
    let message = error["message"].as_str()?;
    let answer: Value = serde_json::from_str(message).unwrap_or_default();
    let said = answer["error"]["message"].as_str().unwrap_or(message);
    Some(said.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_sign_in_is_known_by_name_or_by_status() {
        let info = |info: Value| signed_out(&json!({ "message": "x", "codexErrorInfo": info }));
        assert!(info(json!("unauthorized")));
        // What Codex 0.165 said of a 401.
        assert!(info(
            json!({ "httpConnectionFailed": { "httpStatusCode": 401 } })
        ));
        assert!(!info(
            json!({ "httpConnectionFailed": { "httpStatusCode": 500 } })
        ));
        assert!(!info(json!("other")));
        assert!(!signed_out(&Value::Null));
    }

    #[test]
    fn an_answer_of_the_service_is_read_out_of_its_json() {
        let error = |message: &str| words(&json!({ "message": message }));
        let raw = r#"{"error":{"message":"The model is not for this account.","type":"x"}}"#;
        assert_eq!(
            error(raw).as_deref(),
            Some("The model is not for this account.")
        );
        assert_eq!(error("stream closed").as_deref(), Some("stream closed"));
        assert_eq!(words(&Value::Null), None);
    }
}
