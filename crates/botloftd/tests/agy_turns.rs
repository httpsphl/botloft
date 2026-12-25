//! What a bot on Antigravity asks of the owner and how its turns end
//! (spec 30.3), on a FakeRuntime: approvals, the stop, the compaction, its
//! list of steps, a limit, and a sign-in that is gone.

mod common;

use std::time::Duration;

use botloft_core::ids::ConversationId;
use botloft_core::protocol::{
    AccountUsage, AgentKind, AgentUsage, ApprovalItem, ApprovalsAnswerParams,
    BotConversationParams, BotState, BotsSetPermissionModeParams, ChatBody, NoticeCode,
    PermissionMode, TodoState, UsageWindow,
};
use botloftd::runtime::fake::FakeProcess;
use botloftd::service::crews;
use common::agy::{self, Agy, answer, answer_to, refuse, says, sent, was_sent};
use serde_json::{Value, json};

fn here(agy: &Agy) -> BotConversationParams {
    BotConversationParams {
        bot_id: agy.bot.clone(),
        conversation_id: None,
    }
}

fn owner(agy: &Agy, approval: &ApprovalItem, allow: bool) {
    botloftd::approvals::answer(
        &agy.daemon,
        ApprovalsAnswerParams {
            approval_id: approval.approval_id.clone(),
            allow,
            note: None,
            input: None,
            always: None,
            once: None,
        },
    )
    .expect("answered");
}

/// What Botloft chose for the request `id`.
async fn chosen(process: &FakeProcess, id: &str) -> Value {
    answer_to(process, id).await["result"]["outcome"]["optionId"].clone()
}

#[tokio::test(start_paused = true)]
async fn a_command_waits_for_the_owner_who_allows_or_denies_it() {
    let (agy, process, _) = Agy::busy("list").await;
    let command = json!({ "CommandLine": "npm test", "toolSummary": "Run the tests" });
    agy::calls(&process, "t-1", "run_command", command.clone()).await;
    agy::asks(&process, "1", "t-1", "run_command", command).await;
    let shown = agy.card().await;
    assert_eq!(shown.tool_name, "Bash");
    assert!(shown.input.contains("npm test"));
    let answered = |id: &str| process.input_lines().iter().any(|line| line["id"] == id);
    assert!(!answered("1"), "the owner has not answered");
    owner(&agy, &shown, true);
    assert_eq!(chosen(&process, "1").await, "allow");

    let file = json!({ "Path": r"C:\work\b.txt", "Content": "b", "Overwrite": false });
    agy::calls(&process, "t-2", "write_file", file.clone()).await;
    agy::asks(&process, "2", "t-2", "write_file", file).await;
    let second = agy.card().await;
    assert_eq!(second.tool_name, "Write");
    owner(&agy, &second, false);
    assert_eq!(chosen(&process, "2").await, "deny");
}

#[tokio::test(start_paused = true)]
async fn what_botloft_decides_is_not_asked() {
    // Another crew's folder, in a file and in a command.
    let agy = agy::agy_bot().await;
    let other = crews::create(&agy.daemon, agy::crew("Other")).expect("crew");
    let process = agy.runtime.process(1).await;
    agy::handshake(&process, "s-1").await;
    let theirs = agy.daemon.paths.crew_dir(&other.slug).join("notes.txt");
    let path = theirs.to_string_lossy().into_owned();
    agy::asks(&process, "1", "t-1", "read_file", json!({ "Path": path })).await;
    assert_eq!(chosen(&process, "1").await, "deny");
    let command = json!({ "CommandLine": format!("type {path}") });
    agy::asks(&process, "2", "t-2", "run_command", command).await;
    assert_eq!(chosen(&process, "2").await, "deny");
    // Its own settings.
    let own = process
        .spec
        .cwd
        .join(".botloft/agy-home/.gemini/antigravity-cli/settings.json");
    let mine = json!({ "Path": own.to_string_lossy(), "Content": "{}" });
    agy::asks(&process, "3", "t-3", "write_file", mine).await;
    assert_eq!(chosen(&process, "3").await, "deny");
    // The crew's tools are Botloft's, which checks them itself.
    let ask = json!({ "to": "writer", "body": "hi" });
    agy::asks(&process, "4", "t-4", "mcp_botloft_send_message", ask).await;
    assert_eq!(chosen(&process, "4").await, "allow");
    let cards = agy.items();
    assert!(
        !cards
            .iter()
            .any(|body| matches!(body, ChatBody::Approval(_))),
        "{cards:?}"
    );

    // What Botloft does not offer is refused, so that `agy` goes on.
    process
        .emit(json!({ "jsonrpc": "2.0", "id": "5", "method": "elicitation/create", "params": {} }))
        .await;
    assert_eq!(
        answer_to(&process, "5").await["result"]["action"],
        "decline"
    );
    process
        .emit(json!({ "jsonrpc": "2.0", "id": "6", "method": "fs/read_text_file", "params": {} }))
        .await;
    assert!(answer_to(&process, "6").await["error"].is_object());
}

#[tokio::test(start_paused = true)]
async fn a_bot_with_full_access_asks_for_nothing_but_fences_hold() {
    let (agy, _first) = Agy::ready().await;
    botloftd::service::modes::set_permission_mode(
        &agy.daemon,
        BotsSetPermissionModeParams {
            bot_id: agy.bot.clone(),
            mode: PermissionMode::BypassPermissions,
        },
    )
    .expect("mode");
    let process = agy.runtime.process(2).await;
    agy::handshake(&process, "s-1").await;
    let command = json!({ "CommandLine": "npm test" });
    agy::asks(&process, "1", "t-1", "run_command", command).await;
    assert_eq!(chosen(&process, "1").await, "allow");
    let secrets = agy.paths.secrets().join("key");
    let secret = json!({ "Path": secrets.to_string_lossy() });
    agy::asks(&process, "2", "t-2", "read_file", secret).await;
    assert_eq!(chosen(&process, "2").await, "deny");
}

#[tokio::test(start_paused = true)]
async fn a_bot_that_accepts_edits_makes_them_in_the_work_folder_too() {
    let (agy, _first) = Agy::ready().await;
    botloftd::service::modes::set_permission_mode(
        &agy.daemon,
        BotsSetPermissionModeParams {
            bot_id: agy.bot.clone(),
            mode: PermissionMode::AcceptEdits,
        },
    )
    .expect("mode");
    let process = agy.runtime.process(2).await;
    agy::handshake(&process, "s-1").await;
    // The crew's folder is beside the bot's own.
    let shared = process.spec.cwd.with_file_name("shared");
    assert!(shared.is_dir());
    let write = |file: &str| {
        let file = shared.join(file);
        json!({ "Path": file.to_string_lossy(), "Content": "a", "Overwrite": false })
    };
    agy::asks(&process, "1", "t-1", "write_file", write("a.txt")).await;
    assert_eq!(chosen(&process, "1").await, "allow");
    // What git would run is still for the owner, and so is a command.
    let hook = write(".git/hooks/pre-commit");
    agy::calls(&process, "t-2", "write_file", hook.clone()).await;
    agy::asks(&process, "2", "t-2", "write_file", hook).await;
    let card = agy.card().await;
    assert_eq!(card.tool_name, "Write");
    owner(&agy, &card, false);
    assert_eq!(chosen(&process, "2").await, "deny");
}

#[tokio::test(start_paused = true)]
async fn the_owner_stops_a_turn_and_the_bot_goes_on_with_the_next() {
    let (agy, process, prompt) = Agy::busy("count to a million").await;
    says(&process, "One, two").await;
    let command = json!({ "CommandLine": "seq 1000000" });
    agy::calls(&process, "t-1", "run_command", command).await;
    botloftd::service::interrupt::interrupt(&agy.daemon, here(&agy)).expect("stopped");
    let cancel = sent(&process, "session/cancel", 1).await;
    assert_eq!(cancel["params"]["sessionId"], "s-1");
    answer(&process, &prompt, json!({ "stopReason": "cancelled" })).await;
    let turn = agy.turn().await;
    assert!(turn.stopped, "{turn:?}");
    assert_eq!(turn.error, None);
    assert_eq!(agy.replies(), ["One, two"]);
    agy.until(BotState::Idle).await;
    assert!(!process.killed());

    agy.message("u-2", "thanks");
    let next = sent(&process, "session/prompt", 2).await;
    assert_eq!(next["params"]["prompt"][0]["text"], "thanks");
}

#[tokio::test(start_paused = true)]
async fn the_owner_can_compact_the_conversation() {
    let (agy, process) = Agy::ready().await;
    botloftd::context::compact(&agy.daemon, here(&agy)).expect("compact");
    let prompt = sent(&process, "session/prompt", 1).await;
    assert_eq!(prompt["params"]["prompt"][0]["text"], "/compact");
    // The size it tells is the one before.
    let before = json!({ "used": 90_000, "size": 256_000 });
    agy::update(&process, "usage_update", before).await;
    let usage = json!({ "inputTokens": 5, "outputTokens": 5 });
    answer(
        &process,
        &prompt,
        json!({ "stopReason": "end_turn", "usage": usage }),
    )
    .await;
    assert_eq!(agy.notice().await.code, Some(NoticeCode::Compacted));
    agy.until(BotState::Idle).await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    let items = agy.items();
    assert_eq!(items.len(), 1, "no turn and no reply: {items:?}");
    assert!(agy.daemon.contexts.get(&agy.bot).is_none());
}

#[tokio::test(start_paused = true)]
async fn a_compaction_that_did_nothing_says_why() {
    let (agy, process) = Agy::ready().await;
    botloftd::context::compact(&agy.daemon, here(&agy)).expect("compact");
    let prompt = sent(&process, "session/prompt", 1).await;
    says(&process, "There is nothing to compact yet.").await;
    answer(&process, &prompt, json!({ "stopReason": "end_turn" })).await;
    let notice = agy.notice().await;
    assert_eq!(notice.code, Some(NoticeCode::CompactFailed));
    assert_eq!(notice.text, "There is nothing to compact yet.");
    assert!(agy.replies().is_empty());
}

#[tokio::test(start_paused = true)]
async fn its_steps_are_the_checklist_and_its_plan_is_a_reply() {
    let (agy, process, prompt) = Agy::busy("plan it").await;
    let steps = json!({ "steps": [
        { "status": "done", "title": "Read" }, { "status": "in_progress", "title": "Write" }] });
    agy::calls(&process, "t-1", "update_steps", steps).await;
    agy::called(&process, "t-1", "completed", "ok").await;
    let plan = json!({ "Path": "C:/x/implementation_plan.md", "Content": "## The plan",
        "ArtifactMetadata": { "RequestFeedback": true } });
    agy::calls(&process, "t-2", "write_file", plan).await;
    agy::called(&process, "t-2", "completed", "written").await;
    says(&process, "Shall I go on?").await;
    // The chat holds all of it before the turn ends.
    for _ in 0..600 {
        if !agy.replies().is_empty() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    let todos = agy.daemon.todos.get(&agy.bot);
    let shown: Vec<(&str, TodoState)> = todos
        .iter()
        .map(|todo| (todo.subject.as_str(), todo.state))
        .collect();
    assert_eq!(
        shown,
        [
            ("Read", TodoState::Completed),
            ("Write", TodoState::InProgress)
        ]
    );
    answer(&process, &prompt, json!({ "stopReason": "end_turn" })).await;
    agy.turn().await;
    assert_eq!(agy.replies(), ["## The plan", "Shall I go on?"]);
}

#[tokio::test(start_paused = true)]
async fn a_turn_that_fails_says_why() {
    let (agy, process, prompt) = Agy::busy("hello").await;
    refuse(&process, &prompt, -32603, "model overloaded").await;
    let turn = agy.turn().await;
    assert_eq!(turn.error.as_deref(), Some("model overloaded"));
    agy.until(BotState::Idle).await;
}

/// How `agy` 1.6.3 tells what Google's service refused: as text of the reply,
/// in a turn that ends like any other but has no `usage`.
async fn google_refuses(process: &FakeProcess, prompt: &Value, why: &str) {
    says(process, &format!("\n⚠ {why}\n")).await;
    answer(process, prompt, json!({ "stopReason": "end_turn" })).await;
}

#[tokio::test(start_paused = true)]
async fn what_google_refuses_is_the_turns_error_and_no_reply() {
    let (agy, process, prompt) = Agy::busy("hello").await;
    says(&process, "On it.").await;
    google_refuses(&process, &prompt, "INVALID_ARGUMENT (code 400): a field").await;
    let turn = agy.turn().await;
    assert_eq!(
        turn.error.as_deref(),
        Some("INVALID_ARGUMENT (code 400): a field")
    );
    assert_eq!(agy.replies(), ["On it."]);
    agy.until(BotState::Idle).await;
}

#[tokio::test(start_paused = true)]
async fn a_refusal_with_the_plan_spent_is_the_limit() {
    let (agy, process, prompt) = Agy::busy("hello").await;
    plan_used(&agy, "Gemini");
    google_refuses(&process, &prompt, "RESOURCE_EXHAUSTED (code 429): quota").await;
    assert_eq!(agy.notice().await.code, Some(NoticeCode::EngineLimit));
    agy.until(BotState::RateLimited).await;
    assert!(agy.replies().is_empty());
}

fn plan_used(agy: &Agy, group: &str) {
    let now = agy.daemon.clock.now_ms();
    let resets_at = Some(now + 3_600_000);
    agy.daemon.set_agent_usage(AgentUsage {
        agent: AgentKind::Agy,
        plan: None,
        usage: AccountUsage {
            status: "rejected".into(),
            resets_at,
            windows: vec![UsageWindow {
                name: "five_hour".into(),
                utilization: 1.0,
                resets_at,
                model: Some(group.into()),
            }],
            observed_at: now,
            extra_usage: false,
            from_account: false,
        },
    });
}

#[tokio::test(start_paused = true)]
async fn an_error_with_the_plan_spent_waits_for_it_to_reset() {
    let (agy, process, prompt) = Agy::busy("hello").await;
    plan_used(&agy, "Gemini");
    refuse(&process, &prompt, -32603, "RESOURCE_EXHAUSTED").await;
    assert_eq!(agy.notice().await.code, Some(NoticeCode::EngineLimit));
    agy.until(BotState::RateLimited).await;
    // The cut turn goes on once the limit resets (spec 7.3).
    let note = botloftd::service::resume::NOTE;
    let main = ConversationId::main_of(&agy.bot);
    let waits = agy.daemon.store().unread_note(&main, note);
    assert!(waits.expect("query"));
}

#[tokio::test(start_paused = true)]
async fn the_limit_of_the_other_models_is_no_reason() {
    let (agy, process, prompt) = Agy::busy("hello").await;
    plan_used(&agy, "Claude/GPT");
    refuse(&process, &prompt, -32603, "model overloaded").await;
    let turn = agy.turn().await;
    assert_eq!(turn.error.as_deref(), Some("model overloaded"));
}

#[tokio::test(start_paused = true)]
async fn without_a_sign_in_the_bot_stops_and_says_so() {
    let agy = agy::agy_bot().await;
    let process = agy.runtime.process(1).await;
    agy::initialize(&process, "1.6.3").await;
    let new = sent(&process, "session/new", 1).await;
    refuse(&process, &new, -32000, "Authentication required").await;
    assert_eq!(agy.notice().await.code, Some(NoticeCode::EngineSignedOut));
    agy.until(BotState::AuthError).await;
    assert!(process.killed());
    assert!(!was_sent(&process, "session/prompt"));
}
