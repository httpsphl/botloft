//! An assistant (spec 46) on the Connections page (spec 10.4): it links to
//! a crew and a crew to it like any place, and its `crew_roster`, alone,
//! still says which crews it reaches.

mod common;

use botloft_core::protocol::BotState;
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
