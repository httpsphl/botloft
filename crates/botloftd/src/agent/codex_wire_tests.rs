//! Tests of the conversation with `codex app-server` (`codex_wire.rs`).

use std::sync::Mutex as StdMutex;

use botloft_core::protocol::PermissionMode;

use super::*;

/// Collects what is written, as lines.
#[derive(Default)]
struct Sink(Arc<StdMutex<Vec<Value>>>);

impl ProcessControl for Sink {
    fn write(&self, data: Bytes) -> io::Result<()> {
        let line = String::from_utf8_lossy(&data).into_owned();
        self.0
            .lock()
            .expect("lock")
            .push(serde_json::from_str(line.trim()).expect("json"));
        Ok(())
    }

    fn kill(&self) -> io::Result<()> {
        Ok(())
    }
}

fn input(resume: Option<&str>) -> AttachInput {
    AttachInput {
        workspace: "w".into(),
        port: 45710,
        token: "tok".into(),
        resume: resume.map(str::to_owned),
        model: Some("gpt-5.5".into()),
        effort: None,
        fenced: Vec::new(),
        work_folder: None,
        permission_mode: PermissionMode::Default,
        connected: Vec::new(),
        plugins: Default::default(),
        tool_wait: std::time::Duration::from_secs(3720),
    }
}

fn user(text: &str) -> Vec<u8> {
    json!({ "event": "user", "message": { "role": "user", "content": [{ "type": "text", "text": text }] } })
        .to_string()
        .into_bytes()
}

#[test]
fn a_message_waits_for_the_thread_and_then_for_the_turn_before_it() {
    let sink = Sink::default();
    let written = Arc::clone(&sink.0);
    let shared = Shared::begin(Box::new(sink), input(None));
    let methods = || -> Vec<String> {
        written
            .lock()
            .expect("lock")
            .iter()
            .map(|line| line["method"].as_str().unwrap_or("response").to_owned())
            .collect()
    };
    assert_eq!(methods(), ["initialize"]);

    // Messages before the thread are held.
    shared.enqueue(&user("one")).expect("queued");
    shared.enqueue(&user("two")).expect("queued");
    assert_eq!(methods(), ["initialize"]);

    // The thread comes once it is known which skills are the owner's.
    shared.answered(&json!({ "id": 1, "result": {} }));
    assert_eq!(
        methods(),
        ["initialize", "initialized", "account/read", "skills/list"]
    );
    shared.answered(&json!({ "id": 3, "result": { "data": [{ "skills": [
        { "name": "theirs", "scope": "user", "enabled": true, "path": "theirs/SKILL.md" },
        { "name": "given", "scope": "repo", "enabled": true, "path": "given/SKILL.md" },
    ] }] } }));
    assert_eq!(methods()[4..], ["thread/start", "account/rateLimits/read"]);
    let start = written.lock().expect("lock")[4].clone();
    assert_eq!(
        start["params"]["config"]["skills"]["config"],
        json!([{ "path": "theirs/SKILL.md", "enabled": false }])
    );
    assert_eq!(start["params"]["approvalPolicy"], "on-request");
    assert_eq!(start["params"]["sandbox"], "read-only");
    assert_eq!(start["params"]["model"], "gpt-5.5");
    assert_eq!(
        start["params"]["config"]["mcp_servers"]["botloft"]["http_headers"]["Authorization"],
        "Bearer tok"
    );

    shared.answered(&json!({ "id": 2, "result": { "account": { "type": "chatgpt" } } }));
    let answer = shared.answered(&json!({ "id": 4, "result": { "thread": { "id": "th-1" } } }));
    assert!(matches!(answer, Answer::Thread { thread, .. } if thread == "th-1"));
    // Only the first message goes; the second waits for its turn.
    let turns: Vec<Value> = written
        .lock()
        .expect("lock")
        .iter()
        .filter(|line| line["method"] == "turn/start")
        .cloned()
        .collect();
    assert_eq!(turns.len(), 1);
    assert_eq!(turns[0]["params"]["threadId"], "th-1");
    assert_eq!(turns[0]["params"]["input"][0]["text"], "one");

    shared.turn_done();
    let texts: Vec<String> = written
        .lock()
        .expect("lock")
        .iter()
        .filter(|line| line["method"] == "turn/start")
        .map(|line| {
            line["params"]["input"][0]["text"]
                .as_str()
                .unwrap_or_default()
                .to_owned()
        })
        .collect();
    assert_eq!(texts, ["one", "two"]);
}

#[test]
fn a_conversation_that_is_gone_starts_a_new_one() {
    let sink = Sink::default();
    let written = Arc::clone(&sink.0);
    let shared = Shared::begin(Box::new(sink), input(Some("old")));
    shared.answered(&json!({ "id": 1, "result": {} }));
    // A Codex without the list opens the conversation all the same.
    shared.answered(&json!({ "id": 3, "error": { "code": -32601, "message": "unknown" } }));
    let resume = written.lock().expect("lock")[4].clone();
    assert!(resume["params"]["config"]["skills"].is_null());
    assert_eq!(resume["method"], "thread/resume");
    assert_eq!(resume["params"]["threadId"], "old");

    let answer = shared.answered(&json!({ "id": 4, "error": { "message": "no rollout" } }));
    assert!(matches!(answer, Answer::Lost));
    let last = written.lock().expect("lock").last().cloned().expect("line");
    assert_eq!(last["method"], "thread/start");
}

#[test]
fn an_image_goes_as_a_data_url_with_the_text() {
    let sink = Sink::default();
    let written = Arc::clone(&sink.0);
    let shared = Shared::begin(Box::new(sink), input(None));
    shared.answered(&json!({ "id": 1, "result": {} }));
    shared.answered(&json!({ "id": 3, "result": {} }));
    shared.answered(&json!({ "id": 4, "result": { "thread": { "id": "th" } } }));
    let line = json!({ "event": "user", "message": { "role": "user", "content": [
        { "type": "text", "text": "look" },
        { "type": "image", "media_type": "image/png", "data": "AAAA" },
    ] } })
    .to_string();
    shared.enqueue(line.as_bytes()).expect("queued");
    let turn = written
        .lock()
        .expect("lock")
        .iter()
        .find(|line| line["method"] == "turn/start")
        .cloned()
        .expect("turn");
    assert_eq!(turn["params"]["input"][0]["text"], "look");
    assert_eq!(turn["params"]["input"][1]["type"], "image");
    assert_eq!(
        turn["params"]["input"][1]["url"],
        "data:image/png;base64,AAAA"
    );
}
