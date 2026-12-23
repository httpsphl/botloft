//! The models Codex offers on the owner's account (spec 30.3.2): a
//! short-lived `codex app-server` of its own, asked once.

use std::io::{self, BufRead, BufReader, Write};
use std::path::Path;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use botloft_core::protocol::AgentModel;
use serde_json::{Value, json};

use crate::platform::ProcessJob;

/// How long all the answers may take; they come in a few seconds.
const LIMIT: Duration = Duration::from_secs(30);

/// What `model/list` gives. The owner's apps and plugins stay off, as for a
/// bot. Signed out, Codex lists what anyone could have and not what the
/// account has, so that is an error.
pub fn models(program: &Path) -> io::Result<Vec<AgentModel>> {
    let mut command = Command::new(program);
    command
        .args([
            "app-server",
            "-c",
            "features.apps=false",
            "-c",
            "features.plugins=false",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    crate::platform::as_agent(&mut command);
    ProcessJob::prepare(&mut command);
    let job = ProcessJob::new()?;
    let mut child = command.spawn()?;
    let _ = job.assign(&child);
    let pipes = child.stdin.take().zip(child.stdout.take());
    let listed = pipes
        .ok_or_else(|| io::Error::other("no pipes"))
        .and_then(|(stdin, stdout)| {
            let (lines, answers) = mpsc::channel::<Value>();
            std::thread::spawn(move || {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    let Ok(event) = serde_json::from_str::<Value>(&line) else {
                        continue;
                    };
                    if lines.send(event).is_err() {
                        break;
                    }
                }
            });
            Server {
                stdin,
                answers,
                until: Instant::now() + LIMIT,
            }
            .models()
        });
    let _ = child.kill();
    let _ = child.wait();
    listed
}

struct Server {
    stdin: ChildStdin,
    answers: Receiver<Value>,
    until: Instant,
}

impl Server {
    fn models(mut self) -> io::Result<Vec<AgentModel>> {
        let client = json!({ "name": "botloft", "version": env!("CARGO_PKG_VERSION") });
        self.ask(1, "initialize", json!({ "clientInfo": client }))?;
        self.send(&json!({ "method": "initialized", "params": {} }))?;
        if is_signed_out(&self.ask(2, "account/read", json!({}))?) {
            return Err(io::Error::other("Codex is not signed in"));
        }
        Ok(parse(&self.ask(3, "model/list", json!({}))?))
    }

    fn send(&mut self, message: &Value) -> io::Result<()> {
        writeln!(self.stdin, "{message}")
    }

    /// The `result` of `method`; `null` when Codex refuses it.
    fn ask(&mut self, id: u64, method: &str, params: Value) -> io::Result<Value> {
        self.send(&json!({ "id": id, "method": method, "params": params }))?;
        loop {
            let left = self.until.saturating_duration_since(Instant::now());
            let mut event = self
                .answers
                .recv_timeout(left)
                .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "Codex did not answer"))?;
            if event["id"] == id {
                return Ok(event["result"].take());
            }
        }
    }
}

/// Nobody is signed in, and the owner's Codex needs it: one set to another
/// provider (`requiresOpenaiAuth` false) has no account to say. An answer
/// in another shape is not taken for signed out.
pub(super) fn is_signed_out(account: &Value) -> bool {
    account.is_object() && account["account"].is_null() && account["requiresOpenaiAuth"] != false
}

fn parse(result: &Value) -> Vec<AgentModel> {
    let listed = result["data"].as_array().into_iter().flatten();
    listed
        .filter(|model| model["hidden"] != true)
        .filter_map(|model| {
            let id = model["model"].as_str().or_else(|| model["id"].as_str())?;
            Some(AgentModel {
                id: id.to_owned(),
                name: model["displayName"].as_str().unwrap_or(id).to_owned(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_skips_hidden_models_and_names_the_rest() {
        let models = parse(&json!({ "data": [
            { "id": "a", "model": "gpt-a", "displayName": "GPT A", "hidden": false },
            { "id": "b", "model": "gpt-b", "displayName": "GPT B", "hidden": true },
            { "id": "c", "model": "gpt-c" },
        ] }));
        let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["gpt-a", "gpt-c"]);
        assert_eq!(models[0].name, "GPT A");
        assert_eq!(models[1].name, "gpt-c");
    }

    #[test]
    fn signed_out_is_no_account_where_one_is_needed() {
        let out = |account: Value| is_signed_out(&account);
        assert!(out(json!({ "account": null, "requiresOpenaiAuth": true })));
        assert!(!out(
            json!({ "account": null, "requiresOpenaiAuth": false })
        ));
        let account = json!({ "type": "chatgpt" });
        assert!(!out(
            json!({ "account": account, "requiresOpenaiAuth": true })
        ));
        assert!(!out(Value::Null), "an older Codex without the method");
    }

    /// The real list, run by hand:
    /// `BOTLOFT_TEST_CODEX=<codex.exe> cargo test -p botloftd real_codex -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a real Codex"]
    fn a_real_codex_lists_its_models() {
        let program = std::env::var_os("BOTLOFT_TEST_CODEX").expect("BOTLOFT_TEST_CODEX");
        for model in models(Path::new(&program)).expect("models") {
            println!("{}\t{}", model.id, model.name);
        }
    }
}
