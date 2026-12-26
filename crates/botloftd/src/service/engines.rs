//! `bots.setAgent` (spec 30.5): an agent goes on with another engine. Its
//! folder, memory, chat, routines and what it was given stay. The engines
//! keep a conversation each in its own way, so every one of the agent's
//! starts anew there, and its first message takes the end of the talk along
//! (`courier::recap`); the rest is still there to search.

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, Bot, BotEffort, BotModel, BotsSetAgentParams, ChatBody, NoticeCode, NoticeItem,
    NoticeLevel,
};
use botloft_store::{BotRecord, Store};
use tracing::info;

use super::first_assistant::{EFFORT, MODEL};
use super::{ApiError, ApiResult, bots, main_assistant, maker, moves};
use crate::claude_models;
use crate::seat::Seat;
use crate::state::Daemon;
use crate::tools::model::engine;

pub fn set_agent(daemon: &Daemon, params: BotsSetAgentParams) -> ApiResult<Bot> {
    let BotsSetAgentParams { bot_id, agent } = params;
    {
        let store = daemon.store();
        let (crew, record) = bots::active(&store, &bot_id)?;
        maker::refuse(&crew, "stays on Claude Code")?;
        if record.agent == agent {
            return Ok(bots::to_protocol(daemon, &store, &crew, record));
        }
    }
    if !daemon.supervisor.agent_enabled(agent) {
        return Err(ApiError::validation(format!(
            "bots that run on {} are not available yet",
            agent.as_str()
        )));
    }
    // Stopping it now would cut what it does.
    if daemon.supervisor.working(&bot_id) {
        return Err(ApiError::Conflict(
            "the agent is working: change its engine when it is done".to_owned(),
        ));
    }
    daemon.supervisor.hold(&bot_id);
    let changed = moves::settle(daemon, &bot_id).and_then(|()| change(daemon, &bot_id, agent));
    if changed.is_ok() {
        daemon.supervisor.forget_trouble(&bot_id);
    }
    daemon.supervisor.unhold(&bot_id, changed.is_ok());
    let (bot, seats) = changed?;
    for seat in &seats {
        crate::chat::items::add_to(
            daemon,
            seat,
            ChatBody::Notice(NoticeItem {
                level: NoticeLevel::Info,
                code: Some(NoticeCode::EngineChanged),
                text: engine(agent).to_owned(),
            }),
        );
    }
    // The models someone runs on are not the same any more (spec 53.5).
    claude_models::tell(daemon);
    info!(bot = %bot.id, engine = agent.as_str(), "an agent changed its engine");
    Ok(bot)
}

/// Saves the new engine of the stopped agent, checked again, and forgets
/// what was the old one's: its sessions, its model and what it reported.
/// Returns the conversations that had begun.
fn change(daemon: &Daemon, bot: &BotId, agent: AgentKind) -> ApiResult<(Bot, Vec<Seat>)> {
    let store = daemon.store();
    let (crew, mut record) = bots::active(&store, bot)?;
    let before = record.agent;
    record.agent = agent;
    record.agent_model = None;
    record.model_declined = None;
    // What one engine may run without asking says nothing of another.
    record.allowed_commands.clear();
    fit_model(daemon, &store, &mut record)?;
    if before != AgentKind::Claude {
        // Written for the engine it leaves: Claude Code has its own.
        let _ = std::fs::remove_file(
            daemon
                .paths
                .bot_workspace(&crew, &record.slug)
                .join("AGENTS.md"),
        );
    }
    store.set_bot_agent(&record.id, agent)?;
    store.update_bot(&record)?;
    store.set_effort_default(&record.id, None)?;
    store.set_model_in_use(&record.id, None)?;
    record.effort_default = None;
    record.model_in_use = None;
    let mut begun = Vec::new();
    // An archived one may come back, and its session was the old engine's too.
    let mut conversations = store.conversations(Some(&record.id))?;
    conversations.extend(store.archived_conversations(&record.id)?);
    for conversation in conversations {
        let talked = conversation.session_id.is_some()
            && store.conversation_activity(&conversation.id)?.is_some();
        // One that changed before anything was said there still has it to tell.
        if talked || store.recap_waits(&conversation.id)? {
            store.set_recap(&conversation.id, daemon.clock.now_ms())?;
        }
        if talked {
            begun.push(Seat::new(record.id.clone(), conversation.id.clone()));
        }
        store.set_conversation_session(&record.id, &conversation.id, None)?;
    }
    Ok((bots::changed(daemon, &store, &crew, record), begun))
}

/// The model and effort it runs on now: on Claude Code the ones it had
/// there, held at today's version (spec 53.4), or what a main assistant is
/// made with when it never had any (spec 49.1).
fn fit_model(daemon: &Daemon, store: &Store, record: &mut BotRecord) -> ApiResult<()> {
    record.model_version = None;
    if record.agent != AgentKind::Claude {
        return Ok(());
    }
    if record.model == BotModel::Default
        && record.effort == BotEffort::Default
        && main_assistant::is_main(store, &record.id)?
    {
        record.model = MODEL;
        record.effort = EFFORT;
    }
    record.model_version = claude_models::stands_for(daemon, &record.model);
    Ok(())
}
