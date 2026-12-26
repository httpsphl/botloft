//! The pictures an engine makes (spec 8.4, 30.3): shown as they are made,
//! kept in the agent's folder and shown in the same place once they are
//! ready, on a FakeRuntime.

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use botloft_core::protocol::{AgentKind, BotsCreateParams, ChatBody, ToolItem, ToolStatus};
use botloftd::runtime::fake::FakeProcess;
use botloftd::service::bots;
use common::agy::{self, Agy, answer, says};
use serde_json::{Value, json};

const JPG: &[u8] = &[0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4];

/// Where `agy` leaves the pictures of the conversation `s-1`.
fn brain(process: &FakeProcess) -> PathBuf {
    let dir = process
        .spec
        .cwd
        .join(".botloft/agy-home/.gemini/antigravity-cli/brain/s-1");
    std::fs::create_dir_all(dir.join(".system_generated/messages")).expect("dir");
    dir
}

async fn draws(process: &FakeProcess, id: &str, prompt: &str) {
    let args = json!({ "Prompt": prompt, "Role": "Artist", "TypeName": "image-generator" });
    agy::calls(process, id, "invoke_subagent", args).await;
    // `agy` calls it done before the helper even starts.
    agy::called(process, id, "completed", "").await;
}

fn pictures(agy: &Agy) -> Vec<ToolItem> {
    let items = agy.items().into_iter();
    items
        .filter_map(|body| match body {
            ChatBody::Tool(tool) if tool.name == "GenerateImage" => Some(tool),
            _ => None,
        })
        .collect()
}

async fn picture(agy: &Agy, status: ToolStatus) -> ToolItem {
    agy.item(|body| match body {
        ChatBody::Tool(tool) if tool.name == "GenerateImage" && tool.status == status => Some(tool),
        _ => None,
    })
    .await
}

fn shown(tool: &ToolItem) -> Value {
    let answer: Value =
        serde_json::from_str(tool.output.as_deref().expect("an answer")).expect("json");
    answer["shown"][0].clone()
}

#[tokio::test(start_paused = true)]
async fn a_picture_is_shown_while_it_is_made_and_then_itself() {
    let (agy, process, prompt) = Agy::busy("draw a kitten").await;
    let brain = brain(&process);
    draws(&process, "c-1", "A 16:9 picture of a kitten").await;
    let making = picture(&agy, ToolStatus::Running).await;
    assert_eq!(making.summary, "A 16:9 picture of a kitten");
    let input: Value = serde_json::from_str(&making.input).expect("json");
    assert_eq!(input["aspect_ratio"], "16:9");
    // What it writes while it waits says nothing.
    says(&process, "...").await;
    tokio::time::sleep(Duration::from_secs(5)).await;
    assert_eq!(pictures(&agy)[0].status, ToolStatus::Running);

    std::fs::write(brain.join("kitten_1798302460994.jpg"), JPG).expect("picture");
    let done = picture(&agy, ToolStatus::Done).await;
    let file = shown(&done);
    assert_eq!(file["name"], "kitten_1798302460994.jpg");
    assert_eq!(file["mediaType"], "image/jpeg");
    let kept = process
        .spec
        .cwd
        .join("images")
        .join("kitten_1798302460994.jpg");
    assert_eq!(std::fs::read(&kept).expect("kept"), JPG);
    assert!(agy.replies().is_empty(), "{:?}", agy.replies());

    says(&process, "\n\nIt sleeps by the window.").await;
    answer(&process, &prompt, json!({ "stopReason": "end_turn" })).await;
    agy.turn().await;
    assert_eq!(agy.replies(), ["It sleeps by the window."]);
    assert_eq!(pictures(&agy).len(), 1);
}

#[tokio::test(start_paused = true)]
async fn a_picture_that_does_not_come_ends_with_its_helper_or_with_the_turn() {
    let (agy, process, prompt) = Agy::busy("draw two").await;
    let brain = brain(&process);
    draws(&process, "c-1", "A bread").await;
    let report = json!({ "content": "No capacity (HTTP 503).",
        "renderDetails": { "messageTitle": "Message from Artist (image-generator)" } });
    let reports = brain.join(".system_generated/messages");
    std::fs::write(reports.join("m-1.json"), report.to_string()).expect("report");
    let failed = picture(&agy, ToolStatus::Failed).await;
    assert_eq!(failed.output.as_deref(), Some("No capacity (HTTP 503)."));

    draws(&process, "c-2", "A cake").await;
    picture(&agy, ToolStatus::Running).await;
    says(&process, "I could not make it.").await;
    answer(&process, &prompt, json!({ "stopReason": "end_turn" })).await;
    agy.turn().await;
    let states: Vec<ToolStatus> = pictures(&agy).iter().map(|tool| tool.status).collect();
    assert_eq!(states, [ToolStatus::Failed, ToolStatus::Failed]);
}

#[tokio::test(start_paused = true)]
async fn what_is_no_picture_is_not_shown_as_one() {
    let (agy, process, _) = Agy::busy("draw").await;
    let brain = brain(&process);
    draws(&process, "c-1", "A bread").await;
    std::fs::write(brain.join("bread_1.jpg"), b"<html>").expect("file");
    picture(&agy, ToolStatus::Failed).await;
    assert!(!process.spec.cwd.join("images").exists());
}

#[tokio::test(start_paused = true)]
async fn a_mate_looks_at_a_picture_without_asking_the_owner() {
    let (agy, process, _) = Agy::busy("draw").await;
    let brain = brain(&process);
    draws(&process, "c-1", "A bread").await;
    std::fs::write(brain.join("bread_1.jpg"), JPG).expect("picture");
    picture(&agy, ToolStatus::Done).await;
    let kept = process.spec.cwd.join("images/bread_1.jpg");
    let notes = process.spec.cwd.join("notes.txt");
    std::fs::write(&notes, "private").expect("notes");

    let crew = agy
        .daemon
        .store()
        .bot(&agy.bot)
        .expect("read")
        .expect("bot")
        .crew_id;
    let mate = BotsCreateParams {
        crew_id: Some(crew),
        name: "Mate".into(),
        role: String::new(),
        instructions: String::new(),
        color: None,
        shape: None,
        model: None,
        agent: Some(AgentKind::Agy),
        lead: None,
    };
    bots::create(&agy.daemon, mate).expect("mate");
    let mate = agy.runtime.process(2).await;
    agy::handshake(&mate, "s-2").await;
    let read = |path: &Path| json!({ "Path": path.to_string_lossy() });
    agy::asks(&mate, "1", "t-1", "read_file", read(&kept)).await;
    let answer = agy::answer_to(&mate, "1").await;
    assert_eq!(answer["result"]["outcome"]["optionId"], "allow");
    // Anything else of another's folder is for the owner to say.
    agy::asks(&mate, "2", "t-2", "read_file", read(&notes)).await;
    agy::asks(&mate, "3", "t-3", "write_file", read(&kept)).await;
    tokio::time::sleep(Duration::from_secs(2)).await;
    let answered = |id: &str| mate.input_lines().iter().any(|line| line["id"] == id);
    assert!(!answered("2") && !answered("3"));
}
