//! What a bot on Codex does in a turn (spec 30.3.2), on a FakeRuntime: the
//! stop, a refusal and its reason, a patch of several files, its helpers, its
//! questions, its list of steps and what it leaves running. The lines are
//! shaped like those of the real Codex 0.165 (2026-12-23).

mod common;

use std::time::Duration;

use botloft_core::protocol::{
    BackgroundKind, BotConversationParams, BotState, BotsStopTaskParams, ChatBody, NoticeCode,
    QuestionItem, TodoState, ToolItem, ToolStatus, TurnItem,
};
use botloftd::runtime::fake::FakeProcess;
use botloftd::service::interrupt;
use common::codex::{
    Codex, answer_for, answer_of, card, codex_bot, handshake, notify, owner, owner_says, sent,
};
use serde_json::{Value, json};

const TURN: &str = "t-1";

/// The bot at work on a message, its turn named.
async fn at_work() -> (Codex, FakeProcess) {
    let codex = codex_bot().await;
    let process = codex.runtime.process(1).await;
    handshake(&process, "th-1").await;
    codex.until(BotState::Idle).await;
    codex.message("u-1", "Do it");
    let start = sent(&process, "turn/start").await;
    process
        .emit(json!({ "id": start["id"], "result": { "turn": { "id": TURN } } }))
        .await;
    say(&process, "turn/started", json!({ "turn": { "id": TURN } })).await;
    let read = json!({ "item": { "type": "userMessage", "id": "i0", "clientId": null } });
    say(&process, "item/started", read).await;
    codex.until(BotState::Busy).await;
    (codex, process)
}

/// A notification about the bot's own thread.
async fn say(process: &FakeProcess, method: &str, params: Value) {
    say_in(process, "th-1", TURN, method, params).await;
}

async fn say_in(process: &FakeProcess, thread: &str, turn: &str, method: &str, mut params: Value) {
    params["threadId"] = json!(thread);
    if method.starts_with("item/") {
        params["turnId"] = json!(turn);
    }
    process.emit(notify(method, params)).await;
}

async fn started(process: &FakeProcess, item: Value) {
    say(process, "item/started", json!({ "item": item })).await;
}

async fn completed(process: &FakeProcess, item: Value) {
    say(process, "item/completed", json!({ "item": item })).await;
}

async fn turn_over(process: &FakeProcess, status: &str) {
    let turn = json!({ "id": TURN, "status": status, "error": null, "durationMs": 900 });
    say(process, "turn/completed", json!({ "turn": turn })).await;
}

fn command(id: &str, command: &str, status: &str) -> Value {
    json!({ "type": "commandExecution", "id": id, "command": format!("pwsh -c '{command}'"),
        "commandActions": [{ "type": "unknown", "command": command }], "status": status })
}

/// Everything the process was sent with `method`.
fn all_sent(process: &FakeProcess, method: &str) -> Vec<Value> {
    process
        .input_lines()
        .into_iter()
        .filter(|line| line["method"] == method)
        .map(|line| line["params"].clone())
        .collect()
}

async fn a_moment() {
    tokio::time::sleep(Duration::from_millis(300)).await;
}

fn here(codex: &Codex) -> BotConversationParams {
    BotConversationParams {
        bot_id: codex.bot.clone(),
        conversation_id: None,
    }
}

fn tools(codex: &Codex) -> Vec<ToolItem> {
    let tool = |body| match body {
        ChatBody::Tool(tool) => Some(tool),
        _ => None,
    };
    codex.items().into_iter().filter_map(tool).collect()
}

fn replies(codex: &Codex) -> Vec<String> {
    let reply = |body| match body {
        ChatBody::Reply(reply) => Some(reply.text),
        _ => None,
    };
    codex.items().into_iter().filter_map(reply).collect()
}

async fn last_turn(codex: &Codex) -> TurnItem {
    for _ in 0..600 {
        let turn = |body| match body {
            ChatBody::Turn(turn) => Some(turn),
            _ => None,
        };
        if let Some(turn) = codex.items().into_iter().rev().find_map(turn) {
            return turn;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the turn never ended");
}

#[tokio::test(start_paused = true)]
async fn the_owner_stops_a_turn_with_its_command_and_not_an_older_one() {
    let (codex, process) = at_work().await;
    let server = command("c-old", "npm run dev", "inProgress");
    say_in(
        &process,
        "th-1",
        "t-0",
        "item/started",
        json!({ "item": server }),
    )
    .await;
    started(&process, command("c-1", "npm test", "inProgress")).await;
    a_moment().await;
    interrupt::interrupt(&codex.daemon, here(&codex)).expect("stopped");
    let stop = sent(&process, "turn/interrupt").await;
    assert_eq!(
        stop["params"],
        json!({ "threadId": "th-1", "turnId": TURN })
    );
    // Codex leaves the command running: it is found and ended.
    let list = sent(&process, "thread/backgroundTerminals/list").await;
    let running = json!({ "data": [
        { "itemId": "c-old", "processId": "11" }, { "itemId": "c-1", "processId": "12" } ] });
    process
        .emit(json!({ "id": list["id"], "result": running }))
        .await;
    sent(&process, "thread/backgroundTerminals/terminate").await;
    assert_eq!(
        all_sent(&process, "thread/backgroundTerminals/terminate"),
        [json!({ "threadId": "th-1", "processId": "12" })]
    );
    let mut cut = command("c-1", "npm test", "failed");
    cut["exitCode"] = json!(-1);
    completed(&process, cut).await;
    turn_over(&process, "interrupted").await;
    let turn = last_turn(&codex).await;
    assert!(turn.stopped, "{turn:?}");
    assert_eq!(turn.error, None);
    codex.until(BotState::Idle).await;

    // The next message has a turn of its own.
    codex.message("u-2", "Something else");
    a_moment().await;
    assert_eq!(all_sent(&process, "turn/start").len(), 2);
}

#[tokio::test(start_paused = true)]
async fn a_stop_before_the_turn_has_a_name_waits_for_it() {
    let codex = codex_bot().await;
    let process = codex.runtime.process(1).await;
    handshake(&process, "th-1").await;
    codex.until(BotState::Idle).await;
    codex.message("u-1", "Do it");
    let start = sent(&process, "turn/start").await;
    codex.until(BotState::Busy).await;
    interrupt::interrupt(&codex.daemon, here(&codex)).expect("stopped");
    a_moment().await;
    assert!(all_sent(&process, "turn/interrupt").is_empty());
    process
        .emit(json!({ "id": start["id"], "result": { "turn": { "id": TURN } } }))
        .await;
    let stop = sent(&process, "turn/interrupt").await;
    assert_eq!(stop["params"]["turnId"], TURN);
}

#[tokio::test(start_paused = true)]
async fn the_reason_of_a_no_reaches_the_bot_after_the_refused_command_ends() {
    let (codex, process) = at_work().await;
    started(&process, command("c-1", "npm publish", "inProgress")).await;
    let ask = json!({ "threadId": "th-1", "turnId": TURN, "itemId": "c-1",
        "reason": "Publicar a versão nova?" });
    process
        .emit(json!({ "id": 90, "method": "item/commandExecution/requestApproval", "params": ask }))
        .await;
    let shown = card(&codex).await;
    // What the bot says the command is for is what the owner reads first.
    assert_eq!(
        shown.explanation.as_deref(),
        Some("Publicar a versão nova?")
    );
    owner_says(&codex, &shown, false, Some("only on Fridays"));
    assert_eq!(
        answer_for(&process, 90).await["result"]["decision"],
        "decline"
    );
    a_moment().await;
    assert!(all_sent(&process, "turn/steer").is_empty());
    completed(&process, command("c-1", "npm publish", "declined")).await;
    let told = sent(&process, "turn/steer").await["params"].clone();
    assert_eq!(told["threadId"], "th-1");
    assert_eq!(told["expectedTurnId"], TURN);
    assert_eq!(
        told["input"][0]["text"],
        "`npm publish` was not allowed. The owner denied this: only on Fridays"
    );
    // It comes back as a message, which is none of the bot's: the one that
    // waits is still unread.
    codex.message("u-2", "And then?");
    let note =
        json!({ "type": "userMessage", "id": "i1", "clientId": told["clientUserMessageId"] });
    started(&process, note).await;
    turn_over(&process, "completed").await;
    a_moment().await;
    assert_eq!(all_sent(&process, "turn/start").len(), 2);
    assert_eq!(all_sent(&process, "turn/steer").len(), 1);
}

#[tokio::test(start_paused = true)]
async fn a_plain_no_says_nothing_more_than_codex_does() {
    let (codex, process) = at_work().await;
    started(&process, command("c-1", "npm publish", "inProgress")).await;
    process
        .emit(
            json!({ "id": 90, "method": "item/commandExecution/requestApproval",
            "params": { "threadId": "th-1", "itemId": "c-1" } }),
        )
        .await;
    owner(&codex, &card(&codex).await, false);
    answer_for(&process, 90).await;
    completed(&process, command("c-1", "npm publish", "declined")).await;
    a_moment().await;
    assert!(all_sent(&process, "turn/steer").is_empty());
}

#[tokio::test(start_paused = true)]
async fn a_patch_asks_for_each_file_and_one_no_refuses_it_all() {
    let (codex, process) = at_work().await;
    let patch = |status: &str| {
        json!({ "type": "fileChange", "id": "p-1", "status": status, "changes": [
            { "path": r"C:\work\a.txt", "kind": { "type": "update", "move_path": null },
              "diff": "@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n" },
            { "path": r"C:\work\old.txt", "kind": { "type": "delete" }, "diff": "bye\n" },
        ] })
    };
    started(&process, patch("inProgress")).await;
    process
        .emit(
            json!({ "id": 90, "method": "item/fileChange/requestApproval",
            "params": { "threadId": "th-1", "itemId": "p-1" } }),
        )
        .await;
    let first = card(&codex).await;
    assert_eq!(
        (first.tool_name.as_str(), first.summary.as_str()),
        ("Edit", "a.txt")
    );
    assert!(first.input.contains("TWO"), "{}", first.input);
    owner(&codex, &first, true);
    let second = card(&codex).await;
    assert_eq!(
        (second.tool_name.as_str(), second.summary.as_str()),
        ("Delete", "old.txt")
    );
    assert!(answer_of(&process, 90).is_none());
    owner(&codex, &second, false);
    assert_eq!(
        answer_for(&process, 90).await["result"]["decision"],
        "decline"
    );
    completed(&process, patch("declined")).await;
    turn_over(&process, "completed").await;
    last_turn(&codex).await;
    let shown = tools(&codex);
    assert_eq!(shown.len(), 2);
    assert!(shown.iter().all(|tool| tool.status == ToolStatus::Failed));
    let lines = shown[0].lines.expect("counted");
    assert_eq!((lines.added, lines.removed), (1, 1));
}

#[tokio::test(start_paused = true)]
async fn what_it_types_into_a_command_is_asked_by_itself() {
    let (codex, process) = at_work().await;
    started(&process, command("c-1", "python", "inProgress")).await;
    process
        .emit(
            json!({ "id": 90, "method": "item/commandExecution/requestApproval", "params": {
            "kind": "writeStdin", "threadId": "th-1", "itemId": "c-1", "approvalId": "x",
            "reason": "Send input to an existing terminal.",
            "command": "write_stdin --session-id 7 'print(1)'" } }),
        )
        .await;
    let shown = card(&codex).await;
    assert_eq!(shown.summary, "write_stdin --session-id 7 'print(1)'");
    assert_eq!(shown.explanation, None);
}

#[tokio::test(start_paused = true)]
async fn a_helper_is_one_line_and_what_it_says_is_not_the_bots() {
    let (codex, process) = at_work().await;
    let named = json!({ "type": "subAgentActivity", "id": "call_1", "kind": "started",
        "agentThreadId": "th-2", "agentPath": "/root/reader" });
    started(&process, named.clone()).await;
    completed(&process, named).await;
    let theirs =
        |method: &'static str, params: Value| say_in(&process, "th-2", "t-9", method, params);
    theirs("turn/started", json!({ "turn": { "id": "t-9" } })).await;
    theirs(
        "item/started",
        json!({ "item": command("h-1", "type a.txt", "inProgress") }),
    )
    .await;
    // It asks the owner like the bot itself.
    process
        .emit(
            json!({ "id": 90, "method": "item/commandExecution/requestApproval",
            "params": { "threadId": "th-2", "itemId": "h-1" } }),
        )
        .await;
    let shown = card(&codex).await;
    assert_eq!(shown.summary, "type a.txt");
    owner(&codex, &shown, true);
    assert_eq!(
        answer_for(&process, 90).await["result"]["decision"],
        "accept"
    );
    theirs(
        "item/completed",
        json!({ "item": { "type": "agentMessage", "id": "m", "text": "It says hi" } }),
    )
    .await;
    let used = json!({ "inputTokens": 50, "outputTokens": 5 });
    let usage = json!({ "tokenUsage": { "total": used, "last": used, "modelContextWindow": 100 } });
    theirs("thread/tokenUsage/updated", usage).await;

    // The bot's own turn ends first: it is at work while the helper is.
    completed(
        &process,
        json!({ "type": "agentMessage", "id": "a", "text": "On it" }),
    )
    .await;
    turn_over(&process, "completed").await;
    let turn = last_turn(&codex).await;
    assert_eq!(turn.tokens.expect("tokens").input, 50);
    a_moment().await;
    codex.until(BotState::Busy).await;
    let left = codex.daemon.background.get(&codex.bot);
    assert_eq!(left.len(), 1);
    assert_eq!(
        (left[0].kind, left[0].description.as_str()),
        (BackgroundKind::Agent, "reader")
    );
    theirs(
        "turn/completed",
        json!({ "turn": { "id": "t-9", "status": "completed" } }),
    )
    .await;
    codex.until(BotState::Idle).await;
    assert_eq!(replies(&codex), ["On it"]);
    let shown = tools(&codex);
    assert_eq!(shown.len(), 1, "{shown:?}");
    assert_eq!(
        (shown[0].name.as_str(), shown[0].summary.as_str()),
        ("Agent", "reader")
    );
    assert_eq!(shown[0].output.as_deref(), Some("It says hi"));
    assert!(codex.daemon.background.get(&codex.bot).is_empty());
    // How full the conversation is, is about the bot's own.
    assert!(codex.daemon.contexts.get(&codex.bot).is_none());
}

#[tokio::test(start_paused = true)]
async fn a_stop_reaches_the_helpers_too() {
    let (codex, process) = at_work().await;
    let turn = json!({ "turn": { "id": "t-9" } });
    say_in(&process, "th-2", "t-9", "turn/started", turn).await;
    a_moment().await;
    interrupt::interrupt(&codex.daemon, here(&codex)).expect("stopped");
    a_moment().await;
    assert_eq!(
        all_sent(&process, "turn/interrupt"),
        [
            json!({ "threadId": "th-2", "turnId": "t-9" }),
            json!({ "threadId": "th-1", "turnId": TURN })
        ]
    );
    assert_eq!(
        all_sent(&process, "thread/backgroundTerminals/clean"),
        [json!({ "threadId": "th-2" })]
    );
}

#[tokio::test(start_paused = true)]
async fn a_command_that_outlives_its_turn_is_listed_and_can_be_stopped() {
    let (codex, process) = at_work().await;
    started(&process, command("c-1", "npm run dev", "inProgress")).await;
    turn_over(&process, "completed").await;
    codex.until(BotState::Idle).await;
    a_moment().await;
    let left = codex.daemon.background.get(&codex.bot);
    assert_eq!(left.len(), 1);
    assert_eq!(
        (left[0].kind, left[0].description.as_str()),
        (BackgroundKind::Command, "npm run dev")
    );
    assert_eq!(tools(&codex)[0].status, ToolStatus::Running);
    let task = BotsStopTaskParams {
        bot_id: codex.bot.clone(),
        conversation_id: None,
        task_id: "c-1".into(),
    };
    botloftd::background::stop(&codex.daemon, task).expect("stopped");
    let list = sent(&process, "thread/backgroundTerminals/list").await;
    process
        .emit(json!({ "id": list["id"], "result": { "data": [
            { "itemId": "c-1", "processId": "12" } ] } }))
        .await;
    let end = sent(&process, "thread/backgroundTerminals/terminate").await;
    assert_eq!(end["params"]["processId"], "12");
    completed(&process, command("c-1", "npm run dev", "failed")).await;
    a_moment().await;
    assert!(codex.daemon.background.get(&codex.bot).is_empty());
    assert_eq!(tools(&codex)[0].status, ToolStatus::Failed);
}

#[tokio::test(start_paused = true)]
async fn its_plan_is_the_list_of_steps() {
    let (codex, process) = at_work().await;
    for (first, second) in [("inProgress", "pending"), ("completed", "inProgress")] {
        let plan = json!([
            { "step": "Read", "status": first }, { "step": "Write", "status": second } ]);
        let change = json!({ "turnId": TURN, "explanation": null, "plan": plan });
        say(&process, "turn/plan/updated", change).await;
    }
    turn_over(&process, "completed").await;
    let turn = last_turn(&codex).await;
    let steps = turn.todos.expect("the list as the turn left it");
    let steps: Vec<_> = steps
        .iter()
        .map(|step| (step.subject.as_str(), step.state))
        .collect();
    assert_eq!(
        steps,
        [
            ("Read", TodoState::Completed),
            ("Write", TodoState::InProgress)
        ]
    );
    let config = &sent(&process, "thread/start").await["params"]["config"];
    assert_eq!(config["tools"]["update_plan"]["enabled"], true);
}

#[tokio::test(start_paused = true)]
async fn a_question_it_asks_without_waiting_is_a_card() {
    let (codex, process) = at_work().await;
    let asked = json!({ "type": "agentMessage", "id": "call_1", "phase": "final_answer",
        "delivery": "async", "text": "Which color?\n- Blue\n- Green\n\nWhen?",
        "questions": [
            { "title": "Which color?", "options": ["Blue", "Green"] },
            { "title": "When?", "options": null } ] });
    started(&process, asked.clone()).await;
    completed(&process, asked).await;
    turn_over(&process, "completed").await;
    last_turn(&codex).await;
    let question = |body| match body {
        ChatBody::Question(QuestionItem { question, .. }) => {
            Some((question.text, question.options))
        }
        _ => None,
    };
    let cards: Vec<_> = codex.items().into_iter().filter_map(question).collect();
    assert_eq!(
        cards,
        [
            (
                "Which color?".to_owned(),
                vec!["Blue".to_owned(), "Green".to_owned()]
            ),
            ("When?".to_owned(), Vec::new())
        ]
    );
    assert!(replies(&codex).is_empty());
}

#[tokio::test(start_paused = true)]
async fn a_pause_says_how_long_and_one_cut_by_the_turn_fails() {
    let (codex, process) = at_work().await;
    let pause = |id: &str| json!({ "type": "sleep", "id": id, "durationMs": 12_000 });
    started(&process, pause("s-1")).await;
    completed(&process, pause("s-1")).await;
    started(&process, pause("s-2")).await;
    turn_over(&process, "interrupted").await;
    last_turn(&codex).await;
    let shown: Vec<_> = tools(&codex)
        .into_iter()
        .map(|tool| (tool.name, tool.wait_ms, tool.status))
        .collect();
    assert_eq!(
        shown,
        [
            ("Sleep".to_owned(), Some(12_000), ToolStatus::Done),
            ("Sleep".to_owned(), Some(12_000), ToolStatus::Failed)
        ]
    );
}

#[tokio::test(start_paused = true)]
async fn a_codex_that_does_not_know_a_setting_gets_the_thread_without_it() {
    let codex = codex_bot().await;
    let process = codex.runtime.process(1).await;
    let hello = sent(&process, "initialize").await;
    process
        .emit(json!({ "id": hello["id"], "result": {} }))
        .await;
    let start = sent(&process, "thread/start").await;
    process
        .emit(json!({ "id": start["id"], "error": { "code": -32600,
            "message": "failed to load configuration: invalid type: map, expected a boolean" } }))
        .await;
    a_moment().await;
    let asked = all_sent(&process, "thread/start");
    assert_eq!(asked.len(), 2);
    assert!(asked[1]["config"]["tools"].is_null());
    assert!(asked[1]["config"]["mcp_servers"]["botloft"].is_object());
}

#[tokio::test(start_paused = true)]
async fn a_401_is_a_sign_in_that_is_gone() {
    let (codex, process) = at_work().await;
    let error = json!({ "message": "unexpected status 401",
        "codexErrorInfo": { "httpConnectionFailed": { "httpStatusCode": 401 } } });
    let turn = json!({ "id": TURN, "status": "failed", "error": error });
    say(&process, "turn/completed", json!({ "turn": turn })).await;
    codex.until(BotState::AuthError).await;
    let code = |body| match body {
        ChatBody::Notice(notice) => notice.code,
        _ => None,
    };
    let codes: Vec<_> = codex.items().into_iter().filter_map(code).collect();
    assert_eq!(codes, [NoticeCode::EngineSignedOut]);
}
