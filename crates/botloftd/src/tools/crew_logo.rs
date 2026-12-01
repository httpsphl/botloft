//! `set_crew_logo` (spec 43.4): the crew's chief gives the crew a logo from a
//! picture in its reach, as the owner does in the crew's dialog, or takes it
//! away. The same normalizer keeps it.

use botloft_core::ids::BotId;
use serde::Deserialize;
use serde_json::{Value, json};

use super::calls::explain;
use crate::logo::{self, LogoError};
use crate::service::{bots, crew_logo, files, lead};
use crate::state::Daemon;

pub const SET_CREW_LOGO: &str = "set_crew_logo";

pub(super) fn tool() -> Value {
    json!({
        "name": SET_CREW_LOGO,
        "title": "Set the crew's logo",
        "description": "Only for the crew's chief. Gives the crew a logo, shown before its name \
            in the owner's app and phone, from a picture file in the crew's work folder or your \
            own folder: PNG, JPEG, WebP, GIF, BMP or ICO, up to 5 MB. Botloft keeps a copy at \
            256 px and picks the background it shows on. SVG is not taken: save the logo as a \
            PNG first. Use it when the owner asks for a logo or agrees to one. `remove: true` \
            takes the logo away.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {
                    "type": "string",
                    "description": "The picture: absolute, or relative to your own folder. \
                        Write it with forward slashes (C:/folder/logo.png).",
                },
                "remove": {
                    "type": "boolean",
                    "description": "Takes the crew's logo away instead.",
                },
            },
            "additionalProperties": false,
        },
    })
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Args {
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    remove: bool,
}

pub(super) fn call(daemon: &Daemon, bot: &BotId, args: Args) -> Result<Value, String> {
    let (crew, me) = bots::active(&daemon.store(), bot).map_err(explain)?;
    if !lead::is_lead(&crew, &me.id) {
        return Err(
            "only the crew's chief can change the crew's logo; ask the chief with send_message"
                .to_owned(),
        );
    }
    let pictures = match (args.remove, args.path) {
        (true, None) => None,
        (true, Some(_)) => return Err("give either path or remove: true, not both".to_owned()),
        (false, None) => return Err("give the picture's path, or remove: true".to_owned()),
        (false, Some(path)) => {
            let file = files::shared(daemon, bot, &path).map_err(explain)?;
            if file.size > logo::INPUT_MAX_BYTES as u64 {
                return Err(LogoError::TooBig.to_string());
            }
            let bytes = std::fs::read(&file.path)
                .map_err(|err| format!("could not read {}: {err}", file.path))?;
            Some(logo::normalize(&bytes).map_err(|err| err.to_string())?)
        }
    };
    let removed = pictures.is_none();
    crew_logo::set(daemon, &crew.id, pictures.as_ref()).map_err(explain)?;
    Ok(json!({
        "done": true,
        "note": if removed {
            "The crew has no logo now: the app shows its initial."
        } else {
            "The owner sees the new logo beside the crew's name. They can change it or its \
             background in the crew's dialog."
        },
    }))
}
