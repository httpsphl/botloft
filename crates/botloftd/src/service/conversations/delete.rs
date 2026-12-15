//! `conversations.delete` (spec 40.3): the owner deletes an archived
//! conversation for good. The store takes its rows in one transaction; the
//! files sent in it stay in the agent's folder. Then, with the store let
//! go, what the daemon kept of it in memory goes, and the apps hear that its
//! open questions closed.

use botloft_core::protocol::{ConversationDeleted, ConversationIdParams, QuestionStatus};
use tracing::info;

use super::other;
use crate::seat::Seat;
use crate::service::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

/// Deletes an archived conversation: never the main one, and never one
/// still open (archiving first also stops its process).
pub fn delete(daemon: &Daemon, params: ConversationIdParams) -> ApiResult<ConversationDeleted> {
    let store = daemon.store();
    let record = other(&store, &params.conversation_id, "deleted")?;
    if record.archived_at.is_none() {
        return Err(ApiError::validation(
            "archive the conversation before deleting it",
        ));
    }
    // Archiving stops the process a moment later: until then the
    // supervisor still has it.
    if daemon.supervisor.status_of(&record.id).is_some() {
        return Err(ApiError::Conflict(
            "the conversation is still stopping: try again in a moment".into(),
        ));
    }
    let waiting = store.pending_approvals_in(&record.id)?;
    let questions = store.open_questions_in(&record.id)?;
    store
        .delete_conversation(&record.id)
        .map_err(|source| ApiError::Delete {
            what: "conversation",
            source,
        })?
        .ok_or_else(|| ApiError::NotFound(format!("conversation {} does not exist", record.id)))?;
    drop(store);

    // The store is let go: these take locks of their own.
    daemon.approvals.forget(&waiting);
    crate::todos::forget(daemon, &Seat::new(record.bot_id.clone(), record.id.clone()));
    daemon.contexts.forget(&record.id);
    // Gone unanswered: the home and the phones close them, as if dismissed.
    let now = daemon.clock.now_ms();
    for mut question in questions {
        question.status = QuestionStatus::Dismissed;
        question.answered_at = Some(now);
        daemon.emit(Event::QuestionChanged(question));
    }
    let gone = ConversationDeleted {
        conversation_id: record.id,
        bot_id: record.bot_id,
    };
    info!(bot = %gone.bot_id, conversation = %gone.conversation_id, "conversation deleted");
    daemon.emit(Event::ConversationDeleted(gone.clone()));
    Ok(gone)
}
