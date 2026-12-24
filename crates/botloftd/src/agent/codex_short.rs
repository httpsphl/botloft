//! A short-lived `codex app-server` of its own (spec 30.3.2), for what is not
//! part of any agent's conversation: the list of models, and the title of a
//! conversation (spec 40.6).

use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::platform::ProcessJob;

pub(super) struct Server {
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<Value>,
    /// When everything asked of it must be over.
    until: Instant,
    last_id: u64,
    _job: ProcessJob,
}

impl Server {
    /// Starts `command`, a `codex` without its arguments, with `settings` on
    /// top of the owner's, and says hello. It ends with this value, and
    /// everything asked of it fails after `limit`.
    pub(super) fn start(
        mut command: Command,
        settings: &[String],
        limit: Duration,
    ) -> io::Result<Self> {
        command
            .args(arguments(settings))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        crate::platform::as_agent(&mut command);
        ProcessJob::prepare(&mut command);
        let job = ProcessJob::new()?;
        let mut child = command.spawn()?;
        let _ = job.assign(&child);
        let Some((stdin, stdout)) = child.stdin.take().zip(child.stdout.take()) else {
            let _ = child.kill();
            return Err(io::Error::other("no pipes"));
        };
        let (sender, lines) = mpsc::channel::<Value>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(event) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if sender.send(event).is_err() {
                    break;
                }
            }
        });
        let mut server = Self {
            child,
            stdin,
            lines,
            until: Instant::now() + limit,
            last_id: 0,
            _job: job,
        };
        let client = json!({ "name": "botloft", "version": env!("CARGO_PKG_VERSION") });
        server.ask("initialize", json!({ "clientInfo": client }))?;
        server.send(&json!({ "method": "initialized", "params": {} }))?;
        Ok(server)
    }

    fn send(&mut self, message: &Value) -> io::Result<()> {
        writeln!(self.stdin, "{message}")
    }

    /// The `result` of `method`; `null` when Codex refuses it.
    pub(super) fn ask(&mut self, method: &str, params: Value) -> io::Result<Value> {
        self.last_id += 1;
        let id = self.last_id;
        self.send(&json!({ "id": id, "method": method, "params": params }))?;
        loop {
            let mut event = next(&self.lines, self.until)?;
            if event["id"] == id && event["method"].is_null() {
                return Ok(event["result"].take());
            }
        }
    }

    /// Runs one turn in a thread that is not kept on disk, with `system` as
    /// its instructions, and gives the last thing the model said. The thread
    /// starts with next to no tools, and what is left of them cannot write.
    pub(super) fn one_turn(
        &mut self,
        folder: &Path,
        model: Option<&str>,
        system: &str,
        prompt: &str,
    ) -> io::Result<String> {
        let started = self.ask(
            "thread/start",
            json!({
                "cwd": folder,
                "model": model,
                "ephemeral": true,
                "approvalPolicy": "never",
                "sandbox": "read-only",
                "baseInstructions": system,
                "config": bare(),
            }),
        )?;
        let thread = started["thread"]["id"]
            .as_str()
            .ok_or_else(|| io::Error::other("Codex did not start a thread"))?;
        let turn = self.ask(
            "turn/start",
            json!({
                "threadId": thread,
                "effort": "low",
                "input": [{ "type": "text", "text": prompt }],
            }),
        )?;
        if turn["turn"]["id"].is_null() {
            return Err(io::Error::other("Codex did not start the turn"));
        }
        last_said(&self.lines, self.until)
    }
}

/// The next thing it says.
fn next(lines: &Receiver<Value>, until: Instant) -> io::Result<Value> {
    let left = until.saturating_duration_since(Instant::now());
    lines
        .recv_timeout(left)
        .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "Codex did not answer"))
}

/// The last thing the model said in the turn that is running, once it ends.
fn last_said(lines: &Receiver<Value>, until: Instant) -> io::Result<String> {
    let mut said = String::new();
    loop {
        let event = next(lines, until)?;
        let params = &event["params"];
        match event["method"].as_str() {
            Some("item/completed") if params["item"]["type"] == "agentMessage" => {
                let text = params["item"]["text"].as_str().unwrap_or_default();
                text.clone_into(&mut said);
            }
            Some("turn/completed") if params["turn"]["status"] == "completed" => {
                return Ok(said);
            }
            Some("turn/completed") => return Err(io::Error::other("the turn failed")),
            _ => {}
        }
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// `app-server` with `settings` on top of the owner's configuration.
pub(super) fn arguments(settings: &[String]) -> Vec<OsString> {
    let mut args = vec![OsString::from("app-server")];
    for setting in settings {
        args.push("-c".into());
        args.push(setting.into());
    }
    args
}

/// What a thread that only writes a few words does without: the skills and
/// most tools, which would be nearly all of what the model reads. A thread's
/// `features` take the place of all those given to the process, so what is
/// the owner's is off here again.
fn bare() -> Value {
    json!({
        "skills": { "include_instructions": false },
        "include_environment_context": false,
        "web_search": "disabled",
        "features": {
            "apps": false,
            "goals": false,
            "hooks": false,
            "multi_agent": false,
            "plugins": false,
            "shell_tool": false,
            "sleep_tool": false,
            "tool_suggest": false,
            "view_image": false,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heard(events: &[Value]) -> io::Result<String> {
        let (sender, lines) = mpsc::channel();
        for event in events {
            sender.send(event.clone()).expect("send");
        }
        drop(sender);
        last_said(&lines, Instant::now() + Duration::from_secs(5))
    }

    fn said(text: &str) -> Value {
        let item = json!({ "type": "agentMessage", "text": text });
        json!({ "method": "item/completed", "params": { "item": item } })
    }

    fn ended(status: &str) -> Value {
        json!({ "method": "turn/completed", "params": { "turn": { "status": status } } })
    }

    #[test]
    fn what_is_off_for_the_process_is_off_in_the_thread_too() {
        let off = super::super::codex::without_the_owners();
        let features: Vec<_> = off
            .iter()
            .filter_map(|setting| setting.strip_prefix("features.")?.strip_suffix("=false"))
            .collect();
        assert!(features.contains(&"plugins"), "{off:?}");
        for feature in features {
            assert_eq!(bare()["features"][feature], false, "{feature}");
        }
    }

    #[test]
    fn a_turn_gives_the_last_thing_the_model_said() {
        let prompt = json!({ "type": "userMessage", "text": "Name it" });
        let prompt = json!({ "method": "item/completed", "params": { "item": prompt } });
        let events = [
            prompt,
            said("Let me see"),
            said("Lisbon"),
            ended("completed"),
        ];
        assert_eq!(heard(&events).expect("said"), "Lisbon");
        assert!(heard(&[said("Lisbon"), ended("failed")]).is_err());
        assert!(heard(&[said("Lisbon")]).is_err(), "Codex went away");
    }
}
