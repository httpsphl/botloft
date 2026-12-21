//! The Actions part of an agent's Overview (spec 33.11): what it did outside
//! its folders, newest first, with the message its conversation was working
//! on and whether the owner allowed it on a request. It is read from the
//! chat when asked, in every mode, also for calls made before it existed:
//! nothing new is kept.

mod classify;

use botloft_core::chat::one_line;
use botloft_core::ids::{BotId, ChatItemId, ConversationId};
use botloft_core::protocol::{
    ActionAllowed, ApprovalOrigin, ApprovalStatus, BotIdParams, ChatBody, OUTSIDE_ACTIONS_MAX,
    OutsideAction, OverviewActions, ToolStatus,
};
use botloft_store::Store;
use tracing::warn;

use crate::approvals::origin::of_message;
use crate::service::bots::active;
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

/// How many of the newest tool calls are looked at for the actions.
const SCANNED: u32 = 500;

/// Longest summary of an action, in characters.
const SUMMARY_MAX: usize = 300;

/// `overview.actions`: what the bot did outside its folders.
pub fn actions(daemon: &Daemon, params: BotIdParams) -> ApiResult<OverviewActions> {
    let store = daemon.store();
    let (crew, record) = active(&store, &params.bot_id)?;
    let folders = [
        daemon.paths.bot_workspace(&crew, &record.slug),
        daemon.paths.work_folder(&crew),
    ]
    .map(|folder| classify::normal(&folder.to_string_lossy()));
    let calls = store
        .finished_tool_calls(&record.id, classify::NAMED, SCANNED)
        .map_err(ApiError::from)?;
    let mut actions = Vec::new();
    for item in calls {
        let ChatBody::Tool(tool) = &item.body else {
            continue;
        };
        let Some(kind) = classify::kind_of(tool, &folders) else {
            continue;
        };
        let request = store
            .request_of_call(&record.id, &tool.tool_use_id)
            .map_err(ApiError::from)?;
        let (allowed, asked) = match request {
            None => (ActionAllowed::Already, None),
            Some((ApprovalStatus::Allowed, asked)) => (ActionAllowed::Owner, Some(asked)),
            // Denied, expired or still waiting: it did not run.
            Some(_) => continue,
        };
        let origin = asked
            .and_then(|asked| asked_origin(&store, &asked))
            .or_else(|| origin_at(&store, &record.id, &item.conversation_id, item.created_at));
        actions.push(OutsideAction {
            item_id: item.id.clone(),
            conversation_id: item.conversation_id.clone(),
            kind,
            tool_name: tool.name.clone(),
            summary: one_line(&tool.summary, SUMMARY_MAX),
            explanation: tool.explanation.clone(),
            failed: tool.status == ToolStatus::Failed,
            allowed,
            origin,
            at: item.created_at,
        });
        if actions.len() == OUTSIDE_ACTIONS_MAX {
            break;
        }
    }
    Ok(OverviewActions { actions })
}

/// The origin the request kept when it was made (spec 10.7); `None` for a
/// request made before requests kept one.
fn asked_origin(store: &Store, asked: &ChatItemId) -> Option<ApprovalOrigin> {
    match store.chat_item(asked) {
        Ok(Some(item)) => match item.body {
            ChatBody::Approval(approval) => approval.origin,
            _ => None,
        },
        Ok(None) => None,
        Err(err) => {
            warn!("could not read the request of an action: {err}");
            None
        }
    }
}

/// What `conversation` of `bot` had taken up at `at`.
fn origin_at(
    store: &Store,
    bot: &BotId,
    conversation: &ConversationId,
    at: i64,
) -> Option<ApprovalOrigin> {
    let message = store
        .read_message_at(bot, conversation, at)
        .and_then(|id| match id {
            Some(id) => store.message(&id),
            None => Ok(None),
        });
    match message {
        Ok(message) => message.map(|message| of_message(store, &message)),
        Err(err) => {
            warn!(bot = %bot, "could not read what an action came from: {err}");
            None
        }
    }
}
