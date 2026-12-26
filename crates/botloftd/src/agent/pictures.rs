//! A picture an engine makes (spec 8.4), the same for every engine that can:
//! the chat shows it being made, and the finished one in its place. Its
//! engine says when it starts and ends (`agy_pictures.rs`, `codex_decoder.rs`).

use botloft_core::chat::PICTURE_TOOL;
use serde_json::json;
use tracing::warn;

use crate::chat::sink;
use crate::seat::Seat;
use crate::service::files;
use crate::state::Daemon;

/// What the agent is told of it, after the rest of its rules.
pub(super) const RULES: &str = "
## Pictures

- When the owner or another bot needs a picture and you have a tool that makes one, make it right
  away, without saying so: in your chat Botloft shows a frame while it is being made and puts the
  finished picture in it, with buttons to open and save it.
- When it is ready, say in one short line what the owner should know about it, if anything. Don't
  share it with `share_file`, and don't write its file name, its path or a link to it.
- Botloft keeps a copy of each one in the folder `images` of your own folder, by itself: don't ask
  for it to be saved there, and don't copy it there. To give a picture to another bot, send it the
  full path of that copy.
";

/// The longest prompt kept: the input of a tool is cut at 4 KiB.
const PROMPT_MAX: usize = 2_000;
/// Larger than any engine makes today.
pub(super) const MAX_BYTES: u64 = 40 * 1024 * 1024;
/// The shapes a prompt can ask for, as width and height.
const RATIOS: [&str; 12] = [
    "1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "5:4", "4:5", "21:9", "2:1", "1:2",
];

/// A picture of `prompt` is being made: the frame in the chat. `ratio` is its
/// shape when the engine says it; the prompt may name one.
pub(super) fn begin(daemon: &Daemon, bot: &Seat, id: &str, prompt: &str, ratio: Option<&str>) {
    let shape = ratio.filter(|ratio| RATIOS.contains(ratio));
    let input = json!({
        "prompt": prompt.chars().take(PROMPT_MAX).collect::<String>(),
        "aspect_ratio": shape.or_else(|| ratio_in(prompt)),
    });
    sink::tool_started(daemon, bot, id, PICTURE_TOOL, &input);
}

/// The picture is there: Botloft keeps it under `name` (without extension),
/// and the chat shows it in the frame.
pub(super) fn landed(daemon: &Daemon, bot: &Seat, id: &str, name: &str, bytes: &[u8]) {
    let Some(kind) = files::picture_kind(bytes) else {
        failed(daemon, bot, id, "The picture could not be read.");
        return;
    };
    match files::keep_picture(daemon, bot, &format!("{name}.{kind}"), bytes) {
        Ok(file) => {
            let shown = json!({ "shown": [file] }).to_string();
            sink::tool_finished(daemon, bot, id, false, &shown);
        }
        Err(err) => {
            warn!(bot = %bot.bot, "could not keep a picture: {err}");
            failed(daemon, bot, id, "The picture could not be saved.");
        }
    }
}

/// No picture came of it: `why`, when the engine says.
pub(super) fn failed(daemon: &Daemon, bot: &Seat, id: &str, why: &str) {
    sink::tool_finished(daemon, bot, id, true, why);
}

/// The first shape `prompt` names, as `16:9`.
fn ratio_in(prompt: &str) -> Option<&'static str> {
    let words = prompt.split(|ch: char| !(ch.is_ascii_digit() || ch == ':'));
    words
        .map(|word| word.trim_matches(':'))
        .find_map(|word| RATIOS.into_iter().find(|ratio| *ratio == word))
}

/// A file name from what the picture shows, for an engine that gives none.
pub(super) fn name_of(prompt: &str) -> String {
    let words = prompt
        .split(|ch: char| !ch.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .take(6);
    let name = words.collect::<Vec<_>>().join("-").to_lowercase();
    match name.chars().take(60).collect::<String>() {
        name if name.is_empty() => "picture".to_owned(),
        name => name,
    }
}

#[cfg(test)]
mod tests {
    use super::{name_of, ratio_in};

    #[test]
    fn the_shape_is_the_one_the_prompt_names() {
        assert_eq!(ratio_in("A 16:9 banner of bread"), Some("16:9"));
        assert_eq!(ratio_in("Bread. Aspect ratio: 3:4."), Some("3:4"));
        assert_eq!(ratio_in("A clock at 10:30, wide"), None);
        assert_eq!(ratio_in("A clock at 14:35"), None);
        assert_eq!(ratio_in("Bread"), None);
    }

    #[test]
    fn a_picture_without_a_name_takes_the_words_of_its_prompt() {
        assert_eq!(
            name_of("A cute, orange kitten: asleep on a windowsill!"),
            "a-cute-orange-kitten-asleep-on"
        );
        assert_eq!(name_of("Pão saindo do forno"), "pão-saindo-do-forno");
        assert_eq!(name_of("..."), "picture");
        assert_eq!(name_of(""), "picture");
    }
}
