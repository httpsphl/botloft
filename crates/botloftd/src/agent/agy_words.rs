//! The pieces of a reply `agy` writes (spec 30.3): their text, and which of
//! them say something to the owner.

use serde_json::Value;

use super::agy_turn;

/// The text of a piece of the reply.
pub(super) fn chunk(event: &Value) -> Option<&str> {
    let update = &event["params"]["update"];
    if update["sessionUpdate"] != "agent_message_chunk" {
        return None;
    }
    update["content"]["text"]
        .as_str()
        .filter(|text| !text.is_empty())
}

/// Whether a piece of the reply shows at once. What Google's service refused
/// waits: it may be how the turn ends. Dots alone say nothing.
pub(super) fn shown(piece: &str) -> bool {
    let refused = agy_turn::complaint(piece).and_then(agy_turn::code);
    refused.is_none() && !only_dots(piece)
}

/// What the agent writes while it waits for a picture (`agy_pictures.rs`):
/// `agy` does not let it write nothing.
fn only_dots(line: &str) -> bool {
    let line = line.trim();
    !line.is_empty() && line.chars().all(|ch| matches!(ch, '.' | '…'))
}

/// The reply without the lines of dots it begins with.
pub(super) fn without_dots(mut said: &str) -> &str {
    loop {
        said = said.trim_start_matches('\n');
        let (line, rest) = said.split_once('\n').unwrap_or((said, ""));
        if !only_dots(line) {
            return said;
        }
        said = rest;
    }
}

#[cfg(test)]
mod tests {
    use super::{shown, without_dots};

    #[test]
    fn dots_written_while_waiting_are_no_reply() {
        assert!(!shown("..."));
        assert!(!shown("…\n"));
        assert!(shown("Well..."));
        assert_eq!(without_dots("...\n\nIt is ready."), "It is ready.");
        assert_eq!(without_dots("\n…\n...\nReady..."), "Ready...");
        assert_eq!(without_dots("..."), "");
        assert_eq!(without_dots("One\n...\nTwo"), "One\n...\nTwo");
    }
}
