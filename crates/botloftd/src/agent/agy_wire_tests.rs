//! The conversation with `agy acp`, on a control that collects its lines.

use std::sync::Mutex as StdMutex;

use super::*;
use botloft_core::protocol::PermissionMode;

/// Collects what is written, as lines.
#[derive(Default, Clone)]
struct Sink(Arc<StdMutex<Vec<Value>>>);

impl ProcessControl for Sink {
    fn write(&self, data: Bytes) -> io::Result<()> {
        let line = String::from_utf8_lossy(&data).into_owned();
        let line: Value = serde_json::from_str(line.trim()).expect("json");
        assert_eq!(line["jsonrpc"], "2.0", "{line}");
        self.0.lock().expect("lock").push(line);
        Ok(())
    }

    fn kill(&self) -> io::Result<()> {
        Ok(())
    }
}

impl Sink {
    fn methods(&self) -> Vec<String> {
        let lines = self.0.lock().expect("lock");
        lines
            .iter()
            .map(|line| line["method"].as_str().unwrap_or("(answer)").to_owned())
            .collect()
    }

    fn last(&self) -> Value {
        let lines = self.0.lock().expect("lock");
        lines.last().cloned().expect("a line")
    }

    fn prompts(&self) -> Vec<String> {
        let lines = self.0.lock().expect("lock");
        lines
            .iter()
            .filter(|line| line["method"] == "session/prompt")
            .filter_map(|line| line["params"]["prompt"][0]["text"].as_str())
            .map(str::to_owned)
            .collect()
    }
}

fn begin(change: impl FnOnce(&mut AttachInput)) -> (Sink, Arc<Shared>) {
    let mut input = AttachInput {
        workspace: "w".into(),
        port: 45710,
        token: "tok".into(),
        resume: None,
        model: None,
        effort: None,
        fenced: Vec::new(),
        work_folder: None,
        permission_mode: PermissionMode::Default,
        connected: Vec::new(),
        plugins: Default::default(),
        tool_wait: std::time::Duration::from_secs(3720),
    };
    change(&mut input);
    let sink = Sink::default();
    let shared = Shared::begin(Box::new(sink.clone()), input);
    (sink, shared)
}

fn initialized(version: &str) -> Value {
    json!({ "id": 1, "result": { "agentInfo": { "version": version } } })
}

fn session(id: u64) -> Value {
    json!({ "id": id, "result": {
        "sessionId": "s-1",
        "models": { "currentModelId": "gemini-4-neon-high", "availableModels": [
            { "modelId": "gemini-4-neon-high" }, { "modelId": "gemini-4-hydrogen-low" }] },
        "modes": { "currentModeId": "default", "availableModes": [
            { "id": "default" }, { "id": "accept-edits" }, { "id": "plan" }] },
    } })
}

fn user(text: &str) -> Vec<u8> {
    let content = json!([{ "type": "text", "text": text }]);
    json!({ "event": "user", "message": { "role": "user", "content": content } })
        .to_string()
        .into_bytes()
}

const STOP: &[u8] = br#"{"type":"control_request","request":{"subtype":"interrupt"}}"#;

#[test]
fn a_message_waits_for_the_session_its_model_and_the_turn_before_it() {
    let (sink, shared) = begin(|input| {
        input.model = Some("gemini-4-hydrogen-low".into());
        input.permission_mode = PermissionMode::AcceptEdits;
    });
    shared.enqueue(&user("one")).expect("queued");
    shared.enqueue(&user("two")).expect("queued");
    shared.answered(&initialized("1.6.3"));
    assert_eq!(sink.methods(), ["initialize", "session/new"]);
    let new = sink.last();
    assert_eq!(new["params"]["cwd"], "w");
    let server = &new["params"]["mcpServers"][0];
    assert_eq!(server["name"], "botloft");
    assert_eq!(server["headers"][0]["value"], "Bearer tok");

    assert!(matches!(shared.answered(&session(2)), Answer::None));
    assert_eq!(
        sink.methods()[2..],
        ["session/set_model", "session/set_mode"]
    );
    assert_eq!(sink.last()["params"]["modeId"], "accept-edits");
    let set = |id: u64| json!({ "id": id, "result": {} });
    assert!(matches!(shared.answered(&set(3)), Answer::None));
    assert!(sink.prompts().is_empty());
    assert!(matches!(shared.answered(&set(4)), Answer::Ready));
    assert_eq!(shared.model().as_deref(), Some("gemini-4-hydrogen-low"));

    // The second waits until the daemon is done with the first.
    assert_eq!(sink.prompts(), ["one"]);
    assert_eq!(shared.first_sign(), Some(Kind::Message));
    assert_eq!(shared.first_sign(), None);
    let over = shared.answered(&json!({ "id": 5, "result": { "stopReason": "end_turn" } }));
    assert!(matches!(over, Answer::Turn(Over { outcome: Ok(_), .. })));
    assert_eq!(sink.prompts(), ["one"]);
    shared.turn_done();
    assert_eq!(sink.prompts(), ["one", "two"]);
}

#[test]
fn a_model_the_account_does_not_have_leaves_the_default() {
    let (sink, shared) = begin(|input| input.model = Some("gemini-3-gone".into()));
    shared.answered(&initialized("1.6.3"));
    assert!(matches!(shared.answered(&session(2)), Answer::Ready));
    assert_eq!(sink.methods(), ["initialize", "session/new"]);
    assert_eq!(shared.model().as_deref(), Some("gemini-4-neon-high"));
}

#[test]
fn a_conversation_that_is_gone_starts_a_new_one() {
    let (sink, shared) = begin(|input| input.resume = Some("old".into()));
    shared.answered(&initialized("1.6.3"));
    assert_eq!(sink.last()["method"], "session/resume");
    assert_eq!(sink.last()["params"]["sessionId"], "old");
    let gone = json!({ "id": 2, "error": { "code": -32603, "message": "Failed to read session" } });
    assert!(matches!(shared.answered(&gone), Answer::None));
    assert_eq!(sink.last()["method"], "session/new");
    assert!(sink.last()["params"]["sessionId"].is_null());
}

#[test]
fn an_old_program_or_no_sign_in_gets_no_session() {
    let (sink, shared) = begin(|_| {});
    let answer = shared.answered(&initialized("1.5.4"));
    assert!(matches!(answer, Answer::Failed(why) if why.contains("1.5.4 is too old")));
    assert_eq!(sink.methods(), ["initialize"]);

    let (_, shared) = begin(|input| input.resume = Some("old".into()));
    shared.answered(&initialized("1.6.3"));
    let error = json!({ "code": SIGNED_OUT, "message": "Authentication required" });
    let answer = shared.answered(&json!({ "id": 2, "error": error }));
    assert!(matches!(answer, Answer::SignedOut));
}

#[test]
fn a_stop_ends_the_running_turn_or_the_one_about_to_start() {
    let (sink, shared) = begin(|_| {});
    // Nothing to stop.
    shared.enqueue(STOP).expect("taken");
    shared.enqueue(&user("one")).expect("queued");
    shared.enqueue(STOP).expect("taken");
    shared.answered(&initialized("1.6.3"));
    shared.answered(&session(2));
    assert_eq!(sink.methods()[2..], ["session/prompt", "session/cancel"]);
    shared.answered(&json!({ "id": 3, "result": { "stopReason": "cancelled" } }));
    shared.turn_done();

    shared.enqueue(&user("two")).expect("sent");
    assert_eq!(sink.last()["method"], "session/prompt");
    shared.enqueue(STOP).expect("taken");
    assert_eq!(sink.last()["method"], "session/cancel");
    assert_eq!(sink.last()["params"]["sessionId"], "s-1");
}

#[test]
fn a_turn_goes_on_after_a_no_with_the_reason() {
    let (sink, shared) = begin(|_| {});
    shared.answered(&initialized("1.6.3"));
    shared.answered(&session(2));
    shared.enqueue(&user("one")).expect("sent");
    shared.enqueue(&user("two")).expect("queued");
    let ended = |id: u64| {
        let usage = json!({ "inputTokens": 10, "outputTokens": 1 });
        json!({ "id": id, "result": { "stopReason": "end_turn", "usage": usage } })
    };
    let no = || {
        shared.deny(
            &json!("1"),
            json!({}),
            "Write",
            "The owner denied this: later.",
        )
    };

    no();
    assert!(matches!(shared.answered(&ended(3)), Answer::None));
    let told = sink.prompts().pop().expect("a prompt");
    assert!(told.contains("Write"), "{told}");
    assert!(told.contains("The owner denied this: later."), "{told}");
    // It is the same turn, with what both parts used.
    let Answer::Turn(over) = shared.answered(&ended(4)) else {
        panic!("the turn ends");
    };
    assert_eq!(over.before.map(|used| used.input), Some(10));
    shared.turn_done();
    assert_eq!(sink.prompts().last().map(String::as_str), Some("two"));

    // A bot that already answered needs no telling, nor does a stopped one.
    no();
    shared.spoke();
    assert!(matches!(shared.answered(&ended(5)), Answer::Turn(_)));
    shared.turn_done();
    shared.enqueue(&user("three")).expect("sent");
    no();
    shared.enqueue(STOP).expect("taken");
    assert!(matches!(shared.answered(&ended(6)), Answer::Turn(_)));
}

#[test]
fn an_image_goes_with_its_type_and_a_compaction_as_a_command() {
    let (sink, shared) = begin(|_| {});
    shared.answered(&initialized("1.6.3"));
    shared.answered(&session(2));
    let line = json!({ "event": "user", "message": { "content": [
        { "type": "text", "text": "look" },
        { "type": "image", "media_type": "image/png", "data": "AAAA" },
    ] } });
    shared.enqueue(line.to_string().as_bytes()).expect("sent");
    assert_eq!(
        sink.last()["params"]["prompt"][1],
        json!({ "type": "image", "mimeType": "image/png", "data": "AAAA" })
    );
    shared.enqueue(br#"{"event":"compact"}"#).expect("queued");
    shared.answered(&json!({ "id": 3, "result": { "stopReason": "end_turn" } }));
    shared.turn_done();
    assert_eq!(sink.prompts(), ["look", "/compact"]);
    assert_eq!(shared.first_sign(), Some(Kind::Compact));
    assert!(!shared.talking());
}
