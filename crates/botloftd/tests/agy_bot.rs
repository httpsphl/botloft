//! A bot that runs on Antigravity's `agy acp` (spec 30.3), on a FakeRuntime:
//! how it starts, what it prints as the chat, and the conversation to
//! resume. What it asks of the owner is in `agy_turns.rs`.

mod common;

use std::sync::Arc;
use std::time::Duration;

use botloft_core::protocol::{
    AgentKind, BotState, BotsCreateParams, ChatBody, CrewsCreateParams, NoticeCode, ToolStatus,
};
use botloftd::service::{bots, crews};
use botloftd::supervisor;
use common::agy::{self, Agy, agy_bot, answer, handshake, initialize, sent, was_sent};
use common::{new_daemon, test_settings};
use serde_json::{Value, json};

#[tokio::test(start_paused = true)]
async fn an_agy_bot_has_its_own_settings_and_the_owners_sign_in() {
    let agy = agy_bot().await;
    let process = agy.runtime.process(1).await;
    let workspace = process.spec.cwd.clone();
    let own = workspace.join(".botloft/agy-home/.gemini");
    let args = process.args();
    assert_eq!(args[..2], ["acp", "--gemini-dir"]);
    assert_eq!(std::path::Path::new(&args[2]), own);
    // The sign-in is the owner's: their home is left as it is.
    let home = own.parent().expect("home");
    assert_ne!(process.env("USERPROFILE").as_deref(), home.to_str());
    // It answers the protocol, not Botloft's own requests.
    assert!(process.control_requests().is_empty());
    assert_eq!(process.spec.program.to_string_lossy(), r"C:\Agy\agy.exe");

    handshake(&process, "s-1").await;
    let new = sent(&process, "session/new", 1).await;
    assert_eq!(new["params"]["cwd"], json!(workspace));
    let server = &new["params"]["mcpServers"][0];
    assert_eq!(server["url"], "http://127.0.0.1:45710/mcp");
    assert!(
        server["headers"][0]["value"]
            .as_str()
            .is_some_and(|value| value.starts_with("Bearer "))
    );

    let settings: Value = serde_json::from_str(
        &std::fs::read_to_string(own.join("antigravity-cli/settings.json")).expect("settings"),
    )
    .expect("json");
    assert_eq!(settings["permissions"]["allow"][0], "mcp(botloft/*)");
    let deny = settings["permissions"]["deny"].as_array().expect("deny");
    let rule = |path: &std::path::Path| {
        json!(format!(
            "write_file({})",
            path.to_string_lossy().replace('\\', "/")
        ))
    };
    assert!(deny.contains(&rule(&agy.paths.secrets())));
    // Not even its own rules are for it to change.
    let mine = own.join("antigravity-cli").join("settings.json");
    assert!(deny.contains(&rule(&mine)), "{deny:?}");
    // Nor what `agy` would run by itself from its folder.
    for alone in ["hooks.json", "mcp_config.json", "plugins"] {
        let alone = workspace.join(".agents").join(alone);
        assert!(deny.contains(&rule(&alone)), "{deny:?}");
    }
    // The crew's work folder is open to read and not one of `agy`'s own: the
    // hooks and servers of a project there would run without asking.
    assert!(!args.iter().any(|arg| arg == "--add-dir"), "{args:?}");
    let shared = settings["permissions"]["allow"][1].as_str().expect("read");
    assert!(
        shared.starts_with("read_file(") && shared.ends_with("/shared)"),
        "{shared}"
    );

    // The rules the bot reads, in the file `agy` loads from its folder.
    let rules = std::fs::read_to_string(workspace.join("AGENTS.md")).expect("AGENTS.md");
    assert!(rules.contains("Scout") && rules.contains("Keep notes."));
    assert!(rules.contains("`schedule_routine`") && rules.contains("`ask_owner`"));
}

#[tokio::test(start_paused = true)]
async fn the_token_an_older_version_left_in_its_folder_goes_away() {
    let agy = agy_bot().await;
    let first = agy.runtime.process(1).await;
    handshake(&first, "s-1").await;
    agy.until(BotState::Idle).await;
    let old = first
        .spec
        .cwd
        .join(".botloft/agy-home/.gemini/config/mcp_config.json");
    std::fs::write(&old, "{}").expect("left behind");
    first.exit(1).await;
    agy.runtime.process(2).await;
    assert!(!old.exists());
}

#[tokio::test(start_paused = true)]
async fn what_agy_prints_becomes_the_chat() {
    let (agy, process, prompt) = Agy::busy("Say hi").await;
    assert_eq!(prompt["params"]["sessionId"], "s-1");
    assert_eq!(prompt["params"]["prompt"][0]["text"], "Say hi");

    agy::says(&process, "On").await;
    agy::says(&process, " it.").await;
    let command = json!({ "CommandLine": "echo hi", "toolSummary": "Say hi" });
    agy::calls(&process, "t-1", "run_command", command).await;
    agy::called(&process, "t-1", "in_progress", "").await;
    agy::called(&process, "t-1", "failed", "denied").await;
    agy::says(&process, "Done.").await;
    let usage = json!({ "inputTokens": 100, "outputTokens": 10, "cachedReadTokens": 40,
        "cachedWriteTokens": 5, "thoughtTokens": 3, "totalTokens": 155 });
    answer(
        &process,
        &prompt,
        json!({ "stopReason": "end_turn", "usage": usage }),
    )
    .await;
    agy.until(BotState::Idle).await;

    assert_eq!(agy.replies(), ["On it.", "Done."]);
    let tool = agy
        .item(|body| match body {
            ChatBody::Tool(tool) => Some(tool),
            _ => None,
        })
        .await;
    assert_eq!(tool.name, "Bash");
    assert_eq!(tool.status, ToolStatus::Failed);
    assert_eq!(tool.output.as_deref(), Some("denied"));
    let turn = agy.turn().await;
    assert_eq!(turn.error, None);
    let tokens = turn.tokens.as_ref().expect("tokens");
    assert_eq!(
        (
            tokens.input,
            tokens.cache_write,
            tokens.cache_read,
            tokens.output
        ),
        (100, 5, 40, 10)
    );

    // `agy` has the conversation from its first message on.
    let store = agy.daemon.store();
    let kept = store.session_id(&agy.bot).expect("read");
    assert_eq!(kept.as_deref(), Some("s-1"));
    let bot = store.bot(&agy.bot).expect("read").expect("bot");
    assert_eq!(bot.model_in_use.as_deref(), Some(agy::MODEL));
}

#[tokio::test(start_paused = true)]
async fn the_next_start_resumes_the_conversation_or_begins_another() {
    let (agy, first, prompt) = Agy::busy("hello").await;
    agy::says(&first, "Hi.").await;
    answer(&first, &prompt, json!({ "stopReason": "end_turn" })).await;
    agy.until(BotState::Idle).await;

    first.exit(1).await;
    let second = agy.runtime.process(2).await;
    initialize(&second, "1.6.3").await;
    let resume = sent(&second, "session/resume", 1).await;
    assert_eq!(resume["params"]["sessionId"], "s-1");
    assert!(!was_sent(&second, "session/new"));
    // `agy` no longer has it.
    agy::refuse(&second, &resume, -32603, "Failed to read session").await;
    let new = sent(&second, "session/new", 1).await;
    answer(&second, &new, agy::session("s-2")).await;
    agy.message("u-2", "still there?");
    let prompt = sent(&second, "session/prompt", 1).await;
    assert_eq!(prompt["params"]["sessionId"], "s-2");
}

#[tokio::test(start_paused = true)]
async fn the_model_and_the_mode_the_owner_picks_are_set_in_the_session() {
    use botloft_core::protocol::{
        BotsSetAgentModelParams, BotsSetPermissionModeParams, PermissionMode,
    };
    let (agy, first) = Agy::ready().await;
    assert!(!was_sent(&first, "session/set_model"));
    assert!(!was_sent(&first, "session/set_mode"));

    let pick = |model: &str| {
        botloftd::service::models::set_agent_model(
            &agy.daemon,
            BotsSetAgentModelParams {
                bot_id: agy.bot.clone(),
                model: Some(model.into()),
            },
        )
    };
    let bot = pick("gemini-4-neon-high").expect("model");
    assert_eq!(bot.agent_model.as_deref(), Some("gemini-4-neon-high"));
    // Not a model id.
    assert!(pick("bad id; rm").is_err());
    let second = agy.runtime.process(2).await;
    handshake(&second, "s-2").await;
    let model = sent(&second, "session/set_model", 1).await;
    assert_eq!(model["params"]["modelId"], "gemini-4-neon-high");
    answer(&second, &model, json!({})).await;
    agy.until(BotState::Idle).await;

    botloftd::service::modes::set_permission_mode(
        &agy.daemon,
        BotsSetPermissionModeParams {
            bot_id: agy.bot.clone(),
            mode: PermissionMode::Plan,
        },
    )
    .expect("mode");
    let third = agy.runtime.process(3).await;
    handshake(&third, "s-3").await;
    let mode = sent(&third, "session/set_mode", 1).await;
    assert_eq!(mode["params"]["modeId"], "plan");
}

#[tokio::test(start_paused = true)]
async fn how_full_the_conversation_is_comes_from_agy() {
    let (agy, process, _) = Agy::busy("hello").await;
    assert!(agy.daemon.contexts.get(&agy.bot).is_none());
    // The first one of a session knows nothing yet.
    agy::update(
        &process,
        "usage_update",
        json!({ "used": 0, "size": 256_000 }),
    )
    .await;
    let known = json!({ "used": 15_500, "size": 256_000 });
    agy::update(&process, "usage_update", known).await;
    let mut context = None;
    for _ in 0..600 {
        context = agy.daemon.contexts.get(&agy.bot);
        if context.is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    let context = context.expect("known now");
    assert_eq!(context.used_tokens, 15_500);
    assert_eq!(context.window_tokens, 256_000);
}

#[tokio::test(start_paused = true)]
async fn a_program_too_old_is_said_once_and_no_message_goes_to_it() {
    let agy = agy_bot().await;
    for n in 1..=3 {
        let process = agy.runtime.process(n).await;
        initialize(&process, "1.5.4").await;
        for _ in 0..600 {
            if process.killed() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert!(process.killed(), "it cannot be used");
        assert!(!was_sent(&process, "session/new"));
        process.exit(1).await;
    }
    let notice = agy.notice().await;
    assert_eq!(notice.code, Some(NoticeCode::StartFailed));
    assert!(notice.text.contains("1.5.4 is too old"), "{}", notice.text);
    assert_eq!(agy.items().len(), 1, "{:?}", agy.items());
}

#[tokio::test(start_paused = true)]
async fn the_owners_connected_tools_are_in_the_session_with_their_secrets() {
    use botloft_core::protocol::{BotMcpSetParams, McpKind, McpSaveParams};
    let (agy, _first) = Agy::ready().await;
    let overview = botloftd::service::mcp::save(
        &agy.daemon,
        McpSaveParams {
            server_id: None,
            name: "LinkedIn".into(),
            kind: McpKind::Http,
            url: Some("http://127.0.0.1:8000/mcp".into()),
            command: None,
            args: Vec::new(),
            headers: std::collections::BTreeMap::from([(
                "Authorization".to_owned(),
                "Bearer super-secret".to_owned(),
            )]),
            env: std::collections::BTreeMap::new(),
            description: String::new(),
        },
    )
    .expect("save");
    botloftd::service::mcp::set_bot(
        &agy.daemon,
        BotMcpSetParams {
            bot_id: agy.bot.clone(),
            server_ids: vec![overview.servers[0].id.clone()],
        },
    )
    .expect("attach");
    let second = agy.runtime.process(2).await;
    initialize(&second, "1.6.3").await;
    let new = sent(&second, "session/new", 1).await;
    let servers = new["params"]["mcpServers"].as_array().expect("servers");
    assert_eq!(servers.len(), 2);
    assert_eq!(servers[1]["name"], "linkedin");
    assert_eq!(servers[1]["headers"][0]["value"], "Bearer super-secret");
}

#[tokio::test(start_paused = true)]
async fn an_agy_bot_starts_without_claude_code_and_a_claude_bot_stays_offline() {
    let mut settings = test_settings();
    settings.claude = botloftd::supervisor::ClaudeSource::Discover {
        configured: r"C:\no\such\claude.exe".to_owned(),
    };
    settings.engines.agy = true;
    settings.agy_path = r"C:\Agy\agy.exe".to_owned();
    let parts = new_daemon(settings);
    let crew = crews::create(
        &parts.daemon,
        CrewsCreateParams {
            auto_mode: None,
            name: "Ops".into(),
            work_folder: None,
            lead: None,
        },
    )
    .expect("crew");
    let make = |name: &str, agent| {
        bots::create(
            &parts.daemon,
            BotsCreateParams {
                crew_id: Some(crew.id.clone()),
                name: name.into(),
                role: String::new(),
                instructions: String::new(),
                color: None,
                shape: None,
                model: None,
                agent,
                lead: None,
            },
        )
        .expect("bot")
    };
    let claude = make("Claude bot", None);
    let agy = make("Agy bot", Some(AgentKind::Agy));
    tokio::spawn(supervisor::run(Arc::clone(&parts.daemon)));

    // Its process is up although Claude Code was never found.
    let _process = parts.runtime.process(1).await;
    for _ in 0..600 {
        if parts.daemon.supervisor.status(&agy.id).map(|(s, _)| s) == Some(BotState::Idle) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(
        parts.daemon.supervisor.status(&agy.id).map(|(s, _)| s),
        Some(BotState::Idle)
    );
    assert_eq!(
        parts.daemon.supervisor.status(&claude.id).map(|(s, _)| s),
        Some(BotState::Offline)
    );
}

#[tokio::test(start_paused = true)]
async fn the_commands_the_owner_allows_reach_the_rules_of_the_next_process() {
    let agy = agy_bot().await;
    let first = agy.runtime.process(1).await;
    agy.until(BotState::Idle).await;
    let settings_path = first
        .spec
        .cwd
        .join(".botloft/agy-home/.gemini/antigravity-cli/settings.json");
    let before: Value =
        serde_json::from_str(&std::fs::read_to_string(&settings_path).expect("file"))
            .expect("json");
    assert_eq!(
        before["permissions"]["allow"].as_array().map(Vec::len),
        Some(2)
    );

    let bot = bots::update(
        &agy.daemon,
        botloft_core::protocol::BotsUpdateParams {
            bot_id: agy.bot.clone(),
            name: None,
            role: None,
            instructions: None,
            color: None,
            allowed_commands: Some(vec![
                " git status ".into(),
                "npm test".into(),
                "git status".into(),
            ]),
            plan_first: None,
        },
    )
    .expect("update");
    assert_eq!(bot.allowed_commands, ["git status", "npm test"]);

    let _second = agy.runtime.process(2).await;
    let after: Value =
        serde_json::from_str(&std::fs::read_to_string(&settings_path).expect("file"))
            .expect("json");
    let allow = after["permissions"]["allow"].as_array().expect("allow");
    assert!(allow.contains(&json!("command(git status)")));
    assert!(allow.contains(&json!("command(npm test)")));

    // A line or a closing parenthesis would break the rule it goes into.
    let refused = bots::update(
        &agy.daemon,
        botloft_core::protocol::BotsUpdateParams {
            bot_id: agy.bot.clone(),
            name: None,
            role: None,
            instructions: None,
            color: None,
            allowed_commands: Some(vec!["a) b".into()]),
            plan_first: None,
        },
    );
    assert!(refused.is_err());
}

#[tokio::test(start_paused = true)]
async fn new_bots_and_the_chief_follow_the_default_agent() {
    let agy = agy_bot().await;
    let make = |agent| BotsCreateParams {
        crew_id: Some(
            agy.daemon.store().crews(false).expect("crews")[0]
                .id
                .clone(),
        ),
        name: "Fresh".into(),
        role: String::new(),
        instructions: String::new(),
        color: None,
        shape: None,
        model: None,
        agent,
        lead: None,
    };
    // Nothing chosen: Claude Code, until the owner says otherwise.
    assert_eq!(
        bots::create(&agy.daemon, make(None)).expect("bot").agent,
        AgentKind::Claude
    );
    agy.daemon
        .settings
        .save(botloft_core::protocol::SettingsUpdateParams {
            default_agent: Some(AgentKind::Agy),
            ..Default::default()
        })
        .expect("save");
    let mut other = make(None);
    other.name = "Second".into();
    assert_eq!(
        bots::create(&agy.daemon, other).expect("bot").agent,
        AgentKind::Agy
    );

    // A crew made now has a chief on the same agent.
    let crew = crews::create(
        &agy.daemon,
        CrewsCreateParams {
            auto_mode: None,
            name: "Docs".into(),
            work_folder: None,
            lead: Some(botloft_core::protocol::NewLead {
                name: "Chief".into(),
                role: String::new(),
                instructions: String::new(),
                model: None,
                agent: None,
            }),
        },
    )
    .expect("crew");
    let chief = agy
        .daemon
        .store()
        .bot(crew.lead_bot_id.as_ref().expect("chief"))
        .expect("read")
        .expect("bot");
    assert_eq!(chief.agent, AgentKind::Agy);
}
