//! A crew's icon (spec 43.8): one of the app's line icons in place of the
//! initial, drawn on the crew's color. The daemon keeps only which one; the
//! app and the phone draw it.

use serde::{Deserialize, Serialize};

use crate::ids::CrewId;

text_enum! {
    /// The icons a crew's mark can show in place of its initial (spec 43.8),
    /// in the order the app offers them: work, technology, content, sales,
    /// people and life.
    CrewIcon, "crew icon" {
        Briefcase => "briefcase",
        Building => "building",
        Chart => "chart",
        Calendar => "calendar",
        Clipboard => "clipboard",
        Target => "target",
        Rocket => "rocket",
        Lightbulb => "lightbulb",
        Code => "code",
        Bot => "bot",
        Sparkles => "sparkles",
        Database => "database",
        Globe => "globe",
        Smartphone => "smartphone",
        Shield => "shield",
        Search => "search",
        Flask => "flask",
        Video => "video",
        Clapperboard => "clapperboard",
        Mic => "mic",
        Camera => "camera",
        Music => "music",
        Pen => "pen",
        Palette => "palette",
        Megaphone => "megaphone",
        Book => "book",
        Cart => "cart",
        Store => "store",
        Wallet => "wallet",
        Coins => "coins",
        Package => "package",
        Truck => "truck",
        Message => "message",
        Mail => "mail",
        Users => "users",
        Headphones => "headphones",
        Handshake => "handshake",
        Heart => "heart",
        Stethoscope => "stethoscope",
        Dumbbell => "dumbbell",
        House => "house",
        Utensils => "utensils",
        Plane => "plane",
        Graduation => "graduation",
        Leaf => "leaf",
        Paw => "paw",
        Gamepad => "gamepad",
        Scale => "scale",
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetIconParams {
    pub crew_id: CrewId,
    /// `null` goes back to the initial. An icon takes the logo's place: a
    /// crew shows one or the other.
    pub icon: Option<CrewIcon>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_icon_travels_as_its_name() {
        let icon: CrewIcon = serde_json::from_str("\"clapperboard\"").unwrap();
        assert_eq!(icon, CrewIcon::Clapperboard);
        assert_eq!(serde_json::to_string(&icon).unwrap(), "\"clapperboard\"");
        assert_eq!("paw".parse::<CrewIcon>().unwrap(), CrewIcon::Paw);
        assert!("unicorn".parse::<CrewIcon>().is_err());
    }
}
