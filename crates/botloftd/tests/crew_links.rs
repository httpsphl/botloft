//! Links between crews on the Connections page (spec 10.4): the owner links
//! a whole crew, or one agent, to another crew or agent, for talking and
//! for files; every bot of a linked crew reaches, newcomers too, and its
//! `crew_roster` says so. The owner's "always" in the chat is a link too.

mod common;

use common::bots::{ready_bot, text_of};
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

struct Crews {
    t: TestDaemon,
    app: Client,
    ops: Value,
    blog: Value,
    scout: Value,
    scout_mcp: Mcp,
    writer: Value,
    writer_mcp: Mcp,
    writer_process: botloftd::runtime::fake::FakeProcess,
}

/// "Ops" with @scout; "Blog" with @writer and @editor.
async fn crews() -> Crews {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let ops = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("ops");
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("blog");
    let (scout, _, scout_mcp) = ready_bot(&t, &mut app, &ops, "Scout").await;
    let (writer, writer_process, writer_mcp) = ready_bot(&t, &mut app, &blog, "Writer").await;
    ready_bot(&t, &mut app, &blog, "Editor").await;
    Crews {
        t,
        app,
        ops,
        blog,
        scout,
        scout_mcp,
        writer,
        writer_mcp,
        writer_process,
    }
}

fn crew(crew: &Value) -> Value {
    json!({ "kind": "crew", "crewId": crew["id"] })
}

fn bot(bot: &Value) -> Value {
    json!({ "kind": "bot", "botId": bot["id"] })
}

fn set(from: Value, to: Value, kinds: &[&str]) -> Value {
    json!({
        "from": from,
        "to": to,
        "talk": kinds.contains(&"talk"),
        "read": kinds.contains(&"read"),
        "edit": kinds.contains(&"edit"),
    })
}

fn note(to: &str, body: &str) -> Value {
    json!({ "to": to, "crew": "Blog", "body": body })
}

fn handles(list: &Value) -> Vec<&str> {
    let mut handles: Vec<&str> = list
        .as_array()
        .expect("handles")
        .iter()
        .filter_map(Value::as_str)
        .collect();
    handles.sort_unstable();
    handles
}

#[tokio::test]
async fn a_linked_crew_talks_to_the_other_and_so_do_its_newcomers() {
    let mut c = crews().await;
    let none = c.app.call("links.list", Value::Null).await.expect("list");
    assert_eq!(none, json!([]));

    let links = c
        .app
        .call("links.set", set(crew(&c.ops), crew(&c.blog), &["talk"]))
        .await
        .expect("link");
    assert_eq!(links[0]["from"], crew(&c.ops));
    assert_eq!(links[0]["to"], crew(&c.blog));
    assert_eq!(
        (links[0]["talk"].clone(), links[0]["read"].clone()),
        (json!(true), json!(false))
    );
    let since = links[0]["createdAt"].as_i64().expect("since");
    assert_eq!(c.app.notification("links.changed").await, links);

    // The roster says where the bot reaches, and it writes there.
    let roster = c
        .scout_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    let reached = &roster["other_crews"][0];
    assert_eq!(reached["crew"], "Blog");
    assert_eq!(handles(&reached["talk"]), ["editor", "writer"]);
    assert_eq!(reached["read"], json!([]));
    c.scout_mcp
        .tool("send_message", note("writer", "Send me the post."))
        .await
        .expect("sent");
    let lines = c.writer_process.wait_lines(1).await;
    assert!(text_of(&lines[0]).starts_with("[botloft] from @scout of crew Ops"));
    let files = c
        .scout_mcp
        .tool("crew_files", json!({ "crew": "Blog" }))
        .await
        .expect_err("talking only");
    assert!(files.contains("cannot read"), "{files}");

    // An agent that joins Ops later reaches Blog too. Blog's agents may write
    // back to whoever reaches them, but they do not reach Ops: their roster
    // does not list it, and its files stay closed.
    let (_, _, mut ranger) = ready_bot(&c.t, &mut c.app, &c.ops, "Ranger").await;
    ranger
        .tool("send_message", note("editor", "Hello from Ops."))
        .await
        .expect("newcomer");
    c.writer_mcp
        .tool(
            "send_message",
            json!({ "to": "ranger", "crew": "Ops", "body": "Hi" }),
        )
        .await
        .expect("an answer");
    let own = c
        .writer_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    assert_eq!(own["other_crews"], json!([]));
    let closed = c
        .writer_mcp
        .tool("crew_files", json!({ "crew": "Ops" }))
        .await
        .expect_err("one way");
    assert!(closed.contains("cannot read"), "{closed}");

    // Files too now, and the link keeps its time.
    let links = c
        .app
        .call(
            "links.set",
            set(crew(&c.ops), crew(&c.blog), &["talk", "edit"]),
        )
        .await
        .expect("files");
    assert_eq!(links[0]["read"], true);
    assert_eq!(links[0]["createdAt"], since);
    c.scout_mcp
        .tool("crew_files", json!({ "crew": "Blog" }))
        .await
        .expect("files");

    // Nothing allowed takes the link away.
    let left = c
        .app
        .call("links.set", set(crew(&c.ops), crew(&c.blog), &[]))
        .await
        .expect("unlink");
    assert_eq!(left, json!([]));
    let refused = c
        .scout_mcp
        .tool("send_message", note("editor", "Hi"))
        .await
        .expect_err("unlinked");
    assert!(refused.contains("cannot reach"), "{refused}");
    let roster = c
        .scout_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    assert_eq!(roster["other_crews"], json!([]));
}

#[tokio::test]
async fn one_agent_can_be_linked_and_a_crew_not_to_itself() {
    let mut c = crews().await;
    c.app
        .call("links.set", set(bot(&c.scout), bot(&c.writer), &["talk"]))
        .await
        .expect("one agent");
    let roster = c
        .scout_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    assert_eq!(handles(&roster["other_crews"][0]["talk"]), ["writer"]);
    c.scout_mcp
        .tool("send_message", note("writer", "Hi"))
        .await
        .expect("to the writer");
    let refused = c
        .scout_mcp
        .tool("send_message", note("editor", "Hi"))
        .await
        .expect_err("not the editor");
    assert!(refused.contains("cannot reach"), "{refused}");

    // Both ends in one crew, and an end that does not exist.
    let same = c
        .app
        .call("links.set", set(crew(&c.ops), bot(&c.scout), &["talk"]))
        .await
        .expect_err("same crew");
    assert!(same.message.contains("same crew"), "{}", same.message);
    let gone = json!({ "kind": "bot", "botId": "bot_01JAAAAAAAAAAAAAAAAAAAAAAA" });
    assert!(
        c.app
            .call("links.set", set(crew(&c.ops), gone, &["talk"]))
            .await
            .is_err()
    );
}

#[tokio::test]
async fn the_owners_always_in_the_chat_shows_as_a_link() {
    let mut c = crews().await;
    let mut asking = Mcp::new(c.scout_mcp.addr, c.scout_mcp.token.clone());
    let waiting = tokio::spawn(async move {
        asking
            .tool(
                "ask_crew_access",
                json!({ "crew": "Blog", "access": ["talk"], "why": "Weekly report." }),
            )
            .await
    });
    let asked = loop {
        let changed = c.app.notification("chat.item").await;
        let body = &changed["item"]["body"];
        if body["kind"] == "approval" && body["status"] == "pending" {
            break body.clone();
        }
    };
    let answer = json!({ "approvalId": asked["approvalId"], "allow": true,
        "input": json!({ "scope": "crew" }).to_string() });
    c.app
        .call("approvals.answer", answer)
        .await
        .expect("answer");
    waiting.await.expect("task").expect("allowed");
    let links = c.app.notification("links.changed").await;
    assert_eq!(links[0]["from"], bot(&c.scout));
    assert_eq!(links[0]["to"], crew(&c.blog));
    // The bot's own details list it, as before.
    let own = c
        .app
        .call("crewAccess.list", json!({ "botId": c.scout["id"] }))
        .await
        .expect("own");
    assert_eq!(own[0]["crewName"], "Blog");
}
