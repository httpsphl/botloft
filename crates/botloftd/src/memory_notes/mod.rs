//! `memory.*` (spec 8.14): the notes of a bot's memory one by one, where
//! each came in, and forgetting one. The bot writes its memory; the daemon
//! only reads the notes in the format of 8.12, and takes out the one the
//! owner asked it to, telling the bot with its next message.

mod came;
mod forget;
pub(crate) mod parse;

use std::fs;

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotIdParams, MemoryForgetParams, MemoryNote, MemoryNotes};
use tracing::debug;

use crate::service::{ApiError, ApiResult, bots};
use crate::state::Daemon;
use crate::versions;

pub fn notes(daemon: &Daemon, params: BotIdParams) -> ApiResult<MemoryNotes> {
    let path = memory(daemon, &params.bot_id)?;
    // The newest version of the history is the memory as it is now.
    versions::look_between_turns(daemon, &params.bot_id);
    let Ok(text) = forget::read(&path) else {
        return Ok(MemoryNotes::default());
    };
    let (notes, other_lines) = parse::notes(text.as_deref().unwrap_or_default());
    let store = daemon.store();
    let lines: Vec<&str> = notes.iter().map(|note| note.line.as_str()).collect();
    let came = came::came(&store, &params.bot_id, &lines);
    let notes = notes
        .into_iter()
        .zip(came)
        .map(|(note, came)| MemoryNote {
            line: note.line,
            day: note.day,
            until: note.until,
            from: note.from,
            handle: note.handle,
            text: note.text,
            came,
        })
        .collect();
    Ok(MemoryNotes {
        notes,
        other_lines,
        readable: true,
    })
}

pub fn forget(daemon: &Daemon, params: MemoryForgetParams) -> ApiResult<MemoryNotes> {
    let bot = params.bot_id;
    let note = parse::note(&params.line)
        .ok_or_else(|| ApiError::validation("line is not a note of the memory"))?;
    let path = memory(daemon, &bot)?;
    // What is there now is kept first, so the history can bring it back.
    versions::before_the_owner(daemon, &bot);
    let text = forget::read(&path).map_err(ApiError::Workspace)?;
    let kept = text
        .as_deref()
        .and_then(|text| forget::without(text, &note.line))
        .ok_or_else(|| ApiError::NotFound("the note is no longer in the memory".into()))?;
    fs::write(&path, kept).map_err(ApiError::Workspace)?;
    versions::the_owner_wrote(daemon, &bot);
    daemon
        .store()
        .insert_memory_forget(&bot, &note.line, &note.text, daemon.clock.now_ms())?;
    debug!(bot = %bot, "the owner took a note out of a bot's memory");
    notes(daemon, BotIdParams { bot_id: bot })
}

/// The owner put back a memory with `text` (spec 8.10): what it has again
/// no longer needs to be forgotten.
pub(crate) fn put_back(daemon: &Daemon, bot: &BotId, text: &str) {
    let store = daemon.store();
    let Ok(waiting) = store.waiting_memory_forgets(bot) else {
        return;
    };
    for forget in waiting {
        if text.lines().any(|line| line == forget.line) {
            let _ = store.drop_memory_forget(forget.id);
        }
    }
}

fn memory(daemon: &Daemon, bot: &BotId) -> ApiResult<std::path::PathBuf> {
    bots::active(&daemon.store(), bot)?;
    versions::memory_path(daemon, bot)
        .ok_or_else(|| ApiError::NotFound(format!("bot {bot} not found")))
}
