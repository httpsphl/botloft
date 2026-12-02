//! The agents' mascots (spec 44): what a toy wears is kept as JSON in
//! `bots.wear` and `crews.wear`, and a bot's shape in `bots.shape`.

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotShape, Wear};
use rusqlite::params;

use crate::{Result, Store};

/// `wear` as its column holds it.
pub(crate) fn wear_json(wear: &Wear) -> String {
    serde_json::to_string(wear).unwrap_or_else(|_| "{}".to_owned())
}

/// The wear in a column; nothing when it is empty or unreadable, as from a
/// newer build that knows a hat this one does not.
pub(crate) fn wear_of(column: Option<String>) -> Option<Wear> {
    column.and_then(|text| serde_json::from_str(&text).ok())
}

/// The shape in a column; nothing when it is empty or one this build does
/// not know, so the daemon picks one again.
pub(crate) fn shape_of(column: Option<String>) -> Option<BotShape> {
    column.and_then(|text| text.parse().ok())
}

impl Store {
    /// Gives the bot its shape, leaving the rest of it alone.
    pub fn set_bot_shape(&self, id: &BotId, shape: BotShape) -> Result<()> {
        self.conn.execute(
            "UPDATE bots SET shape = ?2 WHERE id = ?1",
            params![id.as_str(), shape.as_str()],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::{Glasses, Hat};

    use super::*;
    use crate::tests::Fixture;

    const BERET: Wear = Wear {
        hat: Hat::Beret,
        glasses: Glasses::Round,
        headphones: false,
    };

    #[test]
    fn a_crew_wears_nothing_until_it_is_given_something() {
        let Fixture {
            store, mut crew, ..
        } = Fixture::new();
        assert_eq!(
            store.crew(&crew.id).expect("read").expect("crew").wear,
            Wear::default()
        );
        crew.wear = BERET;
        store.update_crew(&crew).expect("update");
        assert_eq!(
            store.crew(&crew.id).expect("read").expect("crew").wear,
            BERET
        );
    }

    #[test]
    fn a_bot_keeps_its_shape_and_its_own_wear() {
        let Fixture { store, bots, .. } = Fixture::new();
        let mut scout = bots[0].clone();
        assert_eq!(scout.shape, None);
        assert_eq!(scout.wear, None);
        store
            .set_bot_shape(&scout.id, BotShape::Cloud)
            .expect("shape");
        let read = store.bot(&scout.id).expect("read").expect("bot");
        assert_eq!(read.shape, Some(BotShape::Cloud));
        scout.shape = Some(BotShape::Star);
        scout.wear = Some(BERET);
        store.update_bot(&scout).expect("update");
        let read = store.bot(&scout.id).expect("read").expect("bot");
        assert_eq!((read.shape, read.wear), (Some(BotShape::Star), Some(BERET)));
        // Wearing the crew's again empties the column.
        scout.wear = None;
        store.update_bot(&scout).expect("update");
        assert_eq!(store.bot(&scout.id).expect("read").expect("bot").wear, None);
    }

    #[test]
    fn unreadable_columns_read_as_nothing() {
        assert_eq!(wear_of(Some("not json".to_owned())), None);
        assert_eq!(wear_of(None), None);
        assert_eq!(shape_of(Some("dragon".to_owned())), None);
        assert_eq!(shape_of(Some("cloud".to_owned())), Some(BotShape::Cloud));
    }
}
