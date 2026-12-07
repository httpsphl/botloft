//! `assistants.main` and `assistants.setMain` (spec 49.1): the one assistant
//! the app and the phone open on. Only an active assistant can be it, and it
//! stops being it when it is archived, deleted or moved into a crew.

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::MainAssistant;
use botloft_store::Store;
use tracing::info;

use super::{ApiError, ApiResult, bots, crews};
use crate::state::{Daemon, Event};

pub fn main(daemon: &Daemon) -> ApiResult<MainAssistant> {
    let store = daemon.store();
    Ok(MainAssistant {
        bot_id: current(&store)?,
    })
}

/// Makes `bot_id` the main assistant, or none with `null`, and tells every
/// app and phone.
pub fn set_main(daemon: &Daemon, params: MainAssistant) -> ApiResult<MainAssistant> {
    let store = daemon.store();
    if let Some(bot) = &params.bot_id {
        let (crew, record) = bots::active(&store, bot)?;
        if !crew.is_solo() {
            return Err(ApiError::validation(format!(
                "{} works in a crew: only an assistant can be the main one",
                record.name
            )));
        }
    }
    let before = current(&store)?;
    store.set_main_assistant(params.bot_id.as_ref())?;
    drop(store);
    info!(set = params.bot_id.is_some(), "the main assistant changed");
    daemon.emit(Event::MainAssistant(params.clone()));
    if let Some(bot) = &params.bot_id {
        // One that never talked opens with its welcome (spec 49.2).
        super::welcome::greet(daemon, bot);
    }
    // What only the main one may do is in its rules (spec 49.8).
    if before != params.bot_id {
        for bot in before.iter().chain(&params.bot_id) {
            super::main_rules::refresh(daemon, bot);
        }
        // Its news feed stops with it (spec 49.5); coming back does not
        // turn it on again.
        if let Some(before) = &before {
            super::posts::stop_feed(daemon, before);
        }
    }
    Ok(params)
}

/// `bot` was archived, deleted or moved into a crew: if it was the main
/// assistant, there is none now. Under the caller's lock on the store.
pub(crate) fn left(daemon: &Daemon, store: &Store, bot: &BotId) {
    match store.main_assistant() {
        Ok(Some(main)) if &main == bot => {}
        Ok(_) => return,
        Err(err) => {
            tracing::warn!("could not read the main assistant: {err}");
            return;
        }
    }
    if let Err(err) = store.set_main_assistant(None) {
        tracing::warn!("could not take the main assistant out: {err}");
        return;
    }
    // Its news feed stops with it (spec 49.5), as when another is chosen.
    super::posts::stop_feed_held(daemon, store, bot);
    daemon.emit(Event::MainAssistant(MainAssistant { bot_id: None }));
}

/// Who builds the owner's crews and gets their history (spec 49.9): the
/// main assistant when there is one, else the Maker.
pub(crate) fn builder(daemon: &Daemon) -> ApiResult<BotId> {
    let main = current(&daemon.store())?;
    match main {
        Some(main) => Ok(main),
        None => super::maker::ensure(daemon),
    }
}

/// Whether `bot` is the main assistant.
pub(crate) fn is_main(store: &Store, bot: &BotId) -> ApiResult<bool> {
    Ok(current(store)?.as_ref() == Some(bot))
}

/// Whether `bot` reaches `crew` with no link, to talk and for its files:
/// it is the main assistant (spec 49.8) and the crew is one of the
/// owner's or another assistant's. Never the Maker's.
pub(crate) fn reaches(store: &Store, bot: &BotId, crew: &CrewId) -> ApiResult<bool> {
    if !is_main(store, bot)? {
        return Ok(false);
    }
    let crew = crews::find(store, crew)?;
    Ok(crew.system.is_none() || crew.is_solo())
}

/// The main assistant, if the one chosen is still an active assistant.
pub(crate) fn current(store: &Store) -> ApiResult<Option<BotId>> {
    let Some(bot) = store.main_assistant()? else {
        return Ok(None);
    };
    let Some(record) = store.bot(&bot)? else {
        return Ok(None);
    };
    if record.archived_at.is_some() {
        return Ok(None);
    }
    Ok(crews::find(store, &record.crew_id)?
        .is_solo()
        .then_some(bot))
}
