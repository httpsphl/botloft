//! How a turn of `agy acp` ends (spec 30.3): its error, with what the plan
//! has left, its tokens, and a compaction.

use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{
    AgentKind, ChatBody, NoticeCode, NoticeItem, NoticeLevel, TokenUsage,
};
use serde_json::{Value, json};

use super::agy_usage;
use super::agy_wire::{self, SIGNED_OUT, Shared};
use crate::chat::items;
use crate::chat::sink::{self, Stopped};
use crate::context;
use crate::plan_usage::plans;
use crate::seat::Seat;
use crate::state::Daemon;

/// What `agy` says when Google's service refuses a call: "⚠ INVALID_ARGUMENT
/// (code 400): ...", in a piece of the reply of its own.
pub(super) fn complaint(piece: &str) -> Option<&str> {
    piece.trim_start().strip_prefix("⚠ ").map(str::trim_end)
}

/// The number of "(code 400)".
pub(super) fn code(complaint: &str) -> Option<i64> {
    let (_, rest) = complaint.split_once("(code ")?;
    rest.split_once(')')?.0.parse().ok()
}

/// The error of a turn whose last words were `complaint`. `agy` ends it like
/// any other, only without the `usage` of a turn that reached the model.
pub(super) fn refused(complaint: &str, result: &Value) -> Option<Value> {
    let code = code(complaint);
    if result["stopReason"] == "cancelled" || (code.is_none() && result["usage"].is_object()) {
        return None;
    }
    // The service does not know who asks: the sign-in is no longer good.
    let code = if code == Some(401) { SIGNED_OUT } else { 0 };
    Some(json!({ "code": code, "message": complaint }))
}

/// The turn ended with an error. `agy` does not say that a limit was
/// reached in a way that is documented, so the plan's usage decides.
pub(super) fn failed(
    shared: &Arc<Shared>,
    daemon: &Arc<Daemon>,
    bot: &Seat,
    generation: u64,
    error: &Value,
    ran: Duration,
) {
    if error["code"].as_i64() == Some(SIGNED_OUT) {
        signed_out(daemon, bot, generation);
        shared.turn_done();
        return;
    }
    let (daemon, shared) = (Arc::clone(daemon), Arc::clone(shared));
    let (bot, why) = (bot.clone(), agy_wire::message(error));
    tokio::spawn(async move {
        let asking = Arc::clone(&daemon);
        let asked = tokio::task::spawn_blocking(move || plans::ask(&asking, AgentKind::Agy, 0));
        let _ = asked.await;
        if !daemon.supervisor.is_current(&bot, generation) {
            return;
        }
        if let Some(resets_at) = agy_usage::spent(&daemon, shared.model().as_deref()) {
            notice(
                &daemon,
                &bot,
                NoticeCode::EngineLimit,
                "Antigravity reached its usage limit. Messages wait until it resets, and then \
                 the agent carries on where it stopped.",
            );
            crate::service::resume::cut_turn(&daemon, &bot, generation, resets_at);
        } else {
            let ms = millis(ran);
            sink::turn_finished(&daemon, &bot, ms, None, None, Some(why), Stopped::No);
        }
        shared.turn_done();
        sink::finish_turn(&daemon, &bot, generation, true);
    });
}

/// `/compact` ended. One that called no model compacted nothing, and
/// what it printed says why.
pub(super) fn compacted(daemon: &Daemon, bot: &Seat, said: &str, outcome: &Result<Value, Value>) {
    let why = match outcome {
        Ok(result) if result["stopReason"] == "cancelled" => None,
        Ok(result) if result["usage"].is_object() => {
            context::compacted(
                daemon,
                bot,
                &json!({ "compact_metadata": { "trigger": "manual" } }),
            );
            // How much is left is known at the next message.
            context::unknown(daemon, bot);
            return;
        }
        Ok(_) => Some(complaint(said).unwrap_or(said).to_owned()),
        Err(error) => Some(agy_wire::message(error)),
    };
    context::status(daemon, bot, &json!({ "compact_result": "failed" }));
    if let Some(why) = why.filter(|why| !why.is_empty()) {
        notice(daemon, bot, NoticeCode::CompactFailed, &why);
    }
}

/// `inputTokens` leaves the cache out; the thoughts are in `outputTokens`.
pub(super) fn tokens(usage: &Value) -> Option<TokenUsage> {
    let count = |key: &str| usage[key].as_u64().unwrap_or_default();
    usage.is_object().then(|| TokenUsage {
        input: count("inputTokens"),
        cache_write: count("cachedWriteTokens"),
        reloaded: 0,
        cache_read: count("cachedReadTokens"),
        output: count("outputTokens"),
    })
}

/// What the parts of a turn used together.
pub(super) fn plus(one: Option<TokenUsage>, other: Option<TokenUsage>) -> Option<TokenUsage> {
    let (Some(one), Some(other)) = (one, other) else {
        return one.or(other);
    };
    Some(TokenUsage {
        input: one.input + other.input,
        cache_write: one.cache_write + other.cache_write,
        reloaded: one.reloaded + other.reloaded,
        cache_read: one.cache_read + other.cache_read,
        output: one.output + other.output,
    })
}

pub(super) fn millis(ran: Duration) -> u64 {
    u64::try_from(ran.as_millis()).unwrap_or(u64::MAX)
}

fn notice(daemon: &Daemon, bot: &Seat, code: NoticeCode, text: &str) {
    let level = match code {
        NoticeCode::CompactFailed => NoticeLevel::Warning,
        _ => NoticeLevel::Error,
    };
    let notice = NoticeItem {
        level,
        code: Some(code),
        text: text.to_owned(),
    };
    items::add_to(daemon, bot, ChatBody::Notice(notice));
}

/// Only the owner can sign in: the bot stops until they do (spec 7.3).
pub(super) fn signed_out(daemon: &Daemon, bot: &Seat, generation: u64) {
    notice(
        daemon,
        bot,
        NoticeCode::EngineSignedOut,
        "Antigravity is not signed in. Sign in to it (agy login), then restart this agent.",
    );
    daemon.supervisor.signed_out(bot, generation);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_google_refused_is_an_error_and_a_warning_of_the_bot_is_not() {
        let done = json!({ "stopReason": "end_turn" });
        let used = json!({ "stopReason": "end_turn", "usage": { "inputTokens": 1 } });
        let said = "\n⚠ INVALID_ARGUMENT (code 400): missing field.\n";
        let said = complaint(said).expect("a complaint");
        let error = refused(said, &done).expect("an error");
        assert_eq!(
            error["message"],
            "INVALID_ARGUMENT (code 400): missing field."
        );
        // Also when an earlier call of the turn went well.
        assert!(refused(said, &used).is_some());
        let gone = refused("UNAUTHENTICATED (code 401): who?", &done).expect("an error");
        assert_eq!(gone["code"], SIGNED_OUT);

        let own = complaint("⚠ Mind the step.").expect("the same sign");
        assert_eq!(refused(own, &used), None);
        assert!(refused(own, &done).is_some(), "no model wrote it");
        assert_eq!(complaint("Mind the step."), None);
    }
}
