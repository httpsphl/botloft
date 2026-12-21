//! What an agent did outside its folders, with the message it was working
//! on (spec 33.11): commands, files outside, connected tools that act, and
//! whether the owner allowed them on a request.

mod common;

use std::time::Duration;

use common::bots::{Crew, two_bots};
use common::mcp::Mcp;
use common::stream;
use serde_json::{Value, json};

/// The bot of `process` calls a tool, and it returns.
async fn ran(c: &Crew, id: &str, name: &str, input: Value) {
    c.lead_process.emit(stream::tool_use(id, name, input)).await;
    c.t.clock.advance(Duration::from_millis(5));
    c.lead_process
        .emit(stream::tool_result(id, "ok", false))
        .await;
}

/// The lead's actions once there are `count` of them.
async fn actions(c: &mut Crew, lead: &Value, count: usize) -> Vec<Value> {
    let params = json!({ "botId": lead["id"] });
    for _ in 0..500 {
        let listed = c
            .app
            .call("overview.actions", params.clone())
            .await
            .expect("actions");
        let listed = listed["actions"].as_array().expect("list").clone();
        if listed.len() >= count {
            return listed;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the lead never had {count} actions");
}

/// The owner sends the lead `body`, and the lead takes it up.
async fn owner_asks(c: &mut Crew, lead: &Value, body: &str, line: usize) {
    let sent = json!({ "botId": lead["id"], "body": body });
    c.app.call("messages.send", sent).await.expect("send");
    let lines = c.lead_process.wait_lines(line).await;
    c.lead_process.emit(stream::replay(&lines[line - 1])).await;
    c.t.clock.advance(Duration::from_millis(5));
}

fn kinds(actions: &[Value]) -> Vec<(&str, &str)> {
    actions
        .iter()
        .map(|action| {
            (
                action["kind"].as_str().expect("kind"),
                action["toolName"].as_str().expect("tool"),
            )
        })
        .collect()
}

#[tokio::test]
async fn what_acts_outside_is_listed_with_what_the_agent_was_working_on() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    // Before it took up anything, a command has nothing to show.
    ran(&c, "toolu_0", "Bash", json!({ "command": "dir" })).await;
    owner_asks(&mut c, &lead, "Clean the old\nbuild", 1).await;

    let command = json!({ "command": "rm -rf build", "description": "Deletes the old build" });
    ran(&c, "toolu_1", "Bash", command).await;
    ran(
        &c,
        "toolu_2",
        "Read",
        json!({ "file_path": "C:/Users/ana/x.txt" }),
    )
    .await;
    let inside = format!(
        "{}/notes.md",
        lead["workspace"].as_str().expect("workspace")
    );
    let write = |path: &str| json!({ "file_path": path, "content": "x" });
    ran(&c, "toolu_3", "Write", write(&inside)).await;
    ran(
        &c,
        "toolu_4",
        "Write",
        write("C:/Users/ana/Desktop/list.txt"),
    )
    .await;
    let mail = json!({ "to": "ana@example.com" });
    ran(
        &c,
        "toolu_5",
        "mcp__claude_ai_Gmail__search_threads",
        mail.clone(),
    )
    .await;
    ran(&c, "toolu_6", "mcp__claude_ai_Gmail__send_message", mail).await;
    ran(&c, "toolu_7", "mcp__botloft__browser_look", json!({})).await;

    let listed = actions(&mut c, &lead, 4).await;
    assert_eq!(
        kinds(&listed),
        [
            ("connector", "mcp__claude_ai_Gmail__send_message"),
            ("file", "Write"),
            ("command", "Bash"),
            ("command", "Bash"),
        ],
        "newest first, and only what acts outside"
    );
    let rm = &listed[2];
    assert_eq!(rm["explanation"], "Deletes the old build");
    assert_eq!(rm["allowed"], "already", "nothing asked the owner");
    assert_eq!(rm["failed"], false);
    assert_eq!(rm["origin"]["from"], "owner");
    assert_eq!(rm["origin"]["text"], "Clean the old build");
    assert_eq!(listed[0]["origin"], rm["origin"]);
    assert!(listed[3].get("origin").is_none(), "{}", listed[3]);
}

#[tokio::test]
async fn a_request_the_owner_allowed_says_so_and_a_denied_one_is_not_there() {
    let mut c = two_bots().await;
    let lead = c.app.call("bots.list", json!({})).await.expect("bots")[0].clone();
    owner_asks(&mut c, &lead, "Publish the site", 1).await;

    for (id, allow) in [("toolu_1", true), ("toolu_2", false)] {
        let input = json!({ "command": "git push" });
        c.lead_process
            .emit(stream::tool_use(id, "Bash", input.clone()))
            .await;
        let mut asking = Mcp::new(c.lead.addr, c.lead.token.clone());
        let args = json!({ "tool_name": "Bash", "input": input, "tool_use_id": id });
        let decision = tokio::spawn(async move { asking.tool("permission_prompt", args).await });
        let asked = loop {
            let changed = c.app.notification("chat.item").await;
            let body = &changed["item"]["body"];
            if body["kind"] == "approval" && body["status"] == "pending" {
                break body.clone();
            }
        };
        let answer = json!({ "approvalId": asked["approvalId"], "allow": allow });
        c.app
            .call("approvals.answer", answer)
            .await
            .expect("answer");
        decision.await.expect("task").expect("decision");
        let (output, failed) = if allow {
            ("pushed", false)
        } else {
            ("The owner denied this.", true)
        };
        c.lead_process
            .emit(stream::tool_result(id, output, failed))
            .await;
    }
    ran(&c, "toolu_3", "Bash", json!({ "command": "git status" })).await;

    let listed = actions(&mut c, &lead, 2).await;
    assert_eq!(listed.len(), 2, "{listed:?}");
    assert_eq!(listed[0]["allowed"], "already");
    assert_eq!(listed[1]["allowed"], "owner");
    assert_eq!(listed[1]["summary"], "git push");
    assert_eq!(listed[1]["origin"]["text"], "Publish the site");
}
