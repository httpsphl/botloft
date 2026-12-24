//! Several conversations with an agent on Codex or on Antigravity (spec 40):
//! each is a process of its own with a session of its own, and what one of
//! them goes through stays in it.

mod common;

use std::sync::Arc;
use std::time::Duration;

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{AgentKind, BotState};
use botloftd::runtime::fake::FakeProcess;
use common::conversations::{nth_process, open, replies, send, until_reply};
use common::{Client, TestDaemon, agy, codex};
use serde_json::{Value, json};

/// A sleeping agent on `kind`, with a conversation besides its main one.
struct Two {
    t: TestDaemon,
    app: Client,
    bot: Value,
    id: BotId,
    main: ConversationId,
    other: ConversationId,
}

async fn two(kind: AgentKind) -> Two {
    let t = TestDaemon::start_supervised().await;
    let sleep = Some(Duration::from_secs(600));
    t.daemon.settings.set_sleep_after(sleep);
    let supervisor = &t.daemon.supervisor;
    supervisor.set_experimental_agents(vec!["agy".to_owned(), "codex".to_owned()]);
    supervisor.set_program(AgentKind::Agy, r"C:\Agy\agy.exe".to_owned());
    supervisor.set_program(AgentKind::Codex, r"C:\Codex\codex.exe".to_owned());
    tokio::spawn(botloftd::service::conversations::follow(Arc::clone(
        &t.daemon,
    )));
    tokio::spawn(botloftd::titles::run(Arc::clone(&t.daemon)));
    let mut app = t.session().await;
    let crew = app.call("crews.create", json!({ "name": "Ops" })).await;
    let bot = json!({ "crewId": crew.expect("crew")["id"], "name": "Scout", "role": "",
        "instructions": "", "agent": kind.as_str() });
    let bot = app.call("bots.create", bot).await.expect("bot");
    t.until_state(&bot, BotState::Sleeping).await;
    let id: BotId = bot["id"].as_str().expect("id").parse().expect("bot id");
    let other = open(&mut app, &id).await;
    Two {
        main: ConversationId::main_of(&id),
        t,
        app,
        bot,
        id,
        other,
    }
}

impl Two {
    /// Sends `body` in the main conversation or in the other one, which
    /// wakes it as the `n`-th process.
    async fn wake(&mut self, n: usize, body: &str, other: bool) -> FakeProcess {
        let conversation = other.then(|| self.other.clone());
        send(&mut self.app, &self.bot, body, conversation.as_ref()).await;
        nth_process(&self.t, n).await
    }

    async fn busy(&self) {
        for conversation in [&self.main, &self.other] {
            let t = &self.t;
            t.until_conversation_state(conversation, BotState::Busy)
                .await;
        }
    }

    /// What each conversation shows: the main one, then the other.
    async fn said(&mut self) -> [Vec<String>; 2] {
        let main = replies(&mut self.app, &self.bot, None).await;
        let other = Some(self.other.clone());
        [
            main,
            replies(&mut self.app, &self.bot, other.as_ref()).await,
        ]
    }

    async fn until_said(&mut self, text: &str) {
        let other = Some(self.other.clone());
        until_reply(&mut self.app, &self.bot, other.as_ref(), text).await;
    }

    async fn stop_other(&mut self) {
        let stop = json!({ "botId": self.id, "conversationId": self.other });
        self.app.call("bots.interrupt", stop).await.expect("stop");
    }

    fn title(&self) -> (Option<String>, Option<String>) {
        let store = self.t.daemon.store();
        let kept = store.conversation(&self.other).expect("query");
        let kept = kept.expect("conversation");
        (kept.title, kept.title_by)
    }

    async fn until_title(&self, title: &str, by: Option<&str>) {
        let wanted = (Some(title.to_owned()), by.map(str::to_owned));
        for _ in 0..500 {
            if self.title() == wanted {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("it is called {:?}", self.title());
    }

    /// The conversation goes on from its own session in a new process.
    async fn restarted(&self, n: usize) -> FakeProcess {
        let supervisor = &self.t.daemon.supervisor;
        supervisor.restart_in(&self.id, &self.other, false);
        nth_process(&self.t, n).await
    }
}

/// Codex takes up the message, in `thread`.
async fn codex_takes(process: &FakeProcess, thread: &str, body: &str) {
    let turn = codex::sent(process, "turn/start").await;
    assert_eq!(turn["params"]["threadId"], thread);
    let input = turn["params"]["input"].to_string();
    assert!(input.contains(body), "{input}");
    let started = json!({ "turn": { "id": "t-1", "status": "inProgress" } });
    process
        .emit(json!({ "id": turn["id"], "result": started }))
        .await;
    let turn = json!({ "threadId": thread, "turn": { "id": "t-1" } });
    process.emit(codex::notify("turn/started", turn)).await;
    let item = json!({ "type": "userMessage", "id": "i-1" });
    let item = json!({ "threadId": thread, "item": item });
    process.emit(codex::notify("item/started", item)).await;
}

async fn codex_ends(process: &FakeProcess, thread: &str, turn: Value) {
    let ended = json!({ "threadId": thread, "turn": turn });
    process.emit(codex::notify("turn/completed", ended)).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn two_codex_conversations_work_at_once_each_in_its_thread() {
    let mut two = two(AgentKind::Codex).await;
    let main = two.wake(0, "Count the files", false).await;
    codex::handshake(&main, "th-main").await;
    let other = two.wake(1, "Plan the trip", true).await;
    codex::handshake(&other, "th-other").await;
    codex_takes(&main, "th-main", "Count the files").await;
    codex_takes(&other, "th-other", "Plan the trip").await;
    two.busy().await;

    let said = json!({ "type": "agentMessage", "id": "m-1", "text": "Here is a plan." });
    let said = json!({ "threadId": "th-other", "item": said });
    other.emit(codex::notify("item/completed", said)).await;
    two.until_said("Here is a plan.").await;
    // Stopped where the owner stopped it, and only there.
    two.stop_other().await;
    let stop = codex::sent(&other, "turn/interrupt").await;
    assert_eq!(stop["params"]["threadId"], "th-other");
    assert!(!codex::methods(&main).contains(&"turn/interrupt".to_owned()));
    codex_ends(
        &other,
        "th-other",
        json!({ "id": "t-1", "status": "interrupted" }),
    )
    .await;
    let t = &two.t;
    t.until_conversation_state(&two.other, BotState::Idle).await;
    let state = |of| t.daemon.supervisor.status_of(of).map(|(state, _)| state);
    assert_eq!(state(&two.main), Some(BotState::Busy));

    let again = two.restarted(2).await;
    let init = codex::sent(&again, "initialize").await;
    again.emit(json!({ "id": init["id"], "result": {} })).await;
    let resume = codex::sent(&again, "thread/resume").await;
    assert_eq!(resume["params"]["threadId"], "th-other");
    assert!(!main.killed(), "the main one goes on");
    assert_eq!(two.said().await[0], Vec::<String>::new());
}

#[tokio::test(flavor = "multi_thread")]
async fn two_antigravity_conversations_work_at_once_each_in_its_session() {
    let mut two = two(AgentKind::Agy).await;
    let main = two.wake(0, "Count the files", false).await;
    agy::handshake(&main, "s-main").await;
    let other = two.wake(1, "Plan the trip", true).await;
    agy::handshake(&other, "s-other").await;
    for (process, session, body) in [
        (&main, "s-main", "Count the files"),
        (&other, "s-other", "Plan the trip"),
    ] {
        let prompt = agy::sent(process, "session/prompt", 1).await;
        assert_eq!(prompt["params"]["sessionId"], session);
        assert!(prompt.to_string().contains(body), "{prompt}");
    }
    two.busy().await;
    agy::says(&other, "Here is a plan.").await;
    two.stop_other().await;
    let stop = agy::sent(&other, "session/cancel", 1).await;
    assert_eq!(stop["params"]["sessionId"], "s-other");
    assert!(!agy::was_sent(&main, "session/cancel"));
    let prompt = agy::sent(&other, "session/prompt", 1).await;
    agy::answer(&other, &prompt, json!({ "stopReason": "cancelled" })).await;
    two.until_said("Here is a plan.").await;
    let t = &two.t;
    t.until_conversation_state(&two.other, BotState::Idle).await;

    let again = two.restarted(2).await;
    agy::initialize(&again, "1.6.3").await;
    let resume = agy::sent(&again, "session/resume", 1).await;
    assert_eq!(resume["params"]["sessionId"], "s-other");
    assert!(!main.killed(), "the main one goes on");
    assert_eq!(two.said().await[0], Vec::<String>::new());
}

#[tokio::test(flavor = "multi_thread")]
async fn antigravity_names_its_conversations_by_itself() {
    let mut two = two(AgentKind::Agy).await;
    let main = two.wake(0, "Count the files", false).await;
    agy::handshake(&main, "s-main").await;
    let named = |title: &str| json!({ "title": title });
    agy::update(&main, "session_info_update", named("Counting files")).await;
    let other = two.wake(1, "Plan the trip", true).await;
    agy::handshake(&other, "s-other").await;
    two.until_title("Plan the trip", None).await;
    agy::update(&other, "session_info_update", named("")).await;
    agy::update(&other, "session_info_update", named("\"Lisbon in March.\"")).await;
    two.until_title("Lisbon in March", Some("ai")).await;
    // Once: what it calls the conversation later changes nothing, and
    // neither would it change a name the owner gave.
    agy::update(&other, "session_info_update", named("Another name")).await;
    agy::says(&other, "Sure.").await;
    let prompt = agy::sent(&other, "session/prompt", 1).await;
    agy::answer(&other, &prompt, json!({ "stopReason": "end_turn" })).await;
    two.until_said("Sure.").await;
    assert_eq!(two.title().0.as_deref(), Some("Lisbon in March"));
    let kept = two.t.daemon.store().conversation(&two.main).expect("query");
    assert_eq!(kept.expect("main").title, None, "the main one has no name");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_conversation_the_limit_cut_is_the_one_that_carries_on() {
    let mut two = two(AgentKind::Codex).await;
    let other = two.wake(0, "Plan the trip", true).await;
    codex::handshake(&other, "th-other").await;
    codex_takes(&other, "th-other", "Plan the trip").await;
    let error = json!({ "message": "limit", "codexErrorInfo": "usageLimitExceeded" });
    codex_ends(
        &other,
        "th-other",
        json!({ "id": "t-1", "status": "failed", "error": error }),
    )
    .await;
    let t = &two.t;
    t.until_conversation_state(&two.other, BotState::RateLimited)
        .await;
    let note = botloftd::service::resume::NOTE;
    let waits = |of| t.daemon.store().unread_note(of, note).expect("query");
    assert!(waits(&two.other));
    assert!(!waits(&two.main), "nothing was cut there");
    let main = t.daemon.supervisor.status_of(&two.main);
    assert!(matches!(main, Some((BotState::Sleeping, _))));
}
