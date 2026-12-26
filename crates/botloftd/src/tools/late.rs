//! A tool that waits for the owner longer than the bot's engine waits for a
//! tool (spec 30.3). Antigravity gives up after three minutes, and nothing
//! in its session changes that. Before then the bot hears that the owner has
//! not answered; the request stays open in the chat, and what comes of it
//! reaches the bot later, in a message.

use std::sync::Arc;
use std::time::Duration;

use axum::http::StatusCode;
use botloft_core::ids::MessageId;
use botloft_core::protocol::{Message, MessageKind, SenderKind, error_code};
use serde_json::{Value, json};
use tokio::task::JoinHandle;
use tracing::warn;

use super::era::Era;
use super::respond::respond;
use super::{Failure, called, calls, decorate, engine_of};
use crate::rpc::jsonrpc::Request;
use crate::seat::Seat;
use crate::service::bots::active;
use crate::service::messages;
use crate::state::Daemon;

type Answered = Result<Value, Failure>;

/// What a call that goes on without its bot reads for now.
const NOT_YET: &str = "This is taking longer than your engine waits for a tool: most likely the \
    owner has not answered yet. It was not refused, and the request stays open in your chat. \
    Do not call the tool again. Tell the owner, in a few words, that it waits for them; then go \
    on with what does not need it, or end your turn. What comes of it reaches you later, in a \
    message from Botloft.";

/// Answers `request`, in time for an engine that does not wait for long.
pub(super) async fn answer(
    daemon: &Arc<Daemon>,
    seat: &Seat,
    generation: u64,
    era: Era,
    request: &Request,
) -> Answered {
    let engine = crate::agent::of(engine_of(daemon, seat));
    let patience = engine.and_then(|engine| engine.tool_patience());
    let (Some(tool), Some(patience)) = (called(request), patience) else {
        return respond(daemon, seat, generation, era, request).await;
    };
    let mut work = Work::start(daemon, seat, generation, era, request);
    if let Some(answered) = work.within(patience).await {
        return answered;
    }
    tokio::spawn(tell_later(
        Arc::clone(daemon),
        seat.clone(),
        generation,
        tool.to_owned(),
        work,
    ));
    let waits = calls::tool_result(Ok(json!({ "waiting": true, "note": NOT_YET })));
    Ok(decorate(era, request, waits))
}

/// The tool at work, apart from the call: it ends with whoever holds it, as
/// the call itself does when the engine hangs up.
struct Work(JoinHandle<Answered>);

impl Work {
    fn start(
        daemon: &Arc<Daemon>,
        seat: &Seat,
        generation: u64,
        era: Era,
        request: &Request,
    ) -> Self {
        let (daemon, seat, request) = (Arc::clone(daemon), seat.clone(), request.clone());
        Self(tokio::spawn(async move {
            respond(&daemon, &seat, generation, era, &request).await
        }))
    }

    /// What it answered, or `None` when it is still at work after `patience`.
    async fn within(&mut self, patience: Duration) -> Option<Answered> {
        let ended = tokio::time::timeout(patience, &mut self.0).await.ok()?;
        Some(ended.unwrap_or_else(|_| {
            Err(Failure::new(
                StatusCode::OK,
                error_code::INTERNAL_ERROR,
                "the tool stopped halfway",
            ))
        }))
    }
}

impl Drop for Work {
    fn drop(&mut self) {
        self.0.abort();
    }
}

async fn tell_later(
    daemon: Arc<Daemon>,
    seat: Seat,
    generation: u64,
    tool: String,
    mut work: Work,
) {
    let Ok(Ok(result)) = (&mut work.0).await else {
        return;
    };
    // The process ended, and the request with it: nothing came of it.
    if !daemon.supervisor.is_current(&seat, generation) {
        return;
    }
    let body = format!(
        "What came of `{tool}`, which was waiting for the owner: {}",
        readable(&result)
    );
    let store = daemon.store();
    let crew = match active(&store, &seat) {
        Ok((crew, _)) => crew.id,
        Err(err) => {
            warn!(bot = %seat, "could not tell an agent what came of a tool: {err}");
            return;
        }
    };
    let note = Message {
        id: MessageId::generate(),
        crew_id: crew,
        from_kind: SenderKind::System,
        from_bot_id: None,
        to_bot_id: seat.bot.clone(),
        kind: MessageKind::System,
        body,
        task_id: None,
        routine_id: None,
        question_id: None,
        reply_to: None,
        attachments: Vec::new(),
        created_at: daemon.clock.now_ms(),
    };
    let to = seat.conversation.clone();
    if let Err(err) = messages::post_to(&daemon, &store, note, None, to) {
        warn!(bot = %seat, "could not tell an agent what came of a tool: {err}");
    }
}

/// A tool's result for a message, which the owner sees too: its note, and
/// then one line for each of the other fields.
fn readable(result: &Value) -> String {
    let parts = result["content"].as_array().into_iter().flatten();
    let mut said: Vec<String> = Vec::new();
    for part in parts {
        match part["text"].as_str() {
            Some(text) => said.push(fields(text).unwrap_or_else(|| text.to_owned())),
            None => said.push("(What it showed is not here: call the tool again.)".to_owned()),
        }
    }
    said.join("\n")
}

fn fields(text: &str) -> Option<String> {
    let Ok(Value::Object(mut fields)) = serde_json::from_str(text) else {
        return None;
    };
    let note = fields.remove("note");
    let mut lines = Vec::new();
    lines.extend(note.as_ref().and_then(Value::as_str).map(str::to_owned));
    lines.extend(fields.iter().map(|(name, value)| match value.as_str() {
        Some(word) => format!("- {name}: {word}"),
        None => format!("- {name}: {value}"),
    }));
    Some(lines.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_result_reads_as_its_note_and_its_fields() {
        let result = calls::tool_result(Ok(json!({
            "created": true,
            "name": "Monday report",
            "note": "The owner approved it.",
        })));
        assert_eq!(
            readable(&result),
            "The owner approved it.\n- created: true\n- name: Monday report"
        );
        let refused = calls::tool_result(Err("The page is gone.".to_owned()));
        assert_eq!(readable(&refused), "The page is gone.");
        let picture = json!({ "content": [
            { "type": "text", "text": "The page:" },
            { "type": "image", "data": "aGk=" },
        ] });
        assert!(readable(&picture).ends_with("call the tool again.)"));
    }
}
