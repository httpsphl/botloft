//! The owner's skills in agents on Codex and on Antigravity (spec 38.3): the
//! copy where their engine looks, what they are told, the menu of `/` and a
//! message that calls one.

mod common;

use botloft_core::ids::BotId;
use botloft_core::protocol::{AgentKind, BotIdParams, BotState, SkillsShareParams, SlashSource};
use botloftd::runtime::fake::FakeProcess;
use botloftd::skills;
use common::conversations::{nth_process, send};
use common::skills::owner_skills;
use common::{Client, TestDaemon, agy, codex};
use serde_json::{Value, json};

/// An agent on `kind`, the owner's skills folder and the first process.
struct One {
    t: TestDaemon,
    app: Client,
    bot: Value,
    id: BotId,
    first: FakeProcess,
    _root: tempfile::TempDir,
}

async fn one(kind: AgentKind) -> One {
    let t = TestDaemon::start_supervised().await;
    let root = tempfile::tempdir().expect("root");
    owner_skills(root.path());
    t.daemon.skills.use_root(root.path().to_path_buf());
    let supervisor = &t.daemon.supervisor;
    supervisor.set_experimental_agents(vec!["agy".to_owned(), "codex".to_owned()]);
    supervisor.set_program(AgentKind::Agy, r"C:\Agy\agy.exe".to_owned());
    supervisor.set_program(AgentKind::Codex, r"C:\Codex\codex.exe".to_owned());
    let mut app = t.session().await;
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let bot = json!({ "crewId": crew.expect("crew")["id"], "name": "Scout", "role": "",
        "instructions": "", "agent": kind.as_str() });
    let bot = app.call("bots.create", bot).await.expect("bot");
    let first = nth_process(&t, 0).await;
    One {
        id: bot["id"].as_str().expect("id").parse().expect("bot id"),
        t,
        app,
        bot,
        first,
        _root: root,
    }
}

impl One {
    /// Gives it `deploy`, or takes it back, once it rests.
    fn share(&self, on: bool) {
        let given = SkillsShareParams {
            name: "deploy".into(),
            bot_ids: on.then(|| self.id.clone()).into_iter().collect(),
        };
        let skill = skills::share(&self.t.daemon, given).expect("share");
        assert_eq!(skill.bot_ids.len(), usize::from(on));
    }

    fn read(&self, file: &str) -> String {
        let file = self.first.spec.cwd.join(file);
        std::fs::read_to_string(&file).unwrap_or_else(|err| panic!("{}: {err}", file.display()))
    }

    fn menu(&self) -> Vec<(String, SlashSource, String)> {
        let bot_id = self.id.clone();
        let listed = skills::commands(&self.t.daemon, BotIdParams { bot_id }).expect("commands");
        listed
            .commands
            .into_iter()
            .map(|command| (command.name, command.from, command.description))
            .collect()
    }

    /// What the agent has once it was given `deploy`, besides a skill it
    /// made itself.
    fn has_deploy(&self) {
        let own = self.first.spec.cwd.join(".agents/skills/tea");
        std::fs::create_dir_all(&own).expect("own");
        std::fs::write(own.join("SKILL.md"), "---\ndescription: Tea.\n---\n").expect("own");
        assert!(self.read(".agents/skills/deploy/scripts/ship.py").len() > 1);
        let skill = self.read(".agents/skills/deploy/SKILL.md");
        assert!(skill.starts_with("---\nname: \"deploy\"\n"), "{skill}");
        let claude = self.first.spec.cwd.join(".claude/skills/deploy");
        assert!(!claude.exists());
        let told = self.read("AGENTS.md");
        assert!(told.contains("`.agents/skills`"), "{told}");
        assert!(told.contains("- deploy") && told.contains("ask_skill"));
        let menu = [
            (
                "deploy".to_owned(),
                SlashSource::Owner,
                "Ships the app.".to_owned(),
            ),
            ("tea".to_owned(), SlashSource::Agent, "Tea.".to_owned()),
        ];
        assert_eq!(self.menu(), menu);
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_on_codex_gets_a_skill_and_runs_it_by_name() {
    let mut one = one(AgentKind::Codex).await;
    codex::handshake(&one.first, "th-1").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    assert_eq!(one.menu(), []);
    assert!(one.read("AGENTS.md").contains("- deploy"));
    one.share(true);
    let second = nth_process(&one.t, 1).await;
    one.has_deploy();

    // The owner's own skills are not the agent's: only the copy is.
    let init = codex::sent(&second, "initialize").await;
    second.emit(json!({ "id": init["id"], "result": {} })).await;
    let list = codex::sent(&second, "skills/list").await;
    let cwd = list["params"]["cwds"][0].as_str().expect("cwd");
    assert_eq!(cwd, second.spec.cwd.to_str().expect("path"));
    let found = json!([{ "skills": [
        { "name": "deploy", "scope": "repo", "enabled": true, "path": "copy" },
        { "name": "deploy", "scope": "user", "enabled": true, "path": "theirs" },
    ] }]);
    second
        .emit(json!({ "id": list["id"], "result": { "data": found } }))
        .await;
    let start = codex::sent(&second, "thread/start").await;
    assert_eq!(
        start["params"]["config"]["skills"]["config"],
        json!([{ "path": "theirs", "enabled": false }])
    );
    second
        .emit(json!({ "id": start["id"], "result": { "thread": { "id": "th-2" } } }))
        .await;
    one.t.until_state(&one.bot, BotState::Idle).await;

    send(&mut one.app, &one.bot, "/deploy the site", None).await;
    let turn = codex::sent(&second, "turn/start").await;
    let input = &turn["params"]["input"];
    assert_eq!(input[0]["text"], "/deploy the site");
    assert_eq!(input[1]["type"], "skill");
    assert_eq!(input[1]["name"], "deploy");
    let file = input[1]["path"].as_str().expect("path");
    assert!(std::path::Path::new(file).is_file(), "{file}");
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_on_antigravity_gets_a_skill_and_loses_it_when_taken_back() {
    let mut one = one(AgentKind::Agy).await;
    agy::handshake(&one.first, "s-1").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    one.share(true);
    let second = nth_process(&one.t, 1).await;
    one.has_deploy();
    agy::handshake(&second, "s-2").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    // Antigravity knows the slash by itself: the message goes as it is.
    send(&mut one.app, &one.bot, "/deploy the site", None).await;
    let prompt = agy::sent(&second, "session/prompt", 1).await;
    assert_eq!(
        prompt["params"]["prompt"],
        json!([{ "type": "text", "text": "/deploy the site" }])
    );
    agy::answer(&second, &prompt, json!({ "stopReason": "end_turn" })).await;
    one.t.until_state(&one.bot, BotState::Idle).await;

    one.share(false);
    nth_process(&one.t, 2).await;
    assert!(!one.first.spec.cwd.join(".agents/skills/deploy").exists());
    let menu: Vec<_> = one.menu().into_iter().map(|(name, ..)| name).collect();
    assert_eq!(menu, ["tea"]);
}
