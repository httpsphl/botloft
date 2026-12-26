//! `bots.move` (spec 46.8): an agent goes into another crew, or out of its
//! crew to the assistants, and back. Its folder moves with it, so it stops
//! first and starts again in a new conversation: Claude Code keeps a
//! conversation by its folder. Memory, chat, routines and what it was given
//! go with it.

use std::path::Path;
use std::time::{Duration, Instant};

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{
    Bot, BotsMoveParams, ChatBody, Crew, CrewDeleted, NoticeCode, NoticeItem, NoticeLevel,
    PermissionMode,
};
use botloft_store::{BotRecord, Store};
use tracing::info;

use super::{ApiError, ApiResult, assistants, bots, crews, lead, maker, pick_slug};
use crate::paths::SHARED_DIR;
use crate::seat::Seat;
use crate::state::{Daemon, Event};

/// How long the agent's processes have to stop, and its folder to be let go.
const SETTLE: Duration = Duration::from_secs(10);
const STEP: Duration = Duration::from_millis(100);

pub fn move_bot(daemon: &Daemon, params: BotsMoveParams) -> ApiResult<Bot> {
    {
        let store = daemon.store();
        let (from, record) = bots::active(&store, &params.bot_id)?;
        target(&store, &from, &record, params.crew_id.as_ref())?;
    }
    // Stopping it now would cut what it does.
    if daemon.supervisor.working(&params.bot_id) {
        return Err(ApiError::Conflict(
            "the agent is working: move it when it is done".to_owned(),
        ));
    }
    daemon.supervisor.hold(&params.bot_id);
    let moved = settle(daemon, &params.bot_id).and_then(|()| place(daemon, &params));
    daemon.supervisor.unhold(&params.bot_id, moved.is_ok());
    let bot = moved?;
    crate::chat::items::add_to(
        daemon,
        &Seat::main(&bot.id),
        ChatBody::Notice(NoticeItem {
            level: NoticeLevel::Info,
            code: Some(NoticeCode::FreshStart),
            text: "A new conversation started here: what came before is not remembered.".to_owned(),
        }),
    );
    info!(bot = %bot.id, crew = %bot.crew_id, "an agent moved");
    Ok(bot)
}

/// Where the agent goes: a crew of the owner's, or `None` for the
/// assistants, in a hidden crew of its own (spec 46.2).
fn target(
    store: &Store,
    from: &Crew,
    record: &BotRecord,
    to: Option<&CrewId>,
) -> ApiResult<Option<Crew>> {
    maker::refuse(from, "stays in its own crew")?;
    let Some(to) = to else {
        if from.is_solo() {
            return Err(ApiError::validation(format!(
                "{} is an assistant already",
                record.name
            )));
        }
        return Ok(None);
    };
    let crew = crews::active(store, to)?;
    maker::refuse(&crew, "works alone in its crew")?;
    assistants::refuse(&crew, "no other agent joins it")?;
    if crew.id == from.id {
        return Err(ApiError::validation(format!(
            "{} is in that crew already",
            record.name
        )));
    }
    bots::ensure_handle_free(store, &crew.id, &record.handle, None)?;
    Ok(Some(crew))
}

/// Waits for every process of the held agent to end.
pub(super) fn settle(daemon: &Daemon, bot: &BotId) -> ApiResult<()> {
    let started = Instant::now();
    while daemon.supervisor.runs(bot) {
        if started.elapsed() > SETTLE {
            return Err(ApiError::Conflict(
                "the agent did not stop in time; try again".to_owned(),
            ));
        }
        std::thread::sleep(STEP);
    }
    Ok(())
}

/// Moves the folder, then the agent, under the store: checked again, since
/// things may have changed while it stopped.
fn place(daemon: &Daemon, params: &BotsMoveParams) -> ApiResult<Bot> {
    let store = daemon.store();
    let (from, mut record) = bots::active(&store, &params.bot_id)?;
    let to = target(&store, &from, &record, params.crew_id.as_ref())?;
    let old = daemon.paths.bot_workspace(&from, &record.slug);
    let (crew, slug) = match to {
        Some(crew) => {
            let slug = pick_slug(&record.handle, |candidate| {
                Ok(candidate == SHARED_DIR
                    || store.bot_slug_exists(&crew.id, candidate)?
                    || daemon.paths.bot_workspace(&crew, candidate).exists())
            })?;
            (crew, slug)
        }
        None => {
            let slug = assistants::solo_slug(daemon, &store, &record.name)?;
            (
                assistants::solo_crew(&record.name, slug),
                record.slug.clone(),
            )
        }
    };
    move_folder(&old, &daemon.paths.bot_workspace(&crew, &slug))?;
    if crew.is_solo() {
        store.insert_crew(&crew)?;
    }
    let emptied = from.is_solo().then_some(&from.id);
    store.move_bot(&record.id, &crew.id, &slug, emptied)?;
    // A crew in automatic mode has every agent in it (spec 7.4).
    if crew.auto_mode && record.permission_mode != PermissionMode::Auto {
        record.permission_mode = PermissionMode::Auto;
        store.update_bot(&record)?;
    }
    // In a crew it is no longer an assistant, so not the main one (spec 49.1).
    if !crew.is_solo() {
        super::main_assistant::left(daemon, &store, &record.id);
    }
    // The chief it was leaves its crew without one (spec 10.2).
    lead::forget_archived(daemon, &store, &from, &record.id)?;
    for conversation in store.conversations(Some(&record.id))? {
        store.set_conversation_session(&record.id, &conversation.id, None)?;
    }
    let crew = if crew.is_solo() {
        crews::changed(daemon, crew)
    } else {
        crew
    };
    let record = bots::find(&store, &record.id)?;
    // The agent in its new place first, then the hidden crew it left: an
    // app that has it open follows it there.
    let bot = bots::changed(daemon, &store, &crew, record);
    if from.is_solo() {
        daemon.emit(Event::CrewDeleted(CrewDeleted {
            crew_id: from.id.clone(),
        }));
    }
    Ok(bot)
}

/// Renames the agent's folder into its new place, trying again while the
/// processes that just ended still hold files in it.
fn move_folder(old: &Path, new: &Path) -> ApiResult<()> {
    if new.exists() {
        return Err(ApiError::Conflict(format!(
            "{} is already there; move or rename it first",
            new.display()
        )));
    }
    if let Some(parent) = new.parent() {
        std::fs::create_dir_all(parent).map_err(ApiError::Workspace)?;
    }
    // A folder the owner removed: the new one is made at its first start.
    if !old.exists() {
        return std::fs::create_dir_all(new).map_err(ApiError::Workspace);
    }
    let started = Instant::now();
    loop {
        match std::fs::rename(old, new) {
            Ok(()) => return Ok(()),
            Err(_) if started.elapsed() < SETTLE => std::thread::sleep(STEP),
            Err(err) => return Err(ApiError::Workspace(err)),
        }
    }
}
