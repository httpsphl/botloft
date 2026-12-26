//! The owner's Claude Code plugins in the agents (spec 41): which ones are
//! on in the owner's Claude Code, the copy an agent loads with
//! `--plugin-dir` once given one, and plugins for every agent.

mod common;

use std::path::{Path, PathBuf};

use botloft_core::protocol::{
    BotState, Plugin, PluginSource, PluginsEveryoneParams, PluginsShareParams,
};
use botloftd::plugins;
use common::bots::{ready_bot, two_bots};
use common::plugins::{owner_plugins, write};
use common::supervised::setup;
use serde_json::json;

/// The folders a process was started with `--plugin-dir`.
fn plugin_dirs(args: &[String]) -> Vec<PathBuf> {
    args.iter()
        .enumerate()
        .filter(|(_, arg)| *arg == "--plugin-dir")
        .map(|(at, _)| PathBuf::from(&args[at + 1]))
        .collect()
}

#[tokio::test(start_paused = true)]
async fn a_plugin_given_to_an_agent_is_loaded_from_a_copy_in_its_folder_and_taken_back() {
    let s = setup().await;
    let claude = tempfile::tempdir().expect("claude");
    let vercel = owner_plugins(claude.path());
    s.daemon.plugins.use_root(claude.path().to_path_buf());
    let first = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let workspace = first.spec.cwd.clone();
    assert!(plugin_dirs(&first.args()).is_empty());

    let all = plugins::list(&s.daemon).expect("list");
    let names: Vec<_> = all
        .plugins
        .iter()
        .map(|plugin| plugin.name.as_str())
        .collect();
    assert_eq!(names, ["data", "vercel"]);
    let (data, listed) = (&all.plugins[0], &all.plugins[1]);
    assert_eq!(data.source, PluginSource::ClaudeAi);
    assert_eq!(data.skills, ["data:sql"]);
    assert_eq!(listed.source, PluginSource::ClaudeCode);
    assert_eq!(listed.version.as_deref(), Some("1.0.0"));
    assert_eq!(listed.description, "Ships web apps.");
    assert_eq!(listed.skills, ["vercel:deploy"]);
    assert_eq!(listed.hooks, ["SessionStart"]);
    assert_eq!(listed.mcp_servers, ["vercel"]);
    assert!(listed.bot_ids.is_empty());

    let share = |bots: Vec<_>| PluginsShareParams {
        name: "vercel".into(),
        bot_ids: bots,
    };
    let shared = plugins::share(&s.daemon, share(vec![s.bot.clone()])).expect("share");
    assert_eq!(shared.bot_ids, std::slice::from_ref(&s.bot));
    // It starts again loading the copy in its folder, without the servers.
    let second = s.runtime.process(2).await;
    let copy = workspace.join(".claude/plugins/vercel");
    assert_eq!(plugin_dirs(&second.args()), std::slice::from_ref(&copy));
    assert!(copy.join("skills/deploy/SKILL.md").is_file());
    assert!(copy.join("refs/steps.md").is_file());
    assert!(copy.join("hooks/hooks.json").is_file());
    assert!(!copy.join(".mcp.json").exists());

    // With the owner's plugin gone, Botloft's own copy keeps it.
    std::fs::remove_dir_all(&vercel).expect("gone");
    let kept = plugins::list(&s.daemon).expect("list");
    assert_eq!(kept.plugins[1].name, "vercel");
    assert_eq!(kept.plugins[1].source, PluginSource::Kept);
    assert_eq!(kept.plugins[1].skills, ["vercel:deploy"]);

    // Taken back, the copies go: no agent has it and the original is gone.
    plugins::share(&s.daemon, share(Vec::new())).expect("taken back");
    let third = s.runtime.process(3).await;
    assert!(plugin_dirs(&third.args()).is_empty());
    assert!(!copy.exists());
    assert!(!s.daemon.paths.home.join("plugins/vercel").exists());
    let left = plugins::list(&s.daemon).expect("list").plugins;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].name, "data");

    let unknown = PluginsShareParams {
        name: "off".into(),
        bot_ids: vec![s.bot.clone()],
    };
    assert!(plugins::share(&s.daemon, unknown).is_err());
}

#[tokio::test]
async fn plugins_for_every_agent_reach_the_ones_made_later_and_come_back() {
    let mut c = two_bots().await;
    let claude = tempfile::tempdir().expect("claude");
    owner_plugins(claude.path());
    c.t.daemon.plugins.use_root(claude.path().to_path_buf());
    let bots = c.app.call("bots.list", json!({})).await.expect("bots");
    let lead = bots[0]["id"].clone();
    c.app
        .call(
            "plugins.share",
            json!({ "name": "vercel", "botIds": [lead] }),
        )
        .await
        .expect("share");
    c.app
        .call("plugins.everyone", json!({ "name": "data", "on": true }))
        .await
        .expect("data");
    // The writer starts again loading it.
    let writer = &bots[1];
    let old = c.writer_process.env("BOTLOFT_BOT_TOKEN");
    let fresh = loop {
        let process = c.t.process_of(writer).await;
        if process.env("BOTLOFT_BOT_TOKEN") != old {
            break process;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    };
    let loaded = plugin_dirs(&fresh.args());
    assert_eq!(loaded.len(), 1, "{loaded:?}");
    assert!(loaded[0].ends_with(".claude/plugins/data"), "{loaded:?}");

    let listed = c
        .app
        .call("plugins.everyone", json!({ "on": true }))
        .await
        .expect("all");
    assert_eq!(listed["everyone"], true);
    let (newcomer, _, _) = ready_bot(&c.t, &mut c.app, &c.crew, "Reviewer").await;
    let listed = c.app.call("plugins.list", json!(null)).await.expect("list");
    for plugin in listed["plugins"].as_array().expect("plugins") {
        let ids = plugin["botIds"].as_array().expect("ids");
        assert_eq!(ids.len(), 3, "{plugin}");
        assert!(ids.contains(&newcomer["id"]), "{plugin}");
    }
    let process = c.t.process_of(&newcomer).await;
    assert_eq!(plugin_dirs(&process.args()).len(), 2);

    // Taken back, each agent keeps what was chosen for it.
    let listed = c
        .app
        .call("plugins.everyone", json!({ "on": false }))
        .await
        .expect("off");
    let all = listed["plugins"].as_array().expect("plugins");
    assert_eq!(all[0]["name"], "data");
    assert_eq!(all[0]["everyone"], true);
    assert_eq!(all[0]["botIds"].as_array().expect("ids").len(), 3);
    assert_eq!(all[1]["name"], "vercel");
    assert_eq!(all[1]["botIds"], json!([lead]));
    assert!(
        c.app
            .call("plugins.everyone", json!({ "name": "unknown", "on": true }))
            .await
            .is_err()
    );
}

/// A file of 101 MB, more than a copy may hold, that takes no time to write.
fn big(file: &Path) {
    std::fs::create_dir_all(file.parent().expect("folder")).expect("folder");
    let file = std::fs::File::create(file).expect("file");
    file.set_len(101 * 1024 * 1024).expect("size");
}

#[tokio::test(start_paused = true)]
async fn a_plugin_too_big_goes_without_its_packages_or_to_no_agent() {
    let s = setup().await;
    let claude = tempfile::tempdir().expect("claude");
    let vercel = owner_plugins(claude.path());
    big(&vercel.join("node_modules/dep/data.bin"));
    let data = claude.path().join("plugins/synced/account-1/data~g2");
    big(&data.join("assets/film.mp4"));
    s.daemon.plugins.use_root(claude.path().to_path_buf());
    let first = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    let of = |plugins: Vec<Plugin>, name: &str| {
        let found = plugins.into_iter().find(|plugin| plugin.name == name);
        found.expect("listed")
    };

    let all = PluginsEveryoneParams {
        name: None,
        on: true,
    };
    let listed = plugins::everyone(&s.daemon, all).expect("all").plugins;
    let (light, none) = (of(listed.clone(), "vercel"), of(listed, "data"));
    assert!(light.without_packages && !light.too_big);
    assert_eq!(light.bot_ids, std::slice::from_ref(&s.bot));
    // Still said, so the app can tell what stays out.
    assert_eq!(light.hooks, ["SessionStart"]);
    assert!(none.too_big && !none.without_packages && none.bot_ids.is_empty());

    let second = s.runtime.process(2).await;
    let copy = first.spec.cwd.join(".claude/plugins/vercel");
    assert_eq!(plugin_dirs(&second.args()), std::slice::from_ref(&copy));
    assert!(copy.join("skills/deploy/SKILL.md").is_file());
    assert!(copy.join("refs/steps.md").is_file());
    for gone in ["node_modules", "hooks/hooks.json", ".mcp.json"] {
        assert!(!copy.join(gone).exists(), "{gone}");
    }

    // With the owner's plugin gone, the copy kept still says so.
    std::fs::remove_dir_all(&vercel).expect("gone");
    let share = |name: &str| PluginsShareParams {
        name: name.into(),
        bot_ids: vec![s.bot.clone()],
    };
    plugins::share(&s.daemon, share("vercel")).expect("kept");
    let kept = of(plugins::list(&s.daemon).expect("list").plugins, "vercel");
    assert_eq!(kept.source, PluginSource::Kept);
    assert!(kept.without_packages && kept.hooks.is_empty());

    let refused = plugins::share(&s.daemon, share("data")).expect_err("too big");
    assert!(refused.to_string().contains("too big"), "{refused}");
    let one = PluginsEveryoneParams {
        name: Some("data".into()),
        on: true,
    };
    assert!(plugins::everyone(&s.daemon, one).is_err());
    let back = PluginsShareParams {
        name: "data".into(),
        bot_ids: Vec::new(),
    };
    assert!(plugins::share(&s.daemon, back).expect("taken back").too_big);
}

#[tokio::test(start_paused = true)]
async fn a_mod_goes_to_no_agent() {
    let s = setup().await;
    let claude = tempfile::tempdir().expect("claude");
    let vercel = owner_plugins(claude.path());
    let both = r#"{"modules":["./mod.ts"],"hooks":{"SessionStart":[]}}"#;
    write(&vercel, "hooks/hooks.json", both);
    let data = claude.path().join("plugins/synced/account-1/data~g2");
    std::fs::remove_dir_all(data.join("skills")).expect("no skills");
    write(&data, "hooks/hooks.json", r#"{"modules":["./mod.ts"]}"#);
    s.daemon.plugins.use_root(claude.path().to_path_buf());
    let first = s.runtime.process(1).await;
    s.until(BotState::Idle).await;
    // The owner gave it before Botloft held mods back.
    let given = std::slice::from_ref(&s.bot);
    s.daemon
        .store()
        .set_plugin_bots("data", given)
        .expect("old");

    let listed = plugins::list(&s.daemon).expect("list").plugins;
    let (only, some) = (&listed[0], &listed[1]);
    assert!(only.mods && only.only_mods && only.bot_ids.is_empty());
    assert!(some.mods && !some.only_mods);
    let share = |name: &str| PluginsShareParams {
        name: name.into(),
        bot_ids: vec![s.bot.clone()],
    };
    let refused = plugins::share(&s.daemon, share("data")).expect_err("a mod");
    assert!(refused.to_string().contains("only a mod"), "{refused}");

    // With every plugin for every agent, the other goes without its mod.
    let all = PluginsEveryoneParams {
        name: None,
        on: true,
    };
    let listed = plugins::everyone(&s.daemon, all).expect("all").plugins;
    assert!(listed[0].bot_ids.is_empty());
    let second = s.runtime.process(2).await;
    let copy = first.spec.cwd.join(".claude/plugins/vercel");
    assert_eq!(plugin_dirs(&second.args()), std::slice::from_ref(&copy));
    let hooks = std::fs::read_to_string(copy.join("hooks/hooks.json")).expect("hooks");
    assert!(
        hooks.contains("SessionStart") && !hooks.contains("modules"),
        "{hooks}"
    );

    // The copy kept without the owner's plugin still says it had one.
    plugins::share(&s.daemon, share("vercel")).expect("kept");
    std::fs::remove_dir_all(&vercel).expect("gone");
    let listed = plugins::list(&s.daemon).expect("list").plugins;
    assert_eq!(listed[1].source, PluginSource::Kept);
    assert!(listed[1].mods && !listed[1].only_mods);
}
