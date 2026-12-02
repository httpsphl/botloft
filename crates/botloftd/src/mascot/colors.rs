//! The agents' colors from their crew's logo (spec 44.5). A new agent gets
//! a logo color no agent of its shape in the crew has, the least used one
//! first, so two agents of the same work never look alike; when every one
//! is taken by an agent of its shape, the default palette's next color.
//! The owner can paint the whole crew at once (`crews.paintAgents`), with
//! the logo's colors or the default palette's, by the same rule: an agent
//! whose shape has every logo color already gets one of the default
//! palette's instead of a twin's.

use botloft_core::avatar;
use botloft_core::ids::BotId;
use botloft_core::protocol::{BotShape, Crew};
use botloft_store::{BotRecord, Result, Store};

/// The shape an agent's toy shows: the chief is the star while it leads.
pub fn shown_shape(crew: &Crew, id: &BotId, shape: Option<BotShape>) -> BotShape {
    if crew.lead_bot_id.as_ref() == Some(id) {
        BotShape::Star
    } else {
        shape.unwrap_or(BotShape::Flame)
    }
}

/// The logo color for an agent of `shape` among `others` (shape and color
/// each), and how many agents of its shape already have it: the one the
/// fewest agents of its shape have, then the fewest of all, then the
/// palette's order.
fn pick<'a>(
    palette: &'a [String],
    shape: BotShape,
    others: &[(BotShape, &str)],
) -> Option<(&'a String, usize)> {
    palette
        .iter()
        .enumerate()
        .map(|(index, color)| {
            let same = |&&(other, have): &&(BotShape, &str)| {
                other == shape && have.eq_ignore_ascii_case(color)
            };
            let alike = others.iter().filter(same).count();
            let all = others
                .iter()
                .filter(|(_, have)| have.eq_ignore_ascii_case(color))
                .count();
            ((alike, all, index), color)
        })
        .min_by_key(|(rank, _)| *rank)
        .map(|((alike, _, _), color)| (color, alike))
}

/// The color a new agent of `shape` gets in `crew` when nobody chose one.
pub fn color_for(store: &Store, crew: &Crew, shape: BotShape) -> Result<String> {
    if let Some(logo) = &crew.logo {
        let bots = store.bots(Some(&crew.id), false)?;
        let others: Vec<(BotShape, &str)> = bots
            .iter()
            .map(|bot| (shown_shape(crew, &bot.id, bot.shape), bot.color.as_str()))
            .collect();
        if let Some((color, 0)) = pick(&logo.palette, shape, &others) {
            return Ok(color.clone());
        }
    }
    Ok(avatar::palette_color(store.count_bots(&crew.id)?).to_owned())
}

/// The default palette, as the colors a crew can be painted with.
pub fn default_palette() -> Vec<String> {
    avatar::PALETTE
        .iter()
        .map(|color| (*color).to_owned())
        .collect()
}

/// The color each of `bots` gets when the owner paints the crew with
/// `palette`, in the order given (oldest first), by the same rule as a new
/// agent's: from the default palette when `palette` has no color its shape
/// lacks.
pub fn painted(crew: &Crew, palette: &[String], bots: &[BotRecord]) -> Vec<String> {
    let general = default_palette();
    let mut given: Vec<(BotShape, String)> = Vec::with_capacity(bots.len());
    for bot in bots {
        let shape = shown_shape(crew, &bot.id, bot.shape);
        let others: Vec<(BotShape, &str)> = given
            .iter()
            .map(|(shape, color)| (*shape, color.as_str()))
            .collect();
        let color = match pick(palette, shape, &others) {
            Some((color, 0)) => color.clone(),
            twin => pick(&general, shape, &others)
                .filter(|(_, alike)| *alike == 0)
                .or(twin)
                .map_or_else(|| bot.color.clone(), |(color, _)| color.clone()),
        };
        given.push((shape, color));
    }
    given.into_iter().map(|(_, color)| color).collect()
}

/// Reads the colors of every logo saved before logos had them; returns how
/// many it read.
pub fn read_palettes(store: &Store) -> Result<usize> {
    let crews = store.crew_logos_without_palette()?;
    for crew in &crews {
        if let Some(png) = store.crew_logo_image(crew)? {
            let palette = crate::logo::palette::palette_of_png(&png);
            store.set_crew_logo_palette(crew, &palette)?;
        }
    }
    Ok(crews.len())
}
