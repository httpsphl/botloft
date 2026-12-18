//! The library (spec 51): what every agent made, in one list, each file once
//! and with whose it is.

mod common;

use std::fs;
use std::path::{Path, PathBuf};

use common::bots::ready_bot;
use common::{Client, TestDaemon, stream};
use serde_json::{Value, json};

fn put(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().expect("parent")).expect("dirs");
    fs::write(path, text).expect("write");
}

fn workspace(bot: &Value) -> PathBuf {
    PathBuf::from(bot["workspace"].as_str().expect("workspace"))
}

/// The library's entry for the file called `name`.
fn file<'a>(library: &'a Value, name: &str) -> Option<&'a Value> {
    let mut found = library["files"]
        .as_array()
        .expect("files")
        .iter()
        .filter(|entry| entry["file"]["name"] == name);
    let first = found.next();
    assert!(found.next().is_none(), "{name} is listed once");
    first
}

/// The library once the write of `name` was recorded as an agent's.
async fn until_own(app: &mut Client, name: &str) -> Value {
    for _ in 0..100 {
        let library = app.call("library.list", Value::Null).await.expect("list");
        if file(&library, name).is_some_and(|entry| entry["own"] == true) {
            return library;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    panic!("{name} never became an agent's");
}

#[tokio::test]
async fn every_crews_files_come_once_with_whose_they_are() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let ops = json!({ "name": "Ops" });
    let ops = app.call("crews.create", ops).await.expect("crew");
    let (scout, _, _mcp) = ready_bot(&t, &mut app, &ops, "Scout").await;
    let (writer, process, _mcp) = ready_bot(&t, &mut app, &ops, "Writer").await;
    let blog = json!({ "name": "Blog" });
    let blog = app.call("crews.create", blog).await.expect("crew");
    let (editor, _, _mcp) = ready_bot(&t, &mut app, &blog, "Editor").await;

    let work = workspace(&scout)
        .parent()
        .expect("crew folder")
        .join("shared");
    put(&work.join("report.pdf"), "pdf");
    put(&work.join("draft.md"), "draft");
    put(&workspace(&scout).join("notes.md"), "notes");
    put(&workspace(&scout).join("CLAUDE.md"), "memory");
    put(&workspace(&editor).join("cover.png"), "png");
    // What an agent keeps by topic, and the rules another engine reads.
    put(&workspace(&writer).join("memory/clients.md"), "memory");
    put(&workspace(&writer).join("AGENTS.md"), "rules");
    for path in [
        work.join("draft.md"),
        workspace(&writer).join("CLAUDE.md"),
        workspace(&writer).join("memory/clients.md"),
    ] {
        let input = json!({ "file_path": path, "content": "x" });
        let id = format!("toolu_{}", path.display());
        process.emit(stream::tool_use(&id, "Write", input)).await;
    }

    let library = until_own(&mut app, "draft.md").await;
    // Nobody is known to have made it: the crew's, read through one of it.
    let report = file(&library, "report.pdf").expect("report");
    assert_eq!(report["own"], false);
    assert_eq!(report["crewId"], ops["id"]);
    // In the folder both share, and Writer's since its call wrote it.
    let draft = file(&library, "draft.md").expect("draft");
    assert_eq!(draft["botId"], writer["id"]);
    assert_eq!(draft["file"]["writtenByBot"], true);
    let notes = file(&library, "notes.md").expect("notes");
    assert_eq!(notes["botId"], scout["id"]);
    assert_eq!(notes["file"]["writtenByBot"], false);
    let cover = file(&library, "cover.png").expect("cover");
    assert_eq!(cover["crewId"], blog["id"]);
    // An agent's memory is not something it made, even when it wrote it.
    for name in ["CLAUDE.md", "clients.md", "AGENTS.md"] {
        assert!(file(&library, name).is_none(), "{name}");
    }

    // Whoever the library names can read the file.
    for entry in library["files"].as_array().expect("files") {
        let read = json!({ "botId": entry["botId"], "path": entry["file"]["path"] });
        app.call("files.read", read).await.expect("readable");
    }

    // An archived crew's files leave with it.
    let archive = json!({ "crewId": blog["id"] });
    app.call("crews.archive", archive).await.expect("archived");
    let library = app.call("library.list", Value::Null).await.expect("list");
    assert!(file(&library, "cover.png").is_none());
}

#[tokio::test]
async fn the_documents_of_every_crew_come_newest_first() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let mut bots = Vec::new();
    for (crew, name) in [("Ops", "Scout"), ("Blog", "Editor")] {
        let crew = json!({ "name": crew });
        let crew = app.call("crews.create", crew).await.expect("crew");
        let (bot, _, mut mcp) = ready_bot(&t, &mut app, &crew, name).await;
        let shown = json!({
            "kind": "report",
            "title": format!("{name}'s week"),
            "summary": "What was done.",
            "blocks": [{ "type": "text", "text": "All of it." }],
        });
        mcp.tool("show_document", shown).await.expect("shown");
        // A card that is no document stays out.
        let card = json!({ "title": "Pick", "blocks": [{ "type": "text", "text": "One." }] });
        mcp.tool("show_card", card).await.expect("card");
        bots.push(bot);
    }

    let library = app.call("library.list", Value::Null).await.expect("list");
    let documents = library["documents"].as_array().expect("documents");
    let titles: Vec<_> = documents
        .iter()
        .map(|item| &item["body"]["title"])
        .collect();
    assert_eq!(titles, ["Editor's week", "Scout's week"]);

    let gone = json!({ "botId": bots[1]["id"] });
    app.call("bots.archive", gone).await.expect("archived");
    let library = app.call("library.list", Value::Null).await.expect("list");
    assert_eq!(library["documents"].as_array().expect("documents").len(), 1);
}

#[tokio::test]
async fn an_assistants_memory_is_not_one_of_its_files() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let nina = json!({ "name": "Nina", "role": "", "instructions": "" });
    let nina = app.call("bots.create", nina).await.expect("assistant");
    // It works in its own folder, with no crew (spec 46.2).
    put(&workspace(&nina).join("CLAUDE.md"), "memory");
    put(
        &workspace(&nina).join("attachments/2026-01-01/sent.png"),
        "png",
    );
    put(&workspace(&nina).join("budget.csv"), "a,b");

    let library = app.call("library.list", Value::Null).await.expect("list");
    let budget = file(&library, "budget.csv").expect("budget");
    assert_eq!(budget["botId"], nina["id"]);
    assert_eq!(budget["own"], true);
    assert_eq!(library["files"].as_array().expect("files").len(), 1);

    let list = json!({ "botId": nina["id"] });
    let files = app.call("files.list", list).await.expect("files");
    assert_eq!(files.as_array().expect("files").len(), 1, "{files}");
}

#[tokio::test]
async fn in_a_folder_of_the_owners_only_files_to_open_count_as_the_crews() {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let project = tempfile::tempdir().expect("project");
    let crew = json!({ "name": "Ops", "workFolder": project.path() });
    let crew = app.call("crews.create", crew).await.expect("crew");
    let (scout, process, _mcp) = ready_bot(&t, &mut app, &crew, "Scout").await;
    put(&project.path().join("src/main.rs"), "fn main() {}");
    put(&project.path().join("src/made.rs"), "fn made() {}");
    put(&project.path().join("chart.png"), "png");
    let made = project.path().join("src/made.rs");
    let input = json!({ "file_path": made, "content": "x" });
    process
        .emit(stream::tool_use("toolu_1", "Write", input))
        .await;

    let library = until_own(&mut app, "made.rs").await;
    assert_eq!(
        file(&library, "made.rs").expect("made")["botId"],
        scout["id"]
    );
    assert_eq!(file(&library, "chart.png").expect("chart")["own"], false);
    assert!(
        file(&library, "main.rs").is_none(),
        "the owner's own source"
    );
}
