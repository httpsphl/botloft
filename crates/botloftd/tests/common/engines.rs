//! One agent on Codex or on Antigravity, on a FakeRuntime, with something of
//! the owner's to be given.

use std::path::Path;
use std::sync::Arc;

use botloft_core::ids::BotId;
use botloft_core::protocol::{AgentKind, BotIdParams, SlashSource};
use botloftd::runtime::fake::FakeProcess;
use botloftd::skills;
use serde_json::{Value, json};

use super::conversations::nth_process;
use super::{Client, TestDaemon};

pub struct One {
    pub t: TestDaemon,
    pub app: Client,
    pub bot: Value,
    pub id: BotId,
    pub first: FakeProcess,
    pub root: tempfile::TempDir,
}

/// Switches on Codex and Antigravity, each with a program to run.
pub fn both(t: &TestDaemon) {
    let supervisor = &t.daemon.supervisor;
    supervisor.set_experimental_agents(vec!["agy".to_owned(), "codex".to_owned()]);
    supervisor.set_program(AgentKind::Agy, r"C:\Agy\agy.exe".to_owned());
    supervisor.set_program(AgentKind::Codex, r"C:\Codex\codex.exe".to_owned());
}

/// Starts the agents of a daemon that ran none yet: a test makes them and
/// sets them up first, so each starts once, as it is to stay.
pub fn supervise(t: &TestDaemon) {
    tokio::spawn(botloftd::supervisor::run(Arc::clone(&t.daemon)));
}

impl One {
    /// `owner` puts what the owner has in a folder before the agent starts.
    pub async fn start(kind: AgentKind, owner: impl FnOnce(&TestDaemon, &Path)) -> Self {
        let t = TestDaemon::start_supervised().await;
        let root = tempfile::tempdir().expect("root");
        owner(&t, root.path());
        both(&t);
        let mut app = t.session().await;
        let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
        let bot = json!({ "crewId": crew.expect("crew")["id"], "name": "Scout", "role": "",
            "instructions": "", "agent": kind.as_str() });
        let bot = app.call("bots.create", bot).await.expect("bot");
        let first = nth_process(&t, 0).await;
        Self {
            id: bot["id"].as_str().expect("id").parse().expect("bot id"),
            t,
            app,
            bot,
            first,
            root,
        }
    }

    pub fn read(&self, file: &str) -> String {
        let file = self.first.spec.cwd.join(file);
        std::fs::read_to_string(&file).unwrap_or_else(|err| panic!("{}: {err}", file.display()))
    }

    pub fn menu(&self) -> Vec<(String, SlashSource, String)> {
        let bot_id = self.id.clone();
        let listed = skills::commands(&self.t.daemon, BotIdParams { bot_id }).expect("commands");
        listed
            .commands
            .into_iter()
            .map(|command| (command.name, command.from, command.description))
            .collect()
    }
}
