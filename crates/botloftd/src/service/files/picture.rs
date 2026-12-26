//! The pictures an engine makes for the owner (spec 8.4). It leaves them in
//! a folder of its own that nobody looks into, so Botloft keeps a copy in the
//! agent's folder: the owner can open and save it from the chat, and a mate
//! of the crew can use it.

use std::path::Path;

use botloft_core::ids::BotId;
use botloft_core::protocol::BotFile;

use super::{places, shared};
use crate::service::attachments::free_name;
use crate::service::{ApiError, ApiResult, bots, crews};
use crate::state::Daemon;

/// Where they are kept, in the agent's own folder.
const PICTURES_DIR: &str = "images";

/// What a picture is, by its first bytes, as a file extension; `None` for
/// anything else.
pub(crate) fn kind(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.len() > 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

/// Keeps `bytes`, a picture `bot_id` made, as `name` in its `images` folder.
/// The same picture under the same name, which the agent copied there itself,
/// stays as it is.
pub(crate) fn keep(
    daemon: &Daemon,
    bot_id: &BotId,
    name: &str,
    bytes: &[u8],
) -> ApiResult<BotFile> {
    let (_, places) = places(daemon, bot_id)?;
    let dir = places.workspace.join(PICTURES_DIR);
    std::fs::create_dir_all(&dir).map_err(ApiError::Workspace)?;
    // The folder may be a link the agent made to somewhere it cannot write.
    let real = |path: &Path| path.canonicalize().map_err(ApiError::Workspace);
    if real(&dir)?.parent() != Some(real(&places.workspace)?.as_path()) {
        return Err(ApiError::validation("the pictures folder leads elsewhere"));
    }
    let same = std::fs::read(dir.join(name)).is_ok_and(|there| there == bytes);
    let name = if same {
        name.to_owned()
    } else {
        let free = free_name(&dir, name);
        crate::workspace::write_atomic(&dir.join(&free), bytes).map_err(ApiError::Workspace)?;
        free
    };
    shared(daemon, bot_id, &format!("{PICTURES_DIR}/{name}"))
}

/// Whether `path` is a picture kept for a mate of `bot_id`, in the same crew:
/// one is made to be used by the others, so looking at it needs no asking.
pub(crate) fn of_a_mate(daemon: &Daemon, bot_id: &BotId, path: &str) -> bool {
    let Ok(path) = Path::new(path).canonicalize() else {
        return false;
    };
    let folders = {
        let store = daemon.store();
        let Ok(crew) = bots::find(&store, bot_id).and_then(|bot| crews::find(&store, &bot.crew_id))
        else {
            return false;
        };
        let mates = store.bots(Some(&crew.id), false).unwrap_or_default();
        mates
            .iter()
            .map(|mate| daemon.paths.bot_workspace(&crew, &mate.slug))
            .collect::<Vec<_>>()
    };
    let inside = folders
        .iter()
        .filter_map(|folder| folder.join(PICTURES_DIR).canonicalize().ok())
        .any(|folder| path.parent() == Some(folder.as_path()));
    let extension = path.extension().and_then(|extension| extension.to_str());
    inside && matches!(extension, Some("png" | "jpg" | "jpeg" | "webp"))
}
