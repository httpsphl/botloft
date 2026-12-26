//! The pictures Antigravity makes (spec 30.3). The agent hands each one to a
//! helper of its own, whose call `agy` reports as done at once; the picture
//! lands some ten seconds later in the conversation's folder, and only then
//! does the helper report back. So Botloft looks into that folder while a
//! picture is awaited, and once more as the turn ends.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use serde_json::Value;

use super::agy_brain::{Asked, Found, HELPER, State};
use super::agy_settings::gemini_dir;
use super::pictures;
use crate::seat::Seat;
use crate::state::Daemon;

/// How often the folder is looked into while a picture is awaited.
const LOOK: Duration = Duration::from_millis(400);

/// The picture a `tool_call` asks for, if it does.
pub(super) fn asked(call: &Value) -> Option<Asked> {
    let args = if call["args"].is_object() {
        &call["args"]
    } else {
        &call["rawInput"]
    };
    let text = |key: &str| args[key].as_str().unwrap_or_default().to_owned();
    let asks = match call["name"].as_str()? {
        "invoke_subagent" => args["TypeName"] == HELPER,
        "generate_image" => true,
        _ => false,
    };
    asks.then(|| Asked {
        id: call["toolCallId"].as_str().unwrap_or_default().to_owned(),
        prompt: text("Prompt"),
        role: text("Role"),
        ratio: args["AspectRatio"].as_str().map(str::to_owned),
    })
}

/// The pictures of one process.
pub(super) struct Pictures {
    workspace: PathBuf,
    state: Mutex<State>,
}

impl Pictures {
    pub(super) fn new(workspace: &Path) -> Arc<Self> {
        Arc::new(Self {
            workspace: workspace.to_owned(),
            state: Mutex::default(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The conversation is `session`. What is in its folder was made before.
    pub(super) fn of_session(&self, session: &str) {
        // It names a folder: nothing that could lead elsewhere.
        if session.is_empty() || !session.chars().all(|ch| ch.is_alphanumeric() || ch == '-') {
            return;
        }
        let folder = gemini_dir(&self.workspace)
            .join("antigravity-cli")
            .join("brain")
            .join(session);
        self.lock().follow(folder);
    }

    /// The agent asked for a picture: its frame in the chat, and the wait.
    pub(super) fn begin(
        self: &Arc<Self>,
        daemon: &Arc<Daemon>,
        bot: &Seat,
        generation: u64,
        asked: Asked,
    ) {
        // Told twice, it is still one picture.
        if !self.lock().known.insert(asked.id.clone()) {
            return;
        }
        let ratio = asked.ratio.as_deref();
        pictures::begin(daemon, bot, &asked.id, &asked.prompt, ratio);
        let mut state = self.lock();
        state.asked.push(asked);
        if std::mem::replace(&mut state.watching, true) {
            return;
        }
        drop(state);
        let (this, daemon, bot) = (Arc::clone(self), Arc::clone(daemon), bot.clone());
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(LOOK).await;
                let gone = !daemon.supervisor.is_current(&bot, generation);
                let (pictures, on, seat) = (Arc::clone(&this), Arc::clone(&daemon), bot.clone());
                let look = move || {
                    if gone {
                        pictures.over(&on, &seat);
                    } else {
                        pictures.look(&on, &seat, false);
                    }
                    pictures.awaited()
                };
                if !tokio::task::spawn_blocking(look).await.unwrap_or(false) {
                    return;
                }
            }
        });
    }

    /// Whether a picture is still to come. The wait ends when none is.
    fn awaited(&self) -> bool {
        let mut state = self.lock();
        state.watching = !state.asked.is_empty();
        state.watching
    }

    /// Shows what came since the last look. The `last` one takes a picture
    /// as it is.
    pub(super) fn look(&self, daemon: &Daemon, bot: &Seat, last: bool) {
        let found = self.lock().found(last);
        for found in found {
            match found {
                Found::Picture { id, file } => show(daemon, bot, &id, &file),
                Found::More(file) => {
                    let id = format!("picture-{}", stem(&file));
                    pictures::begin(daemon, bot, &id, "", None);
                    show(daemon, bot, &id, &file);
                }
                Found::Refused { id, why } => pictures::failed(daemon, bot, &id, &why),
            }
        }
    }

    /// `agy` itself says that the call `id` failed.
    pub(super) fn refused(&self, daemon: &Daemon, bot: &Seat, id: &str, why: &str) {
        let mut state = self.lock();
        let Some(at) = state.asked.iter().position(|asked| asked.id == id) else {
            return;
        };
        state.asked.remove(at);
        drop(state);
        pictures::failed(daemon, bot, id, why);
    }

    /// The turn is over, or the process is: what did not come will not.
    pub(super) fn over(&self, daemon: &Daemon, bot: &Seat) {
        self.look(daemon, bot, true);
        let left = std::mem::take(&mut self.lock().asked);
        for asked in left {
            pictures::failed(daemon, bot, &asked.id, "");
        }
    }
}

fn stem(file: &Path) -> String {
    file.file_stem()
        .map_or_else(String::new, |stem| stem.to_string_lossy().into_owned())
}

fn show(daemon: &Daemon, bot: &Seat, id: &str, file: &Path) {
    let small = std::fs::metadata(file).is_ok_and(|meta| meta.len() <= pictures::MAX_BYTES);
    match std::fs::read(file) {
        Ok(bytes) if small => pictures::landed(daemon, bot, id, &stem(file), &bytes),
        _ => pictures::failed(daemon, bot, id, "The picture could not be read."),
    }
}

#[cfg(test)]
#[path = "agy_pictures_tests.rs"]
mod tests;
