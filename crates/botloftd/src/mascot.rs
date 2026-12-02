//! The agents' toys (spec 44): which shape a bot gets when nobody chose
//! one. A crew's bots get shapes it uses least, so a crew looks varied; the
//! Maker keeps the Botloft flame. Bots from before spec 44 get theirs at
//! start, crew by crew, in the order they were made.

use std::collections::HashMap;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::protocol::{BotShape, Crew, Hat, MAKER_CREW, Wear};
use botloft_store::{Result, Store};

/// One of the shapes `taken` holds least, chosen by the bot's id: the same
/// bot in the same crew always gets the same one.
pub fn pick_shape(id: &BotId, taken: &[BotShape]) -> BotShape {
    let uses = |shape: BotShape| taken.iter().filter(|other| **other == shape).count();
    let least = BotShape::ALL.into_iter().map(uses).min().unwrap_or(0);
    let free: Vec<BotShape> = BotShape::ALL
        .into_iter()
        .filter(|shape| uses(*shape) == least)
        .collect();
    free.get(spread(id.as_str()) % free.len().max(1))
        .copied()
        .unwrap_or(BotShape::Flame)
}

/// FNV-1a: steady across builds, unlike the standard hasher.
fn spread(text: &str) -> usize {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    usize::try_from(hash % 1_000_003).unwrap_or(0)
}

fn is_maker(crew: &Crew) -> bool {
    crew.system.as_deref() == Some(MAKER_CREW)
}

/// The shape a new bot of `crew` gets when nobody chose one.
pub fn shape_for(store: &Store, crew: &Crew, id: &BotId) -> Result<BotShape> {
    if is_maker(crew) {
        return Ok(BotShape::Flame);
    }
    let taken: Vec<BotShape> = store
        .bots(Some(&crew.id), false)?
        .into_iter()
        .filter_map(|bot| bot.shape)
        .collect();
    Ok(pick_shape(id, &taken))
}

/// Gives every bot without a shape one, crew by crew in the order they were
/// made, archived ones included; returns how many it gave.
pub fn give_shapes(store: &Store) -> Result<usize> {
    let bots = store.bots(None, true)?;
    if bots.iter().all(|bot| bot.shape.is_some()) {
        return Ok(0);
    }
    let mut taken: HashMap<CrewId, Vec<BotShape>> = HashMap::new();
    for bot in &bots {
        if let Some(shape) = bot.shape {
            taken.entry(bot.crew_id.clone()).or_default().push(shape);
        }
    }
    let mut given = 0;
    for bot in bots.iter().filter(|bot| bot.shape.is_none()) {
        let maker = store
            .crew(&bot.crew_id)?
            .is_some_and(|crew| is_maker(&crew));
        let crew_taken = taken.entry(bot.crew_id.clone()).or_default();
        let shape = if maker {
            BotShape::Flame
        } else {
            pick_shape(&bot.id, crew_taken)
        };
        store.set_bot_shape(&bot.id, shape)?;
        crew_taken.push(shape);
        given += 1;
    }
    Ok(given)
}

/// Whether `wear` keeps to the rule that the crown is the chief's alone
/// (spec 44.3): the owner puts any other hat on anyone.
pub fn crown_free(wear: &Wear) -> bool {
    wear.hat != Hat::Crown
}

#[cfg(test)]
mod tests;
