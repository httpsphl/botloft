//! `bots.setMascot` and `crews.setWear`: an agent's toy (spec 44). The
//! owner picks a bot's shape and what it wears, or what every agent of a
//! crew wears. The crown is the chief's alone, and the chief wears it by
//! itself, so nobody else is given one.

use botloft_core::protocol::{Bot, BotsSetMascotParams, Crew, CrewsSetWearParams, Wear};

use super::{ApiError, ApiResult, bots, crews};
use crate::state::Daemon;

fn refuse_crown(wear: &Wear) -> ApiResult<()> {
    if crate::mascot::crown_free(wear) {
        Ok(())
    } else {
        Err(ApiError::validation(
            "the crown is the chief's, who wears it by itself",
        ))
    }
}

/// Gives the bot's toy a shape and its own wear, or the crew's.
pub fn set_bot(daemon: &Daemon, params: BotsSetMascotParams) -> ApiResult<Bot> {
    if let Some(wear) = &params.wear {
        refuse_crown(wear)?;
    }
    let store = daemon.store();
    let (crew, mut record) = bots::active(&store, &params.bot_id)?;
    super::maker::refuse(&crew, "stays the white flame")?;
    record.shape = Some(params.shape);
    record.wear = params.wear;
    store.update_bot(&record)?;
    Ok(bots::changed(daemon, &store, &crew, record))
}

/// Dresses every agent of the crew that has no wear of its own.
pub fn set_crew(daemon: &Daemon, params: CrewsSetWearParams) -> ApiResult<Crew> {
    refuse_crown(&params.wear)?;
    let store = daemon.store();
    let mut crew = crews::active(&store, &params.crew_id)?;
    super::maker::refuse(&crew, "stays the white flame")?;
    crew.wear = params.wear;
    store.update_crew(&crew)?;
    drop(store);
    Ok(crews::changed(daemon, crew))
}
