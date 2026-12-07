//! The links between crews and agents (spec 10.4), as the Connections page
//! shows and changes them: `links.list` and `links.set`. A link from a crew
//! counts for every bot of it, those that join later too, and a link to one
//! bot follows it wherever it is. Also what a bot reaches, for its
//! `crew_roster`.

use botloft_core::ids::CrewId;
use botloft_core::protocol::{Crew, CrewLink, LinkEnd, LinksSetParams, MAKER_CREW};
use botloft_store::{AccessKinds, BotRecord, CrewAccessRecord, Store};
use serde_json::{Value, json};
use tracing::{info, warn};

use super::crew_access::{self, Need};
use super::{ApiError, ApiResult};
use crate::state::{Daemon, Event};

fn link(record: CrewAccessRecord) -> CrewLink {
    CrewLink {
        id: record.id,
        from: record.from,
        to: record.to,
        talk: record.kinds.talk,
        read: record.kinds.read || record.kinds.edit,
        edit: record.kinds.edit,
        created_at: record.created_at,
    }
}

/// `links.list`: every lasting link, oldest first, archived ends too: the
/// app shows what it has.
pub fn list(daemon: &Daemon) -> ApiResult<Vec<CrewLink>> {
    Ok(daemon.store().crew_links()?.into_iter().map(link).collect())
}

/// `links.set`: what `from` may do with `to` from now on, the same as the
/// owner's "always" in the chat; allowing nothing takes the link away.
/// Every link after it.
pub fn set(daemon: &Daemon, params: LinksSetParams) -> ApiResult<Vec<CrewLink>> {
    {
        let store = daemon.store();
        if crew_of(&store, &params.from)? == crew_of(&store, &params.to)? {
            return Err(ApiError::validation(
                "both ends are in the same crew, whose agents already talk",
            ));
        }
        let kinds = AccessKinds {
            talk: params.talk,
            read: params.read || params.edit,
            edit: params.edit,
        };
        let now = daemon.clock.now_ms();
        let (from, to) = (
            by_agent(&store, params.from.clone())?,
            by_agent(&store, params.to.clone())?,
        );
        // A link kept by the hidden crew before, as the page sends it back,
        // gives way to the assistant's: changing it or taking it away works.
        if (&from, &to) != (&params.from, &params.to) {
            store.set_crew_link(&params.from, &params.to, AccessKinds::default(), now)?;
        }
        store.set_crew_link(&from, &to, kinds, now)?;
    }
    info!("the owner changed a link between crews");
    let links = list(daemon)?;
    daemon.emit(Event::LinksChanged(links.clone()));
    Ok(links)
}

/// Tells the apps every link as it is now, after the chat changed one.
pub(crate) fn changed(daemon: &Daemon) {
    match list(daemon) {
        Ok(links) => daemon.emit(Event::LinksChanged(links)),
        Err(err) => warn!(error = %err, "the links could not be read"),
    }
}

/// The crew an end is in: itself, or the bot's. It must be there, not
/// archived, and not the Maker's, which is no one's to reach (spec 36.8).
fn crew_of(store: &Store, end: &LinkEnd) -> ApiResult<CrewId> {
    let crew_id = match end {
        LinkEnd::Crew { crew_id } => crew_id.clone(),
        LinkEnd::Bot { bot_id } => {
            let bot = store
                .bot(bot_id)?
                .ok_or_else(|| ApiError::NotFound(format!("bot {bot_id}")))?;
            if bot.archived_at.is_some() {
                return Err(ApiError::validation("that agent is archived"));
            }
            bot.crew_id
        }
    };
    let crew = store
        .crew(&crew_id)?
        .ok_or_else(|| ApiError::NotFound(format!("crew {crew_id}")))?;
    if crew.archived_at.is_some() {
        return Err(ApiError::validation("that crew is archived"));
    }
    if is_maker(&crew) {
        return Err(ApiError::validation("the Maker cannot be linked"));
    }
    Ok(crew_id)
}

fn is_maker(crew: &Crew) -> bool {
    crew.system.as_deref() == Some(MAKER_CREW)
}

/// An end as a link keeps it: an assistant's hidden crew (spec 46) is the
/// assistant itself, so the link follows it if it moves to a crew.
pub(crate) fn by_agent(store: &Store, end: LinkEnd) -> ApiResult<LinkEnd> {
    if let LinkEnd::Crew { crew_id } = &end
        && store.crew(crew_id)?.is_some_and(|crew| crew.is_solo())
        && let Some(assistant) = store.bots(Some(crew_id), false)?.into_iter().next()
    {
        return Ok(LinkEnd::Bot {
            bot_id: assistant.id,
        });
    }
    Ok(end)
}

/// The other crews `me` reaches, for its `crew_roster`: for each one, the
/// handles of the bots it may talk to, and those whose files it may read
/// and edit, for good or for this turn.
pub(crate) fn reached(daemon: &Daemon, store: &Store, me: &BotRecord) -> ApiResult<Vec<Value>> {
    let lasting = crew_access::lasting(store, &me.id)?;
    // The main assistant reaches them all (spec 49.8).
    let all = super::main_assistant::is_main(store, &me.id)?;
    let mut crews = Vec::new();
    for crew in store.crews(false)? {
        if crew.id == me.crew_id || is_maker(&crew) {
            continue;
        }
        let (mut talk, mut read, mut edit) = (Vec::new(), Vec::new(), Vec::new());
        for bot in store.bots(Some(&crew.id), false)? {
            let can = |need| {
                all || crew_access::covered(daemon, &lasting, &me.id, &crew.id, &bot.id, need)
            };
            for (need, list) in [
                (Need::Talk, &mut talk),
                (Need::Read, &mut read),
                (Need::Edit, &mut edit),
            ] {
                if can(need) {
                    list.push(bot.handle.clone());
                }
            }
        }
        if !talk.is_empty() || !read.is_empty() {
            crews.push(json!({ "crew": crew.name, "talk": talk, "read": read, "edit": edit }));
        }
    }
    Ok(crews)
}
