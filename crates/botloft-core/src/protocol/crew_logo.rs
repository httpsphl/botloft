//! A crew's logo (spec 43): what the app sees on the crew and the requests
//! that set it and read it.

use serde::{Deserialize, Serialize};

use crate::ids::CrewId;

text_enum! {
    /// How a crew's logo sits on a background, measured when it is saved
    /// (spec 43.2).
    LogoTone, "logo tone" {
        /// The picture fills its square: it has a background of its own.
        Opaque => "opaque",
        /// Dark marks on a see-through background, shown on a light one.
        Dark => "dark",
        /// Light marks on a see-through background, shown on a dark one.
        Light => "light",
    }
}

text_enum! {
    /// Which colors `crews.paintAgents` gives a crew's agents (spec 44.5).
    AgentColors, "agent colors" {
        /// The crew's logo colors, with shades of them when it has few.
        Logo => "logo",
        /// The default palette, every agent of a shape in a color of its own.
        Varied => "varied",
    }
}

text_enum! {
    /// The background the owner chose for the crew's logo (spec 43.2).
    LogoBackground, "logo background" {
        Light => "light",
        Dark => "dark",
        /// The crew's color.
        Crew => "crew",
    }
}

/// That the crew has a logo. The picture itself comes from `crews.logo`, so
/// that the crew stays small in every `crew.changed`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewLogo {
    pub tone: LogoTone,
    /// Unix time in milliseconds of the picture's last change: a new value
    /// means a new picture.
    pub updated_at: i64,
    /// The logo's colors for the crew's agents, `#RRGGBB`, the largest area
    /// first, at most five, each set to a lightness the toys read at in both
    /// themes (spec 44.5). Empty for a logo of only white, black and gray.
    #[serde(default)]
    pub palette: Vec<String>,
}

/// A picture as bytes, both ways: what the owner sends and what
/// `crews.logo` returns.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LogoImage {
    pub media_type: String,
    /// The picture's bytes, base64.
    pub data: String,
}

impl std::fmt::Debug for LogoImage {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LogoImage")
            .field("media_type", &self.media_type)
            .field("data", &format_args!("<{} base64 chars>", self.data.len()))
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetLogoParams {
    pub crew_id: CrewId,
    /// PNG, JPEG, WebP, GIF, BMP or ICO, up to 5 MiB; `null` removes the
    /// logo. Botloft keeps it as a PNG at most 256 px on its longer side.
    pub image: Option<LogoImage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsSetLogoBackgroundParams {
    pub crew_id: CrewId,
    /// `null` picks the background from the logo's tone.
    pub background: Option<LogoBackground>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsPaintAgentsParams {
    pub crew_id: CrewId,
    pub colors: AgentColors,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CrewsFindLogoParams {
    /// The company's website, with or without `https://`.
    pub url: String,
}

/// A picture the website shows as its icon, as it came (spec 43.4).
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct LogoCandidate {
    pub media_type: String,
    /// The picture's bytes, base64.
    pub data: String,
    /// `0` for an SVG, which has no pixels.
    pub width: u32,
    pub height: u32,
}

impl std::fmt::Debug for LogoCandidate {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LogoCandidate")
            .field("media_type", &self.media_type)
            .field("data", &format_args!("<{} base64 chars>", self.data.len()))
            .field("width", &self.width)
            .field("height", &self.height)
            .finish()
    }
}

/// What `crews.findLogo` found, biggest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct FoundLogos {
    pub candidates: Vec<LogoCandidate>,
}
