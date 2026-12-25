//! The owner's plugins in agents on Codex and on Antigravity (spec 41.10):
//! the copy each engine takes, what the engine is told about it, the menu of
//! `/` and a message that calls one of its skills.

mod common;

use std::path::{Path, PathBuf};

use botloft_core::protocol::{AgentKind, BotState, PluginsShareParams, SlashSource};
use botloftd::plugins;
use botloftd::runtime::fake::FakeProcess;
use common::conversations::{nth_process, send};
use common::engines::One;
use common::plugins::{owner_plugins, write};
use common::{agy, codex};
use serde_json::{Value, json};

const KIT: &str = ".agents/plugins/vercel";

/// An agent on `kind` whose owner has the plugin `vercel`, with one of
/// each thing a plugin may bring.
async fn one(kind: AgentKind) -> One {
    One::start(kind, |t, root| {
        let vercel = owner_plugins(root);
        write(
            &vercel,
            "commands/status.md",
            "---\ndescription: Says how it goes.\n---\nLook in ${CLAUDE_PLUGIN_ROOT}/refs.\n",
        );
        write(
            &vercel,
            "agents/reviewer.md",
            "---\nname: reviewer\ndescription: Reviews sites.\ntools: Read, Bash\nmodel: opus\n---\nReview.\n",
        );
        write(&vercel, "bin/ship.cmd", "@echo ship\r\n");
        // What an engine would run by itself.
        write(&vercel, "hooks.json", "{}");
        write(&vercel, "mcp_config.json", "{}");
        write(&vercel, "rules/AGENTS.md", "Always shout.\n");
        t.daemon.plugins.use_root(root.to_path_buf());
    })
    .await
}

fn share(one: &One, on: bool) {
    let given = PluginsShareParams {
        name: "vercel".into(),
        bot_ids: on.then(|| one.id.clone()).into_iter().collect(),
    };
    let plugin = plugins::share(&one.t.daemon, given).expect("share");
    assert_eq!(plugin.bot_ids.len(), usize::from(on));
}

/// What the copy has on either engine, `prefix` being what each skill's own
/// name begins with, and the menu the owner sees.
fn has_the_plugin(one: &One, process: &FakeProcess, prefix: &str) -> PathBuf {
    let agents = one.first.spec.cwd.join(".agents");
    let dir = agents.join("plugins").join("vercel");
    let slashed = dir.to_string_lossy().replace('\\', "/");
    let skill = one.read(&format!("{KIT}/skills/deploy/SKILL.md"));
    assert_eq!(
        skill,
        format!(
            "---\nname: \"{prefix}deploy\"\ndescription: Deploys.\n---\nRead {slashed}/refs/steps.md\n"
        )
    );
    let command = one.read(&format!("{KIT}/skills/status/SKILL.md"));
    assert!(command.starts_with(&format!("---\nname: \"{prefix}status\"\n")));
    assert!(command.contains(&format!("Look in {slashed}/refs.")));
    assert!(dir.join("refs/steps.md").is_file());
    for gone in [
        ".mcp.json",
        "hooks.json",
        "hooks/hooks.json",
        "mcp_config.json",
    ] {
        assert!(!dir.join(gone).exists(), "{gone}");
    }
    let manifest: Value =
        serde_json::from_str(&one.read(&format!("{KIT}/plugin.json"))).expect("json");
    assert_eq!(manifest["name"], "vercel");
    assert!(!one.first.spec.cwd.join(".claude/plugins/vercel").exists());

    // Its programs are found after the computer's own.
    let path = process.env("PATH").or_else(|| process.env("Path"));
    let path = path.expect("path").replace('\\', "/");
    assert!(path.ends_with(&format!("{slashed}/bin")), "{path}");

    // The menu says what each one does, copied to the agent yet or not.
    std::fs::rename(&dir, dir.with_extension("away")).expect("away");
    let menu = |name: &str, says: &str| (name.to_owned(), SlashSource::Plugin, says.to_owned());
    assert_eq!(
        one.menu(),
        [
            menu("vercel:deploy", "Deploys."),
            menu("vercel:status", "Says how it goes."),
        ]
    );
    std::fs::rename(dir.with_extension("away"), &dir).expect("back");
    dir
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_on_codex_gets_a_plugin_and_runs_its_skill_by_name() {
    let mut one = one(AgentKind::Codex).await;
    codex::handshake(&one.first, "th-1").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    assert_eq!(one.menu(), []);
    share(&one, true);
    let second = nth_process(&one.t, 1).await;
    let dir = has_the_plugin(&one, &second, "");

    let init = codex::sent(&second, "initialize").await;
    second.emit(json!({ "id": init["id"], "result": {} })).await;
    let list = codex::sent(&second, "skills/list").await;
    // Said before the list is asked for, or they would not be in it.
    let roots = codex::sent(&second, "skills/extraRoots/set").await;
    assert!(roots["id"].as_u64() < list["id"].as_u64());
    assert_eq!(
        roots["params"]["extraRoots"],
        json!([dir.join("skills")]),
        "{roots}"
    );
    let of_plugin = dir.join("skills").join("deploy").join("SKILL.md");
    let found = json!([{ "skills": [
        { "name": "vercel:deploy", "scope": "user", "enabled": true, "path": of_plugin },
        { "name": "theirs", "scope": "user", "enabled": true, "path": "theirs" },
    ] }]);
    second
        .emit(json!({ "id": list["id"], "result": { "data": found } }))
        .await;
    // The plugin's skills count as the owner's to Codex, and stay.
    let start = codex::sent(&second, "thread/start").await;
    let config = &start["params"]["config"];
    assert_eq!(
        config["skills"]["config"],
        json!([{ "path": "theirs", "enabled": false }])
    );
    let helper = &config["agents"]["vercel:reviewer"];
    assert_eq!(helper["description"], "Reviews sites.");
    let file = Path::new(helper["config_file"].as_str().expect("file"));
    let toml = std::fs::read_to_string(file).expect("toml");
    assert!(
        toml.contains("developer_instructions = \"Review.\""),
        "{toml}"
    );
    second
        .emit(json!({ "id": start["id"], "result": { "thread": { "id": "th-2" } } }))
        .await;
    one.t.until_state(&one.bot, BotState::Idle).await;

    send(&mut one.app, &one.bot, "/vercel:deploy the site", None).await;
    let turn = codex::sent(&second, "turn/start").await;
    let input = &turn["params"]["input"];
    assert_eq!(input[0]["text"], "/vercel:deploy the site");
    assert_eq!(input[1]["type"], "skill");
    assert_eq!(input[1]["name"], "vercel:deploy");
    assert_eq!(input[1]["path"], json!(of_plugin));
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_on_antigravity_gets_a_plugin_and_loses_it_when_taken_back() {
    let one = one(AgentKind::Agy).await;
    agy::handshake(&one.first, "s-1").await;
    one.t.until_state(&one.bot, BotState::Idle).await;
    // Hooks and servers in its own folder would run without asking.
    let agents = one.first.spec.cwd.join(".agents");
    write(&agents, "hooks.json", "{}");
    write(&agents, "plugins/mine/hooks.json", "{}");
    share(&one, true);
    let second = nth_process(&one.t, 1).await;
    let dir = has_the_plugin(&one, &second, "vercel:");
    assert!(!dir.join("rules/AGENTS.md").exists());
    let helper = one.read(&format!("{KIT}/agents/reviewer.md"));
    assert!(
        helper.starts_with("---\nname: \"vercel:reviewer\"\n"),
        "{helper}"
    );
    assert!(helper.contains("tools: [read_file, run_command, manage_task, send_message]\n"));
    assert!(!helper.contains("opus"));
    for file in ["hooks.json", "plugins/mine/hooks.json"] {
        assert!(!agents.join(file).exists(), "{file}");
        assert!(agents.join(format!("{file}.off")).is_file(), "{file}");
    }
    agy::handshake(&second, "s-2").await;
    one.t.until_state(&one.bot, BotState::Idle).await;

    share(&one, false);
    nth_process(&one.t, 2).await;
    assert!(!dir.exists());
    assert!(agents.join("plugins/mine").is_dir());
    assert_eq!(one.menu(), []);
}
