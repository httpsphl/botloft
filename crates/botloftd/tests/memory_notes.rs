//! The notes of a bot's memory, one by one (spec 8.14): where each came in,
//! forgetting one, and the bot told of it with its next message.

mod common;

use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use common::bots::{Crew, text_of, two_bots};
use common::stream;
use serde_json::{Value, json};

const TOLD: &str = "The owner took this note out of your memory";

fn memory_of(lead: &Value) -> PathBuf {
    PathBuf::from(lead["workspace"].as_str().expect("workspace")).join("CLAUDE.md")
}

async fn notes(c: &mut Crew, bot: &Value) -> Value {
    c.app
        .call("memory.notes", json!({ "botId": bot["id"] }))
        .await
        .expect("notes")
}

/// The owner writes to @lead, which takes it up as its `nth` line.
async fn owner_says(c: &mut Crew, lead: &Value, body: &str, nth: usize) -> Value {
    let sent = json!({ "botId": lead["id"], "body": body });
    c.app.call("messages.send", sent).await.expect("send");
    let lines = c.lead_process.wait_lines(nth).await;
    let line = lines[nth - 1].clone();
    c.lead_process.emit(stream::replay(&line)).await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    line
}

#[tokio::test]
async fn each_note_says_where_it_came_from_and_a_forgotten_one_goes_to_the_bot() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    let memory = memory_of(&lead);
    fs::write(&memory, "# Memory\n- 2026-12-01 (me) Uses Gmail.\n").expect("before");
    let first = notes(&mut c, &lead).await;
    assert_eq!(first["notes"][0]["text"], "Uses Gmail.");
    assert!(
        first["notes"][0].get("came").is_none(),
        "it was there at the start"
    );
    assert_eq!(first["otherLines"], 1);
    assert_eq!(first["readable"], true);

    // In a turn for the owner's message, the bot writes a note of theirs.
    owner_says(&mut c, &lead, "Remember:\nshort replies", 1).await;
    fs::write(
        &memory,
        "# Memory\n- 2026-12-01 (me) Uses Gmail.\n- 2026-12-20 (owner) Likes short replies.\n",
    )
    .expect("the bot writes");
    c.lead_process.emit(stream::result(false)).await;
    let mut listed = Value::Null;
    for _ in 0..200 {
        listed = notes(&mut c, &lead).await;
        if listed["notes"][1].get("came").is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    let short = &listed["notes"][1];
    assert_eq!(short["from"], "owner");
    assert_eq!(short["day"], "2026-12-20");
    assert_eq!(short["came"]["author"], "agent");
    assert_eq!(short["came"]["origin"]["from"], "owner");
    assert_eq!(short["came"]["origin"]["text"], "Remember: short replies");

    // The owner forgets the first: the file and the history say so.
    let line = listed["notes"][0]["line"].clone();
    assert_eq!(line, "- 2026-12-01 (me) Uses Gmail.");
    let after = c
        .app
        .call(
            "memory.forget",
            json!({ "botId": lead["id"], "line": line }),
        )
        .await
        .expect("forget");
    assert_eq!(after["notes"].as_array().map(Vec::len), Some(1));
    assert_eq!(
        fs::read_to_string(&memory).expect("read"),
        "# Memory\n- 2026-12-20 (owner) Likes short replies.\n"
    );
    let history = c
        .app
        .call(
            "versions.list",
            json!({ "botId": lead["id"], "kind": "memory" }),
        )
        .await
        .expect("history");
    assert_eq!(history[0]["author"], "owner");

    let again = c
        .app
        .call(
            "memory.forget",
            json!({ "botId": lead["id"], "line": line }),
        )
        .await
        .expect_err("not there anymore");
    assert_eq!(again.code, -32002);
    let heading = c
        .app
        .call(
            "memory.forget",
            json!({ "botId": lead["id"], "line": "# Memory" }),
        )
        .await
        .expect_err("not a note");
    assert_eq!(heading.code, -32004);

    // The next message tells the bot, once.
    let told = text_of(&owner_says(&mut c, &lead, "Hi", 2).await);
    assert!(
        told.starts_with(&format!("{TOLD}: \"Uses Gmail.\"")),
        "{told}"
    );
    assert!(told.ends_with("\n\nHi"), "{told}");
    c.lead_process.emit(stream::result(false)).await;
    let next = text_of(&owner_says(&mut c, &lead, "Bye", 3).await);
    assert_eq!(next, "Bye");
}

#[tokio::test]
async fn a_note_brought_back_from_the_history_is_not_told() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    let memory = memory_of(&lead);
    let text = "- 2026-12-01 (owner) Report on Fridays.\n";
    fs::write(&memory, text).expect("before");
    let line = notes(&mut c, &lead).await["notes"][0]["line"].clone();
    c.app
        .call(
            "memory.forget",
            json!({ "botId": lead["id"], "line": line }),
        )
        .await
        .expect("forget");
    assert_eq!(fs::read_to_string(&memory).expect("read"), "");

    let history = c
        .app
        .call(
            "versions.list",
            json!({ "botId": lead["id"], "kind": "memory" }),
        )
        .await
        .expect("history");
    let start = history
        .as_array()
        .and_then(|all| all.last())
        .expect("start");
    c.app
        .call("versions.restore", json!({ "versionId": start["id"] }))
        .await
        .expect("restore");
    assert_eq!(fs::read_to_string(&memory).expect("read"), text);

    let said = text_of(&owner_says(&mut c, &lead, "Hi", 1).await);
    assert_eq!(said, "Hi");
}
