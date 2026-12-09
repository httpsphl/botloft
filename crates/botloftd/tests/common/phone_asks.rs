//! A lead in a turn that asks the owner for permission, for the tests of
//! the requests the phone answers (spec 28.5).

use std::net::SocketAddr;

use botloftd::runtime::fake::FakeProcess;
use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::bots::ready_bot;
use super::mcp::Mcp;
use super::{Client, TestDaemon, stream};

/// A lead in a turn, ready to ask for permission: its process, where its
/// MCP server is and its token, and the lead itself.
pub async fn lead(t: &TestDaemon, app: &mut Client) -> (FakeProcess, (SocketAddr, String), Value) {
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, mcp) = ready_bot(t, app, &crew, "Lead").await;
    app.call("messages.send", json!({ "botId": bot["id"], "body": "Go" }))
        .await
        .expect("send");
    let lines = process.wait_lines(1).await;
    process
        .emit(stream::replay(lines.last().expect("line")))
        .await;
    (process, (mcp.addr, mcp.token.clone()), bot)
}

/// Claude Code asks for permission; the decision comes out of the handle.
pub async fn ask(
    process: &FakeProcess,
    at: &(SocketAddr, String),
    id: &str,
    tool: &str,
    input: &Value,
) -> JoinHandle<Value> {
    process
        .emit(stream::tool_use(id, tool, input.clone()))
        .await;
    let mut mcp = Mcp::new(at.0, at.1.clone());
    let args = json!({ "tool_name": tool, "input": input, "tool_use_id": id });
    tokio::spawn(async move { mcp.tool("permission_prompt", args).await.expect("decision") })
}
