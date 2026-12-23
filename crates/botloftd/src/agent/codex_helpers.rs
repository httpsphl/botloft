//! The helpers of a Codex agent (spec 30.3.2): each works in a thread of its
//! own, on the same connection. In the chat a helper is one tool, like Claude
//! Code's: it starts, and ends with the last thing the helper said.

use std::collections::HashMap;

use serde_json::{Value, json};

use crate::chat::sink;
use crate::seat::Seat;
use crate::state::Daemon;

struct Helper {
    /// Its turn, which is the id of its line in the chat.
    turn: String,
    said: String,
}

#[derive(Default)]
pub(super) struct Helpers {
    /// What is known of each thread before it starts: the tool's input.
    about: HashMap<String, Value>,
    working: HashMap<String, Helper>,
}

impl Helpers {
    /// An item that names a helper: newer Codex says its path in the family,
    /// older ones what it was asked.
    pub(super) fn named(&mut self, item: &Value) {
        match item["type"].as_str() {
            Some("subAgentActivity") if item["kind"] == "started" => {
                let path = item["agentPath"].as_str().unwrap_or_default();
                let name = path.rsplit('/').next().unwrap_or_default();
                self.know(&item["agentThreadId"], json!({ "description": name }));
            }
            Some("collabAgentToolCall") if item["tool"] == "spawnAgent" => {
                let prompt = item["prompt"].as_str().unwrap_or_default();
                let first = prompt.lines().next().unwrap_or_default();
                let input = json!({ "description": first, "prompt": prompt });
                for thread in item["receiverThreadIds"].as_array().into_iter().flatten() {
                    self.know(thread, input.clone());
                }
            }
            _ => {}
        }
    }

    fn know(&mut self, thread: &Value, input: Value) {
        if let Some(thread) = thread.as_str() {
            self.about.insert(thread.to_owned(), input);
        }
    }

    pub(super) fn started(&mut self, daemon: &Daemon, bot: &Seat, thread: &str, turn: &str) {
        let about = self.about.get(thread).cloned();
        let input = about.unwrap_or_else(|| json!({}));
        sink::tool_started(daemon, bot, turn, "Agent", &input);
        let helper = Helper {
            turn: turn.to_owned(),
            said: String::new(),
        };
        self.working.insert(thread.to_owned(), helper);
    }

    pub(super) fn said(&mut self, thread: &str, text: &str) {
        if let Some(helper) = self.working.get_mut(thread) {
            text.clone_into(&mut helper.said);
        }
    }

    pub(super) fn ended(&mut self, daemon: &Daemon, bot: &Seat, thread: &str, failed: bool) {
        if let Some(helper) = self.working.remove(thread) {
            sink::tool_finished(daemon, bot, &helper.turn, failed, &helper.said);
        }
    }

    /// The helpers at work: the thread of each and what it does.
    pub(super) fn working(&self) -> Vec<(&str, &str)> {
        let mut working: Vec<_> = self
            .working
            .keys()
            .map(|thread| {
                let about = self.about.get(thread);
                let what = about.and_then(|input| input["description"].as_str());
                (thread.as_str(), what.unwrap_or_default())
            })
            .collect();
        working.sort_unstable();
        working
    }
}
