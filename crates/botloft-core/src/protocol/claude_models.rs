//! The Claude models a bot can run on (spec 7.4, 53): what the owner picks,
//! and what Claude Code says the account has today.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Deserializer, Serialize, Serializer};

use super::{AgentKind, AgentModel, UnknownVariant};
use crate::ids::BotId;

/// The longest model name taken; the longest seen, an inference profile of
/// a cloud provider, has about 150.
const NAME_MAX: usize = 200;

/// Which Claude model a bot runs on (spec 7.4): the account's default, one
/// of Claude Code's `--model` aliases, or any other name Claude Code lists,
/// such as the id of one version (`claude-opus-5-5`).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
#[cfg_attr(test, derive(ts_rs::TS), ts(type = "string"))]
pub enum BotModel {
    /// The default of the owner's Claude plan.
    Default,
    Fable,
    Opus,
    Sonnet,
    Haiku,
    /// A name this build does not know by heart: a version's id, or a
    /// family newer than the build.
    Named(ModelName),
}

/// A model's name, safe to put in Claude Code's command line: letters,
/// digits and a few marks, never starting like a flag.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ModelName(String);

impl BotModel {
    pub fn as_str(&self) -> &str {
        match self {
            Self::Default => "default",
            Self::Fable => "fable",
            Self::Opus => "opus",
            Self::Sonnet => "sonnet",
            Self::Haiku => "haiku",
            Self::Named(name) => &name.0,
        }
    }

    /// The value of Claude Code's `--model`; `None` leaves the flag out.
    pub fn cli_value(&self) -> Option<&str> {
        (*self != Self::Default).then(|| self.as_str())
    }
}

impl FromStr for BotModel {
    type Err = UnknownVariant;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        Ok(match text {
            "default" => Self::Default,
            "fable" => Self::Fable,
            "opus" => Self::Opus,
            "sonnet" => Self::Sonnet,
            "haiku" => Self::Haiku,
            name if well_formed(name) => Self::Named(ModelName(name.to_owned())),
            _ => {
                return Err(UnknownVariant {
                    kind: "model",
                    value: text.to_owned(),
                });
            }
        })
    }
}

fn well_formed(name: &str) -> bool {
    name.len() <= NAME_MAX
        && name.starts_with(|c: char| c.is_ascii_alphanumeric())
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._:/@-[]".contains(c))
}

impl fmt::Display for BotModel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl Serialize for BotModel {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for BotModel {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        String::deserialize(deserializer)?
            .parse()
            .map_err(serde::de::Error::custom)
    }
}

/// The family and version in a Claude model's id: `claude-opus-5-5` is
/// `("opus", 5, 5)`. Reads any family, a dated id and a provider's form
/// (`us.anthropic.claude-…`); `None` for what is not one.
pub fn family_version(id: &str) -> Option<(&str, u32, u32)> {
    let (_, name) = id.rsplit_once("claude-").filter(|(before, _)| {
        // Part of a longer word is not Claude's name.
        !before.ends_with(|c: char| c.is_ascii_alphanumeric())
    })?;
    let mut parts = name.split(['-', '@', '[', ':']);
    let family = parts
        .next()
        .filter(|family| !family.is_empty() && family.chars().all(|c| c.is_ascii_lowercase()))?;
    let number = |part: &str| {
        (part.len() <= 2)
            .then(|| part.parse::<u32>().ok())
            .flatten()
    };
    let major = number(parts.next()?)?;
    // What follows may be the date of a version with no minor number.
    let minor = parts.next().and_then(number).unwrap_or(0);
    Some((family, major, minor))
}

/// One model Claude Code offers on the owner's account (spec 53.2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ClaudeModel {
    /// What a bot's `model` takes to run on it.
    pub value: BotModel,
    /// The version `value` runs on today, as Claude Code names it
    /// (`claude-opus-5-6`); the same as `value` for a version's own id.
    /// `null` when Claude Code does not say.
    pub id: Option<String>,
    /// The name Claude Code shows ("Opus 5.6").
    pub name: String,
    /// One of the versions Claude Code keeps at the end of its own list.
    pub older: bool,
}

/// What `models.list` returns and `models.changed` tells (spec 53).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ClaudeModels {
    /// In Claude Code's order; empty before the first reading.
    pub models: Vec<ClaudeModel>,
    /// When the list was last read, in Unix milliseconds.
    pub checked_at: Option<i64>,
    /// The new versions some bots could move to and the owner has not
    /// answered about (spec 53.5).
    pub news: Vec<ModelNews>,
    /// Why Claude Code could not be updated the last time Botloft tried, as
    /// it said it (spec 53.6); `null` when that worked.
    pub update_error: Option<String>,
    /// The same for Codex (spec 53.8).
    pub codex_update_error: Option<String>,
    /// What the other engines listed the last time each was read; one never
    /// read is not here (spec 53.8).
    #[serde(default)]
    pub engines: Vec<EngineModels>,
}

/// The models of Codex or of Antigravity, in that engine's order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct EngineModels {
    pub agent: AgentKind,
    pub models: Vec<AgentModel>,
}

/// A version that is not the one some bots run on, though it is what their
/// choice ("opus") stands for now. For Codex and Antigravity, whose models
/// go by exact ids, a later version of the family they are on (spec 53.8).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ModelNews {
    /// The engine whose model it is, which all of those bots run on.
    pub agent: AgentKind,
    pub id: String,
    /// How the engine names it for people; `null` for Claude, whose names
    /// come from the id.
    pub name: Option<String>,
    /// Whether it is a later version of the family those bots are on;
    /// otherwise the plan's default became another family.
    pub newer: bool,
    pub bots: Vec<ModelNewsBot>,
}

/// A bot that stays where it is until the owner says so.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ModelNewsBot {
    pub bot_id: BotId,
    /// The version it is on.
    pub from: String,
    /// How the engine names that one, as in [`ModelNews`].
    pub from_name: Option<String>,
}

fn claude() -> AgentKind {
    AgentKind::Claude
}

/// Params of `models.answer`: the owner's answer about a new version.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct ModelsAnswerParams {
    /// The `agent` and the `id` of the [`ModelNews`]; an app from before
    /// the other engines had news asks about Claude's.
    #[serde(default = "claude")]
    pub agent: AgentKind,
    pub id: String,
    /// The bots that move to it; the others of the news stay, and it is not
    /// told again.
    pub bot_ids: Vec<BotId>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_model_is_an_alias_or_any_safe_name() {
        for alias in ["default", "fable", "opus", "sonnet", "haiku"] {
            let model: BotModel = alias.parse().expect("alias");
            assert!(!matches!(model, BotModel::Named(_)));
            assert_eq!(model.as_str(), alias);
        }
        assert_eq!(BotModel::Default.cli_value(), None);
        assert_eq!(BotModel::Opus.cli_value(), Some("opus"));
        for name in [
            "claude-opus-5-6",
            "claude-opus-4-6[1m]",
            "us.anthropic.claude-sonnet-4-5-20250929-v1:0",
            "claude-sonnet-4-5@20250929",
            "saga",
        ] {
            let model: BotModel = name.parse().expect("name");
            assert_eq!(model.cli_value(), Some(name));
            let json = serde_json::to_string(&model).expect("json");
            assert_eq!(json, format!("\"{name}\""));
            assert_eq!(
                serde_json::from_str::<BotModel>(&json).expect("back"),
                model
            );
        }
        let long = "a".repeat(NAME_MAX + 1);
        for bad in ["", "-p", "--model", "opus 5", "a\nb", "\"x\"", &long] {
            assert!(bad.parse::<BotModel>().is_err(), "{bad:?}");
        }
    }

    #[test]
    fn the_family_and_version_come_from_the_id() {
        for (id, read) in [
            ("claude-opus-5-6", Some(("opus", 5, 6))),
            ("claude-sonnet-5", Some(("sonnet", 5, 0))),
            ("claude-haiku-4-5-20251001", Some(("haiku", 4, 5))),
            ("claude-opus-4-20250514", Some(("opus", 4, 0))),
            ("claude-opus-4-6[1m]", Some(("opus", 4, 6))),
            (
                "us.anthropic.claude-sonnet-4-5-20250929-v1:0",
                Some(("sonnet", 4, 5)),
            ),
            ("claude-sonnet-4-5@20250929", Some(("sonnet", 4, 5))),
            ("claude-saga-6-1", Some(("saga", 6, 1))),
            ("claude-3-5-haiku-20241022", None),
            ("notclaude-opus-5-5", None),
            ("opus", None),
            ("", None),
        ] {
            assert_eq!(family_version(id), read, "{id}");
        }
    }
}
