//! Asking Claude Code which models the owner's account has (spec 53.2): a
//! process with no turn, in a folder of its own, answers `initialize` with
//! the list its own model picker shows. Nothing reaches a model.

use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use botloft_core::protocol::ClaudeModel;
use serde_json::{Value, json};

use crate::platform::ProcessJob;

/// How long the answer may take; it comes in one or two seconds.
const LIMIT: Duration = Duration::from_secs(30);

/// The models Claude Code offers on the account it signs in with, in its
/// own order. An answer without any is an error: the last list stays.
pub(super) fn discover(
    program: &Path,
    env: &[(OsString, OsString)],
    dir: &Path,
) -> io::Result<Vec<ClaudeModel>> {
    std::fs::create_dir_all(dir)?;
    let mut command = Command::new(program);
    command
        .args([
            "-p",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--verbose",
            "--setting-sources",
            "project,local",
            "--strict-mcp-config",
        ])
        .current_dir(dir)
        .env_clear()
        .envs(env.iter().map(|(name, value)| (name, value)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    crate::platform::as_agent(&mut command);
    ProcessJob::prepare(&mut command);
    let job = ProcessJob::new()?;
    let mut child = command.spawn()?;
    let _ = job.assign(&child);
    let pipes = child.stdin.take().zip(child.stdout.take());
    let answer =
        pipes
            .ok_or_else(|| io::Error::other("no pipes"))
            .and_then(|(mut stdin, stdout)| {
                let (answers, heard) = mpsc::channel::<Value>();
                thread::spawn(move || {
                    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                        if let Ok(event) = serde_json::from_str::<Value>(&line)
                            && event["type"] == "control_response"
                        {
                            let _ = answers.send(event);
                            return;
                        }
                    }
                });
                let request = json!({
                    "type": "control_request",
                    "request_id": "botloft-models",
                    "request": { "subtype": "initialize" },
                });
                writeln!(stdin, "{request}")?;
                heard
                    .recv_timeout(LIMIT)
                    .map_err(|_| io::Error::other("Claude Code did not say its models"))
            });
    let _ = child.kill();
    let _ = child.wait();
    let found = models(&answer?["response"]["response"]["models"]);
    if found.is_empty() {
        return Err(io::Error::other("Claude Code listed no models"));
    }
    Ok(found)
}

/// The `models` of an `initialize` answer. What cannot be a model's name is
/// left out, and the first of two entries with one value counts.
pub(super) fn models(listed: &Value) -> Vec<ClaudeModel> {
    let mut found: Vec<ClaudeModel> = Vec::new();
    for entry in listed.as_array().into_iter().flatten() {
        let text = |key: &str| {
            entry[key]
                .as_str()
                .map(str::trim)
                .filter(|text| !text.is_empty())
        };
        let Some(value) = text("value").and_then(|value| value.parse().ok()) else {
            continue;
        };
        if found.iter().any(|have| have.value == value) {
            continue;
        }
        found.push(ClaudeModel {
            name: text("displayName").unwrap_or(value.as_str()).to_owned(),
            id: text("resolvedModel").map(str::to_owned),
            older: entry["overflow"] == true,
            value,
        });
    }
    found
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::BotModel;

    use super::*;

    #[test]
    fn the_list_is_read_as_claude_code_gives_it() {
        // Trimmed from Claude Code 2.1.354's answer on 2026-12-21.
        let listed = json!([
            { "value": "default", "resolvedModel": "claude-opus-5-5",
              "displayName": "Default (recommended)",
              "description": "Opus 5.5 · For complex work and everyday tasks",
              "supportedEffortLevels": ["low", "medium", "high", "xhigh", "max"] },
            { "value": "opus", "resolvedModel": "claude-opus-5-6", "displayName": "Opus 5.6" },
            { "value": "claude-opus-5-5", "resolvedModel": "claude-opus-5-5",
              "displayName": "Opus 5.5" },
            { "value": "claude-opus-4-8", "resolvedModel": "claude-opus-4-8",
              "displayName": "Opus 4.8", "overflow": true },
            { "value": "--not-a-model", "displayName": "Bad" },
            { "displayName": "No value" },
            { "value": "opus", "displayName": "Again" },
        ]);
        let found = models(&listed);
        let seen: Vec<_> = found
            .iter()
            .map(|model| {
                (
                    model.value.as_str(),
                    model.id.as_deref(),
                    model.name.as_str(),
                    model.older,
                )
            })
            .collect();
        assert_eq!(
            seen,
            [
                (
                    "default",
                    Some("claude-opus-5-5"),
                    "Default (recommended)",
                    false
                ),
                ("opus", Some("claude-opus-5-6"), "Opus 5.6", false),
                (
                    "claude-opus-5-5",
                    Some("claude-opus-5-5"),
                    "Opus 5.5",
                    false
                ),
                ("claude-opus-4-8", Some("claude-opus-4-8"), "Opus 4.8", true),
            ]
        );
        assert_eq!(found[1].value, BotModel::Opus);
        assert!(models(&Value::Null).is_empty());
    }

    /// Run by hand: `BOTLOFT_TEST_CLAUDE=<claude.exe> cargo test -p botloftd
    /// real_claude_code -- --ignored --nocapture`. It uses the account Claude
    /// Code signs in with and prints only the models.
    #[test]
    #[ignore = "runs the real Claude Code with the owner's account"]
    fn the_real_claude_code_lists_the_models() {
        let program = std::env::var_os("BOTLOFT_TEST_CLAUDE").expect("BOTLOFT_TEST_CLAUDE");
        let env: Vec<_> = std::env::vars_os()
            .filter(|(name, _)| {
                let name = name.to_string_lossy().to_uppercase();
                !name.starts_with("CLAUDE") && !name.starts_with("ANTHROPIC")
            })
            .collect();
        let dir = tempfile::tempdir().expect("tempdir");
        let found = discover(Path::new(&program), &env, dir.path()).expect("discover");
        for model in &found {
            eprintln!(
                "{} -> {:?} ({}){}",
                model.value,
                model.id,
                model.name,
                if model.older { ", older" } else { "" }
            );
        }
        assert!(found.iter().any(|model| model.value == BotModel::Default));
    }
}
