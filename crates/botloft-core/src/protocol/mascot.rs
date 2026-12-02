//! An agent's mascot (spec 44): the shape its toy has and what it wears,
//! and the requests that change them.

use serde::{Deserialize, Serialize};

use crate::ids::{BotId, CrewId};

text_enum! {
    /// The shape of an agent's toy (spec 44.2): the kind of work it does, the
    /// star for a crew's chief and the flame for any other. `flame` is
    /// Botloft's own; the rest come from the `bot-avatars` package the app
    /// draws with.
    BotShape, "bot shape" {
        Flame => "flame",
        Circle => "circle",
        Clover => "clover",
        Flower => "flower",
        Star => "star",
        Ghost => "ghost",
        Square => "square",
        Drop => "drop",
        Cloud => "cloud",
        Pill => "pill",
        Hexagon => "hexagon",
        Triangle => "triangle",
        Blob => "blob",
        Cat => "cat",
        Pebble => "pebble",
        Puddle => "puddle",
    }
}

impl BotShape {
    /// Every shape, in the order the app offers them.
    pub const ALL: [Self; 16] = [
        Self::Flame,
        Self::Circle,
        Self::Clover,
        Self::Flower,
        Self::Star,
        Self::Ghost,
        Self::Square,
        Self::Drop,
        Self::Cloud,
        Self::Pill,
        Self::Hexagon,
        Self::Triangle,
        Self::Blob,
        Self::Cat,
        Self::Pebble,
        Self::Puddle,
    ];
}

text_enum! {
    /// A hat on the toy (spec 44.3).
    #[derive(Default)]
    Hat, "hat" {
        /// No hat.
        #[default]
        None => "none",
        Beret => "beret",
        Beanie => "beanie",
        Party => "party",
        Crown => "crown",
    }
}

text_enum! {
    /// Glasses on the toy (spec 44.3).
    #[derive(Default)]
    Glasses, "glasses" {
        /// No glasses.
        #[default]
        None => "none",
        Round => "round",
        Square => "square",
        Shades => "shades",
    }
}

/// What a toy wears (spec 44.3). A crew's is what each of its agents
/// wears, unless the agent has its own.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Wear {
    #[serde(default)]
    pub hat: Hat,
    #[serde(default)]
    pub glasses: Glasses,
    #[serde(default)]
    pub headphones: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BotsSetMascotParams {
    pub bot_id: BotId,
    pub shape: BotShape,
    /// The agent's own wear; `null` wears the crew's.
    pub wear: Option<Wear>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetWearParams {
    pub crew_id: CrewId,
    pub wear: Wear,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_shape_reads_back_from_its_name() {
        for shape in BotShape::ALL {
            assert_eq!(shape.as_str().parse::<BotShape>(), Ok(shape));
        }
    }

    #[test]
    fn wear_without_fields_wears_nothing() {
        let wear: Wear = serde_json::from_str("{}").expect("wear");
        assert_eq!(wear, Wear::default());
        assert_eq!(wear.hat.as_str(), "none");
        let json = serde_json::to_string(&Wear {
            hat: Hat::Beret,
            glasses: Glasses::None,
            headphones: true,
        })
        .expect("json");
        assert_eq!(
            json,
            r#"{"hat":"beret","glasses":"none","headphones":true}"#
        );
    }
}
