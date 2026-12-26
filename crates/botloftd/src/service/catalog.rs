//! `catalog.*` operations (spec 26.4).

use botloft_core::protocol::{
    Bot, BotTemplate, BotTemplateFull, CatalogAddParams, CatalogGetParams, CatalogListParams,
};
use tracing::info;

use super::bots::{self, NewBot};
use super::{ApiError, ApiResult, crews};
use crate::catalog;
use crate::state::Daemon;

pub fn list(params: CatalogListParams) -> ApiResult<Vec<BotTemplate>> {
    Ok(catalog::list(params.category))
}

pub fn get(params: CatalogGetParams) -> ApiResult<BotTemplateFull> {
    find(&params.id)
}

/// Creates a bot in the crew from a role, or an assistant with none. It is a
/// plain bot: Manual mode, no connected tools, no reach into other crews. The name and role come in the
/// owner's language; the instructions, model and effort come from the sheet.
pub fn add(daemon: &Daemon, params: CatalogAddParams) -> ApiResult<Bot> {
    let template = find(&params.template_id)?;
    let mut new = NewBot::check(
        &params.name,
        &params.role,
        &template.instructions,
        None,
        Some(template.model.clone()),
        Some(bots::agent_for_new(daemon, params.agent)?),
    )?;
    new.effort = template.effort;
    // The sheet says its kind of work, whatever words the owner's language uses.
    new.shape = Some(crate::mascot::shape_of(template.category));
    let Some(crew_id) = params.crew_id else {
        // No crew: the role becomes an assistant (spec 46.3).
        let bot = super::assistants::create(daemon, new)?;
        info!(bot = %bot.id, template = %template.id, "an assistant was added from the catalog");
        return Ok(bot);
    };
    let store = daemon.store();
    let crew = crews::active(&store, &crew_id)?;
    super::maker::refuse(&crew, "works alone in its crew")?;
    super::assistants::refuse(&crew, "create another assistant instead")?;
    let record = bots::insert(
        daemon,
        &store,
        &crew,
        botloft_core::ids::BotId::generate(),
        new,
    )?;
    let bot = bots::changed(daemon, &store, &crew, record);
    drop(store);
    daemon.supervisor.wake();
    info!(crew = %crew.id, bot = %bot.id, template = %template.id, "a bot was added from the catalog");
    Ok(bot)
}

fn find(id: &str) -> ApiResult<BotTemplateFull> {
    catalog::get(id).ok_or_else(|| ApiError::NotFound(format!("no bot template named {id}")))
}
