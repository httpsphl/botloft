//! The short run of the owner's Claude Code that makes, changes and
//! switches a task (spec 54.6), and the only Claude Code that gets its
//! `RemoteTrigger`. What the model says does not count: the answer is the
//! server's, read from the tool's result.

use std::io::{self, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use botloft_core::protocol::CloudBlock;
use serde_json::{Value, json};
use tracing::warn;

use super::{gate, request};
use crate::platform::{self, ProcessJob};
use crate::runtime::claude;
use crate::secrets::random_token;
use crate::state::Daemon;

/// The longest a run may take: the longest request is written out whole.
const LIMIT: Duration = Duration::from_secs(90);
/// The first Claude Code seen making tasks (spec 54.2).
const OLDEST: (u32, u32, u32) = (2, 1, 317);

/// What became of a request.
#[derive(Debug, Clone, PartialEq)]
pub enum Outcome {
    /// The server did it, and has the task like this.
    Done(Value),
    /// The server did something else: the task as it has it.
    Other(Value),
    /// The task is not on the account any more.
    Gone,
    /// The server said no.
    Refused,
    /// This Claude Code has no such tool, by its plan, version or rules.
    NoTool,
    /// The request never went.
    NotSent,
    /// It was let through and nothing came back: it may have been done.
    Unsure,
}

/// Runs Claude Code with a prompt and gives all it wrote; tests put a fake
/// one in its place.
pub trait Runner: Send + Sync {
    /// `mcp` is the file with the server that answers for the owner.
    fn run(&self, daemon: &Daemon, prompt: &str, mcp: &Path) -> io::Result<String>;
    /// What this Claude Code lacks to make tasks.
    fn missing(&self, daemon: &Daemon) -> Option<CloudBlock>;
    /// The cloud environment the owner chose in it, by its id.
    fn environment(&self, daemon: &Daemon) -> Option<String>;
}

pub(super) struct ClaudeCode;

/// Has the server do `input`, which the owner confirmed. Takes seconds. The
/// caller holds the turn (`CloudTasks::turn`).
pub fn ask(daemon: &Daemon, input: &Value) -> Outcome {
    let first = once(daemon, input);
    if first != Outcome::NotSent {
        return first;
    }
    // Nothing went: the model wrote it another way, or never did.
    once(daemon, input)
}

fn once(daemon: &Daemon, input: &Value) -> Outcome {
    let gate = &daemon.cloud_tasks.gate;
    let ran = (|| {
        let token = random_token()?;
        let dir = daemon.paths.agents_scratch("cloud-runs");
        std::fs::create_dir_all(&dir)?;
        let file = Secret(dir.join("owner.json"));
        let servers = json!({ "mcpServers": { "owner": {
            "type": "http",
            "url": format!("http://127.0.0.1:{}{}", daemon.port, gate::PATH),
            "headers": { "Authorization": format!("Bearer {token}") },
        } } });
        std::fs::write(&file.0, servers.to_string())?;
        gate.open(&token, input.clone());
        daemon
            .cloud_tasks
            .runner()
            .run(daemon, &prompt(input), &file.0)
    })();
    let allowed = gate.close();
    let said = ran.unwrap_or_else(|err| {
        warn!("Claude Code could not be asked about a cloud task: {err}");
        String::new()
    });
    outcome(input, &said, allowed)
}

/// A file with the token of one run, gone with it.
struct Secret(std::path::PathBuf);

impl Drop for Secret {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn prompt(input: &Value) -> String {
    format!(
        "Call the RemoteTrigger tool exactly once with exactly this input, copied character by \
         character. Do not change, add or leave out anything, and do not call it again if it \
         fails. Then answer only OK or FAILED.\n\n{input:#}"
    )
}

/// What a run's `stream-json` says happened.
fn outcome(input: &Value, said: &str, allowed: bool) -> Outcome {
    let mut answer = None;
    for line in said.lines() {
        let Ok(event) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if event["type"] == "system" && event["subtype"] == "init" {
            let tools = event["tools"].as_array();
            if tools.is_some_and(|tools| !tools.iter().any(|tool| tool == gate::TRIGGER)) {
                return Outcome::NoTool;
            }
        }
        if event["type"] == "user" && allowed {
            answer = results(&event).or(answer);
        }
    }
    if !allowed {
        return Outcome::NotSent;
    }
    let Some(answer) = answer else {
        return Outcome::Unsure;
    };
    // `HTTP 200`, and the server's JSON from the next line on.
    let (head, rest) = answer.split_once('\n').unwrap_or((&answer, ""));
    let status = head.trim().strip_prefix("HTTP ");
    let body = serde_json::Deserializer::from_str(rest)
        .into_iter::<Value>()
        .next()
        .and_then(Result::ok);
    match status.and_then(|status| status.get(..3)) {
        Some("404" | "410") => Outcome::Gone,
        Some(code) if code.starts_with('4') => Outcome::Refused,
        Some(code) if code.starts_with('2') => match body.map(|mut body| body["trigger"].take()) {
            Some(trigger) if trigger["id"].is_string() => {
                if request::matches(input, &trigger) {
                    Outcome::Done(trigger)
                } else {
                    Outcome::Other(trigger)
                }
            }
            _ => Outcome::Unsure,
        },
        _ => Outcome::Unsure,
    }
}

/// The last thing a tool gave in `event`; a refused call gives one too, so
/// only what reads like the server's answer is kept.
fn results(event: &Value) -> Option<String> {
    let blocks = event["message"]["content"].as_array()?;
    let of = |block: &Value| {
        let text = match &block["content"] {
            Value::String(text) => text.clone(),
            Value::Array(parts) => parts
                .iter()
                .filter_map(|part| part["text"].as_str())
                .collect(),
            _ => return None,
        };
        text.starts_with("HTTP ").then_some(text)
    };
    let results = blocks.iter().filter(|block| block["type"] == "tool_result");
    results.filter_map(of).next_back()
}

impl Runner for ClaudeCode {
    fn missing(&self, daemon: &Daemon) -> Option<CloudBlock> {
        let version = daemon.supervisor.claude_version();
        let version = version.as_deref().and_then(claude::parse_version);
        if version.is_none_or(|(_, version)| version < OLDEST) {
            return Some(CloudBlock::Version);
        }
        (daemon.supervisor.claude_signed_in() == Some(false)).then_some(CloudBlock::SignIn)
    }

    /// `/remote-env` keeps it in the owner's settings.
    fn environment(&self, _: &Daemon) -> Option<String> {
        let root = crate::imports::claude_code::root(
            &crate::service::import_sources::environment(),
            platform::agents_home(),
        )?;
        let text = std::fs::read_to_string(root.join("settings.json")).ok()?;
        let settings: Value = serde_json::from_str(&text).ok()?;
        let id = settings["remote"]["defaultEnvironmentId"].as_str()?;
        (!id.is_empty()).then(|| id.to_owned())
    }

    fn run(&self, daemon: &Daemon, prompt: &str, mcp: &Path) -> io::Result<String> {
        let program = daemon
            .supervisor
            .claude_path()
            .ok_or_else(|| io::Error::other("Claude Code was not found"))?;
        let dir = daemon.paths.agents_scratch("cloud-runs").join("empty");
        std::fs::create_dir_all(&dir)?;
        let mut command = Command::new(program);
        command
            .args(["-p", "--output-format", "stream-json", "--verbose"])
            .args(["--model", "haiku", "--setting-sources", "project,local"])
            .args(["--strict-mcp-config", "--no-session-persistence"])
            .args(["--tools", gate::TRIGGER])
            .args(["--permission-prompt-tool", gate::TOOL])
            .arg("--mcp-config")
            .arg(mcp)
            .current_dir(dir)
            .env_clear()
            .envs(crate::claude_models::environment()?)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        platform::as_agent(&mut command);
        ProcessJob::prepare(&mut command);
        let job = ProcessJob::new()?;
        let mut child = command.spawn()?;
        let _ = job.assign(&child);
        let pipes = (child.stdin.take(), child.stdout.take());
        let (Some(mut stdin), Some(mut stdout)) = pipes else {
            return Err(io::Error::other("no pipes"));
        };
        let (done, read) = mpsc::channel();
        // Piece by piece: what was said before a run that hangs still counts.
        thread::spawn(move || {
            let mut piece = [0u8; 8192];
            while let Ok(n @ 1..) = stdout.read(&mut piece) {
                if done.send(piece[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
        stdin.write_all(prompt.as_bytes())?;
        drop(stdin);
        let until = std::time::Instant::now() + LIMIT;
        let mut said = Vec::new();
        loop {
            let left = until.saturating_duration_since(std::time::Instant::now());
            match read.recv_timeout(left) {
                Ok(piece) => said.extend(piece),
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    let _ = child.kill();
                    break;
                }
            }
        }
        let _ = child.wait();
        Ok(String::from_utf8_lossy(&said).into_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(tools: &[&str], result: &str) -> String {
        let init = json!({ "type": "system", "subtype": "init", "tools": tools });
        let result = json!({ "type": "user", "message": { "content": [
            { "type": "tool_result", "content": result } ] } });
        format!("{init}\n{result}\nnot json\n")
    }

    #[test]
    fn the_servers_answer_decides_and_not_the_models() {
        let off = request::switch("trig_1", false);
        let of = |result: &str, allowed| outcome(&off, &said(&[gate::TRIGGER], result), allowed);
        let there = json!({ "id": "trig_1", "enabled": false });
        let ok = format!("HTTP 200\n{}\nmore words", json!({ "trigger": there }));
        assert_eq!(of(&ok, true), Outcome::Done(there));
        let on = json!({ "id": "trig_1", "enabled": true });
        let other = format!("HTTP 200\n{}", json!({ "trigger": on }));
        assert_eq!(of(&other, true), Outcome::Other(on));
        assert_eq!(of("HTTP 404\n{}", true), Outcome::Gone);
        assert_eq!(of("HTTP 400\n{\"error\":{}}", true), Outcome::Refused);
        assert_eq!(of("HTTP 503\nbusy", true), Outcome::Unsure);
        assert_eq!(of("It was switched off.", true), Outcome::Unsure);
        // Never let through: whatever it says, nothing was done.
        assert_eq!(of(&ok, false), Outcome::NotSent);
        assert_eq!(outcome(&off, "", true), Outcome::Unsure);
        assert_eq!(outcome(&off, &said(&["Bash"], ""), false), Outcome::NoTool);
    }
}
