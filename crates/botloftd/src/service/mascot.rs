//! `bots.setMascot`, `crews.setWear` and `crews.paintAgents`: an agent's
//! toy (spec 44). The owner picks a bot's shape and what it wears, or what
//! every agent of a crew wears, and can paint a crew's agents with its
//! logo's colors or varied ones. The crown is the chief's alone, and the
//! chief wears it by itself, so nobody else is given one.

use botloft_core::protocol::{
    AgentColors, Bot, BotsSetMascotParams, Crew, CrewsPaintAgentsParams, CrewsSetWearParams, Wear,
};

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

/// Paints the crew's agents with its logo's colors or the default
/// palette's (spec 44.5), oldest first, so that two agents of the same
/// shape never share a color; returns the agents whose color changed.
pub fn paint_agents(daemon: &Daemon, params: CrewsPaintAgentsParams) -> ApiResult<Vec<Bot>> {
    let store = daemon.store();
    let crew = crews::active(&store, &params.crew_id)?;
    super::maker::refuse(&crew, "stays the white flame")?;
    let palette = match params.colors {
        AgentColors::Logo => crew
            .logo
            .as_ref()
            .map(|logo| logo.palette.clone())
            .unwrap_or_default(),
        AgentColors::Varied => crate::mascot::default_palette(),
    };
    if palette.is_empty() {
        return Err(ApiError::Rule {
            reason: "logo_no_colors",
            message: "the crew's logo has no colors to give: add a logo with colors".to_owned(),
        });
    }
    let mut records = store.bots(Some(&crew.id), false)?;
    records.sort_by_key(|record| record.created_at);
    let colors = crate::mascot::painted(&crew, &palette, &records);
    let mut changed = Vec::new();
    for (mut record, color) in records.into_iter().zip(colors) {
        if record.color == color {
            continue;
        }
        record.color = color;
        store.update_bot(&record)?;
        changed.push(bots::changed(daemon, &store, &crew, record));
    }
    Ok(changed)
}
