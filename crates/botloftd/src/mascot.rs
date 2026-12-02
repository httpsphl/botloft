//! The agents' toys (spec 44): which shape a bot gets. The shape says what
//! the bot does (role.rs), the same in every crew, and is given once, when
//! the bot is made: editing its role later keeps it. The Maker keeps the
//! Botloft flame. Bots without a shape (from before spec 44, or reset by
//! migration 0056 when shapes came to follow the role) get theirs at start.

use botloft_core::protocol::{BotShape, Crew, Hat, MAKER_CREW, Wear};
use botloft_store::{Result, Store};

mod colors;
mod role;

pub use colors::{color_for, default_palette, painted, read_palettes, shown_shape};
pub use role::{category_of, shape_for_role, shape_of};

fn is_maker(crew: &Crew) -> bool {
    crew.system.as_deref() == Some(MAKER_CREW)
}

/// The shape a new bot named `name` doing `role` gets in `crew` when nobody
/// chose one.
pub fn shape_for(crew: &Crew, name: &str, role: &str) -> BotShape {
    if is_maker(crew) {
        BotShape::Flame
    } else {
        shape_for_role(name, role)
    }
}

/// Gives every bot without a shape the one its role says, archived ones
/// included; returns how many it gave.
pub fn give_shapes(store: &Store) -> Result<usize> {
    let mut given = 0;
    for bot in store
        .bots(None, true)?
        .into_iter()
        .filter(|bot| bot.shape.is_none())
    {
        let maker = store
            .crew(&bot.crew_id)?
            .is_some_and(|crew| is_maker(&crew));
        let shape = if maker {
            BotShape::Flame
        } else {
            shape_for_role(&bot.name, &bot.role)
        };
        store.set_bot_shape(&bot.id, shape)?;
        given += 1;
    }
    Ok(given)
}

/// What a bot's toy wears as it shows (spec 44.3): its own, else its
/// crew's, with the crown when it leads.
pub fn worn(own: Option<&Wear>, crew: &Crew, chief: bool) -> Wear {
    let mut wear = *own.unwrap_or(&crew.wear);
    if chief {
        wear.hat = Hat::Crown;
    }
    wear
}

/// Whether `wear` keeps to the rule that the crown is the chief's alone
/// (spec 44.3): the owner puts any other hat on anyone.
pub fn crown_free(wear: &Wear) -> bool {
    wear.hat != Hat::Crown
}

#[cfg(test)]
mod tests;
