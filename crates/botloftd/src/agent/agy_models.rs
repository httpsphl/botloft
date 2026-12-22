//! The models Antigravity offers on the owner's account (spec 30.4), as
//! `agy models` prints them.

use std::io::{self, BufRead, BufReader};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use botloft_core::protocol::AgentModel;

use crate::platform::ProcessJob;
use crate::runtime::claude::finish;

/// How long the answer may take; it asks Google's servers.
const LIMIT: Duration = Duration::from_secs(30);

/// The models `agy models` lists: an id and a name for people, tab apart.
/// Any run of `agy` may start its own updater (spec 19), which outlives it:
/// it is not put in a job that would end both, and its output is not waited
/// for past the end of `agy` itself.
pub fn models(program: &Path) -> io::Result<Vec<AgentModel>> {
    let mut command = Command::new(program);
    command
        .arg("models")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    crate::platform::as_agent(&mut command);
    ProcessJob::prepare(&mut command);
    let mut child = command.spawn()?;
    let stdout = child.stdout.take();
    let (lines, said) = mpsc::channel::<String>();
    thread::spawn(move || {
        for line in stdout
            .into_iter()
            .flat_map(|out| BufReader::new(out).lines())
        {
            if !line.is_ok_and(|line| lines.send(line).is_ok()) {
                break;
            }
        }
    });
    let ended = finish(&mut child, LIMIT)?;
    if !ended.success() {
        return Err(io::Error::other(
            "`agy models` did not work; it may not be signed in",
        ));
    }
    let mut text = String::new();
    while let Ok(line) = said.recv_timeout(Duration::from_millis(500)) {
        text.push_str(&line);
        text.push('\n');
    }
    Ok(parse(&text))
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
