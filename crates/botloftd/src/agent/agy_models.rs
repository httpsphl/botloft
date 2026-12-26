//! The models Antigravity offers on the owner's account (spec 30.4), as
//! `agy models` prints them.

use std::io;
use std::path::Path;

use botloft_core::protocol::AgentModel;

use super::agy_cli;

/// The models `agy models` lists: an id and a name for people, tab apart.
pub fn models(program: &Path) -> io::Result<Vec<AgentModel>> {
    Ok(parse(&agy_cli::output(program, &["models"], &[])?))
}

fn parse(text: &str) -> Vec<AgentModel> {
    text.lines()
        .filter_map(|line| {
            let (id, name) = line.split_once('\t')?;
            let id = id.trim();
            // The line "Fetching available models..." has no tab.
            (!id.is_empty() && !id.contains(' ')).then(|| AgentModel {
                id: id.to_owned(),
                name: name.trim().to_owned(),
                ..AgentModel::default()
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_skips_the_line_that_is_not_one() {
        let models = parse(
            "Fetching available models...\ngemini-3.8-flash-low\tGemini 3.8 Flash (Low)\n\
             claude-opus-5-5-high\tClaude Opus 5.5 (High)\n",
        );
        assert_eq!(models.len(), 2);
        assert_eq!(models[0].id, "gemini-3.8-flash-low");
        assert_eq!(models[1].name, "Claude Opus 5.5 (High)");
    }
}
