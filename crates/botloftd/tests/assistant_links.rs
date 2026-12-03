//! An assistant (spec 46) on the Connections page (spec 10.4): it links to
//! a crew and a crew to it like any place, and its `crew_roster`, alone,
//! still says which crews it reaches.

mod common;

use botloft_core::protocol::{BotState, LinkEnd};
use botloft_store::AccessKinds;
use common::TestDaemon;
use common::bots::ready_bot;
use common::mcp::Mcp;
use serde_json::{Value, json};

fn set(from: Value, to: Value) -> Value {
    json!({ "from": from, "to": to, "talk": true, "read": false, "edit": false })
}

#[tokio::test]
async fn an_assistant_links_to_a_crew_and_a_crew_to_it() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("blog");
    let (_, _, mut writer) = ready_bot(&t, &mut app, &blog, "Writer").await;
    // No crew: an assistant, alone in its hidden crew.
    let ana = app
        .call(
            "bots.create",
            json!({ "name": "Ana", "role": "Keeps the agenda", "instructions": "" }),
        )
        .await
        .expect("assistant");
    let process = t.process_of(&ana).await;
    t.until_state(&ana, BotState::Idle).await;
    let mut ana_mcp = Mcp::new(t.addr, process.env("BOTLOFT_BOT_TOKEN").expect("token"));
    let ana_end = json!({ "kind": "bot", "botId": ana["id"] });
    let blog_end = json!({ "kind": "crew", "crewId": blog["id"] });

    // The assistant reaches Blog: its roster, alone, says so.
    app.call("links.set", set(ana_end.clone(), blog_end.clone()))
        .await
        .expect("assistant to crew");
    let roster = ana_mcp
        .tool("crew_roster", json!({}))
        .await
        .expect("roster");
    assert_eq!(roster["alone"], true);
    assert_eq!(roster["other_crews"][0]["crew"], "Blog");
    assert_eq!(roster["other_crews"][0]["talk"], json!(["writer"]));
    ana_mcp
        .tool(
            "send_message",
            json!({ "to": "writer", "crew": "Blog", "body": "Hi" }),
        )
        .await
        .expect("to the writer");

    // Blog reaches the assistant: it shows by her name.
    app.call("links.set", set(blog_end, ana_end))
        .await
        .expect("crew to assistant");
    let roster = writer.tool("crew_roster", json!({})).await.expect("roster");
    assert_eq!(roster["other_crews"][0]["crew"], "Ana");
    assert_eq!(roster["other_crews"][0]["talk"], json!(["ana"]));
}

#[tokio::test]
async fn a_link_to_an_assistants_hidden_crew_is_kept_as_the_assistant() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("blog");
    let (_, _, writer) = ready_bot(&t, &mut app, &blog, "Writer").await;
    let ana = app
        .call(
            "bots.create",
            json!({ "name": "Ana", "role": "", "instructions": "" }),
        )
        .await
        .expect("assistant");
    let hidden = json!({ "kind": "crew", "crewId": ana["crewId"] });
    let ana_end = json!({ "kind": "bot", "botId": ana["id"] });

    // From the page, by its hidden crew: kept as the assistant, who it is.
    let links = app
        .call(
            "links.set",
            set(json!({ "kind": "crew", "crewId": blog["id"] }), hidden),
        )
        .await
        .expect("to the hidden crew");
    assert_eq!(links[0]["to"], ana_end);

    // From the chat: "always" for the whole of Ana is the assistant too, and
    // asking again finds it already there.
    let mut asking = Mcp::new(writer.addr, writer.token.clone());
    let waiting = tokio::spawn(async move {
        asking
            .tool(
                "ask_crew_access",
                json!({ "crew": "Ana", "access": ["talk", "read"], "why": "Notes." }),
            )
            .await
    });
    let asked = loop {
        let changed = app.notification("chat.item").await;
        let body = &changed["item"]["body"];
        if body["kind"] == "approval" && body["status"] == "pending" {
            break body.clone();
        }
    };
    let answer = json!({ "approvalId": asked["approvalId"], "allow": true,
        "input": json!({ "scope": "crew" }).to_string() });
    app.call("approvals.answer", answer).await.expect("answer");
    waiting.await.expect("task").expect("allowed");
    let links = app.call("links.list", Value::Null).await.expect("links");
    let from_writer: Vec<&Value> = links
        .as_array()
        .expect("links")
        .iter()
        .filter(|link| link["from"]["kind"] == "bot")
        .collect();
    assert_eq!(from_writer.len(), 1);
    assert_eq!(from_writer[0]["to"], ana_end);
    let mut again = Mcp::new(writer.addr, writer.token.clone());
    let already = again
        .tool(
            "ask_crew_access",
            json!({ "crew": "Ana", "access": ["read"], "why": "Notes." }),
        )
        .await
        .expect("already");
    assert!(
        already["note"]
            .as_str()
            .is_some_and(|note| note.contains("already")),
        "{already}"
    );
}

#[tokio::test]
async fn a_link_kept_by_the_hidden_crew_before_still_changes_and_goes() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let blog = app
        .call("crews.create", json!({ "name": "Blog" }))
        .await
        .expect("blog");
    let (writer, _, _) = ready_bot(&t, &mut app, &blog, "Writer").await;
    let ana = app
        .call(
            "bots.create",
            json!({ "name": "Ana", "role": "", "instructions": "" }),
        )
        .await
        .expect("assistant");
    let writer_end = json!({ "kind": "bot", "botId": writer["id"] });
    let hidden = json!({ "kind": "crew", "crewId": ana["crewId"] });
    // As the chat's "always the crew" for an assistant kept it before.
    let plant = || {
        let end = |value: &Value| serde_json::from_value::<LinkEnd>(value.clone()).expect("end");
        let kinds = AccessKinds {
            talk: true,
            read: true,
            edit: false,
        };
        t.daemon
            .store()
            .grant_crew_access(&end(&writer_end), &end(&hidden), kinds, 10)
            .expect("planted");
    };
    let page = |talk: bool| json!({ "from": writer_end, "to": hidden, "talk": talk, "read": false, "edit": false });

    // The page sends it back as it came: changed, it is the assistant's.
    plant();
    let links = app.call("links.set", page(true)).await.expect("changed");
    assert_eq!(links.as_array().map(Vec::len), Some(1), "{links}");
    assert_eq!(links[0]["to"], json!({ "kind": "bot", "botId": ana["id"] }));
    assert_eq!(links[0]["read"], false);

    // Its X takes it away, with the assistant's own.
    plant();
    let links = app.call("links.set", page(false)).await.expect("unlinked");
    assert_eq!(links, json!([]));
}
