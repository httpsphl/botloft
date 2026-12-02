//! A crew's chief (spec 10.2): created with the crew, moved, removed or made
//! anew by the owner, and the only bot that may suggest new ones. A crew
//! can also work without one.

use std::sync::MutexGuard;

use botloft_core::ids::BotId;
use botloft_core::protocol::{Bot, Crew, CrewsSetLeadParams};
use botloft_store::{BotRecord, Store};
use tracing::{info, warn};

use super::bots::{self, NewBot};
use super::{ApiError, ApiResult, chief_summary, crews};
use crate::state::Daemon;

pub(crate) fn is_lead(crew: &Crew, bot: &BotId) -> bool {
    crew.lead_bot_id.as_ref() == Some(bot)
}

/// What a bot reads when it calls a tool that is the chief's alone: to ask
/// the chief or, in a crew without one, the owner. `deed` is what only the
/// chief can do, like "suggest new bots".
pub(crate) fn not_the_chief(crew: &Crew, deed: &str) -> String {
    if crew.is_solo() {
        format!(
            "only a crew's chief can {deed}, and you work alone as the owner's assistant, \
             with no crew; tell the owner what you need with tell_owner"
        )
    } else if crew.lead_bot_id.is_some() {
        format!("only the crew's chief can {deed}; ask the chief with send_message")
    } else {
        format!(
            "only a crew's chief can {deed}, and this crew has no chief; \
             tell the owner what you need with tell_owner"
        )
    }
}

/// Saves the chief of a crew being created, under the caller's lock, so its
/// first start already reads that it leads.
pub(crate) fn create_chief(
    daemon: &Daemon,
    store: &Store,
    crew: &mut Crew,
    lead: NewBot,
) -> ApiResult<BotRecord> {
    let id = BotId::generate();
    crew.lead_bot_id = Some(id.clone());
    let record = bots::insert(daemon, store, crew, id, lead)?;
    store.update_crew(crew)?;
    Ok(record)
}

/// A new bot made the chief of a crew that already exists (`bots.create`
/// with `lead`): saved as chief before it can start, so its first start
/// reads that it leads. The chief before it, if any, stops leading and
/// restarts once idle, and the daily summary comes to the new one.
pub(crate) fn create_new_chief(
    daemon: &Daemon,
    store: MutexGuard<'_, Store>,
    mut crew: Crew,
    new: NewBot,
) -> ApiResult<Bot> {
    let old = crew.lead_bot_id.clone();
    let record = create_chief(daemon, &store, &mut crew, new)?;
    refresh_rules(daemon, &store, &crew, old.as_slice());
    chief_summary::follow_chief(daemon, &store, &crew);
    let bot = bots::changed(daemon, &store, &crew, record);
    drop(store);
    if let Some(old) = &old {
        daemon.supervisor.launch_settings_changed(old);
    }
    daemon.supervisor.wake();
    info!(crew = %crew.id, bot = %bot.id, "a new chief was created");
    crews::changed(daemon, crew);
    Ok(bot)
}

/// Makes a bot of the crew its chief, or leaves the crew without one. The
/// old and the new chief restart to read their rules once idle, and the
/// daily summary follows the chief.
pub fn set_lead(daemon: &Daemon, params: CrewsSetLeadParams) -> ApiResult<Crew> {
    let store = daemon.store();
    let mut crew = crews::active(&store, &params.crew_id)?;
    super::maker::refuse(&crew, "has no chief: it works alone")?;
    super::assistants::refuse(&crew, "an assistant has no chief")?;
    if let Some(bot) = &params.bot_id {
        let (bot_crew, _) = bots::active(&store, bot)?;
        if bot_crew.id != crew.id {
            return Err(ApiError::validation(format!(
                "bot {bot} is not in crew {}",
                crew.id
            )));
        }
    }
    if crew.lead_bot_id == params.bot_id {
        return Ok(crews::present(daemon, crew));
    }
    let old = std::mem::replace(&mut crew.lead_bot_id, params.bot_id.clone());
    store.update_crew(&crew)?;

    let touched: Vec<BotId> = old.into_iter().chain(params.bot_id).collect();
    refresh_rules(daemon, &store, &crew, &touched);
    chief_summary::follow_chief(daemon, &store, &crew);
    drop(store);
    for id in &touched {
        daemon.supervisor.launch_settings_changed(id);
    }
    info!(crew = %crew.id, "chief changed");
    Ok(crews::changed(daemon, crew))
}

/// Rewrites the rules of the active bots among `ids`, so that a chief reads
/// that it leads and one that stopped no longer does.
fn refresh_rules(daemon: &Daemon, store: &Store, crew: &Crew, ids: &[BotId]) {
    for id in ids {
        match store.bot(id) {
            Ok(Some(record)) if record.archived_at.is_none() => {
                if let Err(err) = super::mcp::write_rules(daemon, store, crew, &record) {
                    warn!(bot = %id, "could not refresh the rules of a chief: {err}");
                }
            }
            Ok(_) => {}
            Err(err) => warn!(bot = %id, "could not read a chief: {err}"),
        }
    }
}

/// An archived chief leaves its crew without one, and its daily summary
/// turned off for the next chief.
pub(crate) fn forget_archived(
    daemon: &Daemon,
    store: &Store,
    crew: &Crew,
    bot: &BotId,
) -> ApiResult<()> {
    if !is_lead(crew, bot) {
        return Ok(());
    }
    let mut crew = crew.clone();
    crew.lead_bot_id = None;
    store.update_crew(&crew)?;
    chief_summary::follow_chief(daemon, store, &crew);
    crews::changed(daemon, crew);
    Ok(())
}

/// Whether the chief `lead` may add `new` to its crew now: it still leads,
/// the name is free and the crew has room. Checked before asking the owner
/// and again when creating.
pub(crate) fn check_suggestion(daemon: &Daemon, lead: &BotId, new: &NewBot) -> ApiResult<()> {
    let store = daemon.store();
    room_for(daemon, &store, lead, new).map(drop)
}

/// Creates a bot the chief suggested and the owner allowed (spec 10.2). An
/// assistant's suggestion is another assistant (spec 46.4).
pub(crate) fn create_suggested(daemon: &Daemon, lead: &BotId, new: NewBot) -> ApiResult<Bot> {
    let store = daemon.store();
    let crew = room_for(daemon, &store, lead, &new)?;
    if crew.is_solo() {
        drop(store);
        return super::assistants::create(daemon, new);
    }
    let record = bots::insert(daemon, &store, &crew, BotId::generate(), new)?;
    let bot = bots::changed(daemon, &store, &crew, record);
    drop(store);
    daemon.supervisor.wake();
    info!(crew = %crew.id, bot = %bot.id, "the chief's suggested bot was created");
    Ok(bot)
}

/// In a crew without a chief nobody suggests bots: the others tell the
/// owner what the crew needs (spec 10.2). An assistant suggests assistants,
/// each alone in a crew of its own, so no crew's size counts (spec 46.4).
fn room_for(daemon: &Daemon, store: &Store, lead: &BotId, new: &NewBot) -> ApiResult<Crew> {
    let (crew, _) = bots::active(store, lead)?;
    if crew.is_solo() {
        return Ok(crew);
    }
    if !is_lead(&crew, lead) {
        return Err(ApiError::Conflict(not_the_chief(&crew, "suggest new bots")));
    }
    let size = store.bots(Some(&crew.id), false)?.len();
    let max = daemon.bots.max_per_crew;
    if size >= max {
        return Err(ApiError::Conflict(format!(
            "the crew already has {size} bots, the most a chief can reach ({max}); \
             use the bots you have, or ask the owner to archive one"
        )));
    }
    bots::ensure_handle_free(
        store,
        &crew.id,
        &botloft_core::slug::slugify(&new.name, "bot"),
        None,
    )?;
    Ok(crew)
}
