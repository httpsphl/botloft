//! Assistants (spec 46): agents in none of the owner's crews. Each lives
//! alone in a crew Botloft keeps for it (`Crew::system` is `solo`), which the
//! app does not list with the owner's crews. That crew's folder is the
//! assistant's own and it has no chief, so everything that keeps crews apart
//! (the fences, the roster, signals) keeps the assistant apart too.

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{Bot, Crew, SOLO_CREW, Wear};
use botloft_core::{avatar, now_ms, slug};
use botloft_store::{BotRecord, Store};
use tracing::{info, warn};

use super::bots::{self, NewBot};
use super::{ApiError, ApiResult, crews, pick_slug};
use crate::state::Daemon;
use crate::workspace;

/// Creates an assistant: its hidden crew and the agent in it, announced in
/// that order so the app knows the crew before the agent, and woken.
pub(crate) fn create(daemon: &Daemon, new: NewBot) -> ApiResult<Bot> {
    let store = daemon.store();
    let (crew, record) = insert(daemon, &store, new)?;
    let crew = crews::changed(daemon, crew);
    let bot = bots::changed(daemon, &store, &crew, record);
    drop(store);
    daemon.supervisor.wake();
    info!(crew = %crew.id, bot = %bot.id, "an assistant was created");
    Ok(bot)
}

/// Saves an assistant's hidden crew and the agent in it, under the caller's
/// lock on the store; the caller announces them. The crew is named after the
/// agent and its folder is the agent's own. A crew whose agent could not be
/// saved is taken out again.
pub(crate) fn insert(
    daemon: &Daemon,
    store: &Store,
    mut new: NewBot,
) -> ApiResult<(Crew, BotRecord)> {
    let slug = solo_slug(daemon, store, &new.name)?;
    if new.color.is_none() {
        // Alone in its crew, each one would get the crew's first color.
        let assistants = store.crews(true)?.iter().filter(|c| c.is_solo()).count();
        new.color = Some(avatar::palette_color(assistants).to_owned());
    }
    let crew = solo_crew(&new.name, slug);
    workspace::prepare_crew(&daemon.paths, &crew).map_err(ApiError::Workspace)?;
    store.insert_crew(&crew)?;
    match bots::insert(daemon, store, &crew, BotId::generate(), new) {
        Ok(record) => Ok((crew, record)),
        Err(err) => {
            if let Err(left) = store.delete_crew(&crew.id) {
                warn!(crew = %crew.id, "could not take back an assistant's crew: {left}");
            }
            Err(err)
        }
    }
}

/// A new hidden crew for the assistant `name`, whose folder is `slug`.
pub(crate) fn solo_crew(name: &str, slug: String) -> Crew {
    Crew {
        id: CrewId::generate(),
        name: name.to_owned(),
        slug,
        work_folder: String::new(),
        work_folder_chosen: false,
        lead_bot_id: None,
        paused: false,
        auto_mode: false,
        color: None,
        logo: None,
        logo_background: None,
        icon: None,
        wear: Wear::default(),
        system: Some(SOLO_CREW.to_owned()),
        created_at: now_ms(),
        archived_at: None,
    }
}

/// A folder name for a new hidden crew called `name`: never one a crew
/// uses, nor a folder left on disk by something else.
pub(crate) fn solo_slug(daemon: &Daemon, store: &Store, name: &str) -> ApiResult<String> {
    pick_slug(&slug::slugify(name, "bot"), |candidate| {
        Ok(store.crew_slug_exists(candidate)? || daemon.paths.crew_dir(candidate).exists())
    })
}

/// What the owner may not do with an assistant's crew: it holds one agent
/// and no chief (spec 46.2).
pub(crate) fn refuse(crew: &Crew, why: &str) -> ApiResult<()> {
    if crew.is_solo() {
        return Err(ApiError::validation(format!(
            "{} is an assistant, alone in its crew: {why}",
            crew.name
        )));
    }
    Ok(())
}

/// An assistant's crew carries its name, which crews reach it by (spec
/// 46.4). Returns the crew as it is now.
pub(crate) fn follow_name(
    daemon: &Daemon,
    store: &Store,
    mut crew: Crew,
    name: &str,
) -> ApiResult<Crew> {
    if !crew.is_solo() || crew.name == name {
        return Ok(crew);
    }
    crew.name = name.to_owned();
    store.update_crew(&crew)?;
    Ok(crews::changed(daemon, crew))
}

/// Whether `bot` is an assistant (spec 46).
pub(crate) fn is_assistant(store: &Store, bot: &BotId) -> ApiResult<bool> {
    let record = bots::find(store, bot)?;
    Ok(crews::find(store, &record.crew_id)?.is_solo())
}
