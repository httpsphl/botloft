//! A conversation its agent goes on with on another engine takes the end of
//! the talk along, with its first message there (spec 30.5).

mod common;

use botloft_core::ids::ConversationId;
use botloft_core::protocol::BotState;
use botloftd::runtime::fake::FakeProcess;
use common::conversations::{nth_process, open, send, turn};
use common::{Client, TestDaemon, agy};
use serde_json::{Value, json};

struct One {
    t: TestDaemon,
    app: Client,
    bot: Value,
}

/// An agent on Claude Code, and its process.
async fn one() -> (One, FakeProcess) {
    let t = TestDaemon::start_supervised().await;
    common::engines::both(&t);
    let mut app = t.session().await;
    let new = json!({ "name": "Ana", "role": "Helps", "instructions": "" });
    let bot = app.call("bots.create", new).await.expect("bot");
    let first = nth_process(&t, 0).await;
    let one = One { t, app, bot };
    one.idle().await;
    (one, first)
}

impl One {
    async fn idle(&self) {
        self.t.until_state(&self.bot, BotState::Idle).await;
    }

    async fn to(&mut self, agent: &str) {
        let change = json!({ "botId": self.bot["id"], "agent": agent });
        self.app.call("bots.setAgent", change).await.expect("moved");
    }

    /// To Antigravity and back before a word is said, and its process.
    async fn there_and_back(&mut self) -> FakeProcess {
        let before = self.t.runtime.processes().len();
        self.to("agy").await;
        self.to("claude").await;
        let back = self.newest_on_claude(before).await;
        self.idle().await;
        back
    }

    /// The Claude Code process started after the first `before` processes.
    async fn newest_on_claude(&self, before: usize) -> FakeProcess {
        for _ in 0..500 {
            let started = self.t.runtime.processes().into_iter().skip(before);
            let claude = |one: &FakeProcess| one.args().iter().any(|arg| arg == "--input-format");
            if let Some(newest) = started.filter(claude).last() {
                return newest;
            }
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
        panic!("no new process on Claude Code");
    }

    async fn says(&mut self, body: &str) {
        send(&mut self.app, &self.bot, body, None).await;
    }

    /// The owner says `body` on Claude Code, and gets `reply`.
    async fn talk(&mut self, process: &FakeProcess, n: usize, body: &str, reply: &str) -> String {
        self.says(body).await;
        let line = process.wait_lines(n).await.remove(n - 1);
        turn(process, &line, "claude-1", reply).await;
        self.idle().await;
        text_of_line(&line)
    }

    async fn notices(&mut self) -> Vec<(String, String)> {
        let history = json!({ "botId": self.bot["id"] });
        let chat = self.app.call("chat.history", history).await.expect("chat");
        let items = chat.as_array().expect("items").iter();
        items
            .filter(|item| item["body"]["kind"] == "notice")
            .map(|item| {
                let text = |field: &str| item["body"][field].as_str().unwrap_or("").to_owned();
                (text("code"), text("text"))
            })
            .collect()
    }
}

/// What a line of Claude Code's stdin says.
fn text_of_line(line: &Value) -> String {
    let content = &line["message"]["content"];
    let text = content.as_str().or_else(|| content[0]["text"].as_str());
    text.expect("text").to_owned()
}

/// What the `n`th prompt of an Antigravity process says.
async fn prompt(process: &FakeProcess, n: usize) -> (Value, String) {
    let line = agy::sent(process, "session/prompt", n).await;
    let text = line["params"]["prompt"][0]["text"].as_str().expect("text");
    let text = text.to_owned();
    (line, text)
}

async fn answers(process: &FakeProcess, prompt: &Value, reply: &str) {
    agy::says(process, reply).await;
    agy::answer(process, prompt, json!({ "stopReason": "end_turn" })).await;
}

#[tokio::test(flavor = "multi_thread")]
async fn the_first_message_takes_the_end_of_the_talk_both_ways() {
    let (mut one, first) = one().await;
    let said = one.talk(&first, 1, "The word is kiwi.", "Noted.").await;
    assert_eq!(said, "The word is kiwi.");

    one.to("agy").await;
    assert_eq!(
        one.notices().await,
        [("engine_changed".to_owned(), "Antigravity".to_owned())]
    );
    let second = nth_process(&one.t, 1).await;
    agy::handshake(&second, "s-1").await;
    one.idle().await;
    one.says("Which word?").await;
    let (line, told) = prompt(&second, 1).await;
    let owner = told
        .find("owner:\n> The word is kiwi.")
        .expect("the owner's");
    let reply = told.find("you:\n> Noted.").expect("its own");
    assert!(owner < reply, "{told}");
    assert!(told.ends_with("The new message:\n\nWhich word?"), "{told}");
    // Its own message comes once, and nothing older is said to be there.
    assert_eq!(told.matches("Which word?").count(), 1);
    assert!(!told.contains("There is more before it"), "{told}");
    answers(&second, &line, "Kiwi.").await;
    one.idle().await;

    // The next one goes as written.
    one.says("Thanks").await;
    let (line, told) = prompt(&second, 2).await;
    assert_eq!(told, "Thanks");
    answers(&second, &line, "Anytime.").await;
    one.idle().await;

    one.to("claude").await;
    let third = nth_process(&one.t, 2).await;
    one.idle().await;
    let told = one.talk(&third, 1, "And now?", "Still kiwi.").await;
    for said in ["> The word is kiwi.", "> Kiwi.", "> Anytime."] {
        assert!(told.contains(said), "{said}: {told}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn what_the_owner_left_behind_does_not_come_back() {
    let (mut one, first) = one().await;
    one.talk(&first, 1, "Old plan", "Fine.").await;
    let fresh = json!({ "botId": one.bot["id"], "fresh": true });
    one.app.call("bots.restart", fresh).await.expect("fresh");
    let second = nth_process(&one.t, 1).await;
    one.idle().await;
    one.talk(&second, 1, "New plan", "Good.").await;

    // Twice before a word is said: the talk still goes.
    let back = one.there_and_back().await;
    let told = one.talk(&back, 1, "Go on", "Going.").await;
    assert!(
        told.contains("> New plan") && told.contains("> Good."),
        "{told}"
    );
    assert!(
        !told.contains("Old plan") && !told.contains("Fine."),
        "{told}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_message_its_process_never_read_takes_the_talk_again() {
    let (mut one, first) = one().await;
    one.talk(&first, 1, "The word is kiwi.", "Noted.").await;
    let back = one.there_and_back().await;
    one.says("Which word?").await;
    let line = back.wait_lines(1).await.remove(0);
    assert!(text_of_line(&line).contains("> The word is kiwi."));
    let before = one.t.runtime.processes().len();
    back.exit(1).await;

    let again = one.newest_on_claude(before).await;
    one.idle().await;
    one.t.clock.advance(std::time::Duration::from_secs(5));
    let line = again.wait_lines(1).await.remove(0);
    let told = text_of_line(&line);
    assert!(told.contains("> The word is kiwi."), "{told}");
    assert!(told.ends_with("Which word?"), "{told}");
}

#[tokio::test(flavor = "multi_thread")]
async fn each_conversation_takes_its_own_talk_and_an_archived_one_too() {
    let (mut one, first) = one().await;
    one.talk(&first, 1, "Main talk", "Yes.").await;
    let id = one.bot["id"].as_str().expect("id").parse().expect("id");
    let other = open(&mut one.app, &id).await;
    send(&mut one.app, &one.bot, "Side talk", Some(&other)).await;
    let side = nth_process(&one.t, 1).await;
    let line = side.wait_lines(1).await.remove(0);
    turn(&side, &line, "claude-2", "Sure.").await;
    let session = |t: &TestDaemon, id: &ConversationId| {
        let kept = t.daemon.store().conversation(id).expect("query");
        kept.expect("conversation").session_id
    };
    one.idle().await;
    for _ in 0..200 {
        if session(&one.t, &other).is_some() && !one.t.daemon.supervisor.working(&id) {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    let archive = json!({ "conversationId": other });
    let archived = one.app.call("conversations.archive", archive).await;
    archived.expect("archived");

    one.to("agy").await;
    // Its session was Claude Code's: nothing to go back to on this engine.
    assert_eq!(session(&one.t, &other), None);
    let store = one.t.daemon.store();
    assert!(store.recap_waits(&other).expect("query"));
    assert!(
        store
            .recap_waits(&ConversationId::main_of(&id))
            .expect("query")
    );
}
