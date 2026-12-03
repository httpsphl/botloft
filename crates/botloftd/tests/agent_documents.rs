//! Documents a bot shows (spec 48): `show_document` puts a card with a kind
//! and a summary in the chat, shows it again in place, and an option the
//! owner chooses reaches the bot like a card's button.

mod common;

use common::bots::{ready_bot, text_of};
use common::mcp::Mcp;
use common::{Client, TestDaemon};
use serde_json::{Value, json};

async fn one_bot() -> (
    TestDaemon,
    Client,
    Value,
    botloftd::runtime::fake::FakeProcess,
    Mcp,
) {
    let t = TestDaemon::start_supervised().await;
    let mut app = t.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, mcp) = ready_bot(&t, &mut app, &crew, "Scout").await;
    (t, app, bot, process, mcp)
}

fn decision() -> Value {
    json!({
        "kind": "decision",
        "title": "Store launch",
        "summary": "  Two ways to sell;\n the own shop is cheaper.  ",
        "blocks": [
            { "type": "heading", "text": "Where to sell" },
            { "type": "stats", "items": [{ "label": "Budget", "value": "R$ 12.400" }] },
            { "type": "steps", "items": [{ "title": "Photos", "status": "done" }, { "title": "Texts" }] },
            { "type": "table", "columns": ["Fee", "Sold"], "rows": [["16%", 12]] },
            { "type": "options", "items": [
                { "id": "shop", "title": "Own shop", "pros": ["Cheaper"], "recommended": true },
                { "id": "market", "title": "Marketplace", "cons": ["Fees"] },
            ] },
        ],
    })
}

async fn item(app: &mut Client, bot: &Value, id: &str) -> Value {
    let history = app
        .call("chat.history", json!({ "botId": bot["id"] }))
        .await
        .expect("history");
    history
        .as_array()
        .expect("items")
        .iter()
        .find(|item| item["id"] == id)
        .cloned()
        .expect("the document")
}

#[tokio::test]
async fn a_document_is_shown_and_an_option_answers_it() {
    let (_t, mut app, bot, process, mut mcp) = one_bot().await;
    let shown = mcp.tool("show_document", decision()).await.expect("shown");
    let id = shown["card_id"].as_str().expect("id").to_owned();
    assert_eq!(shown["version"], 1);
    assert!(
        shown["note"]
            .as_str()
            .expect("note")
            .contains("show_document"),
        "{shown}"
    );

    let doc = item(&mut app, &bot, &id).await;
    assert_eq!(doc["body"]["kind"], "card");
    assert_eq!(doc["body"]["title"], "Store launch");
    assert_eq!(
        doc["body"]["document"],
        json!({ "kind": "decision", "summary": "Two ways to sell; the own shop is cheaper." })
    );
    assert_eq!(doc["body"]["blocks"][0]["type"], "heading");
    assert_eq!(doc["body"]["blocks"][3]["rows"], json!([["16%", "12"]]));
    assert_eq!(doc["body"]["blocks"][4]["items"][0]["recommended"], true);
    let lines = app.call("bots.list", json!({})).await.expect("bots");
    assert_eq!(lines[0]["lastActivity"]["kind"], "card");
    assert_eq!(lines[0]["lastActivity"]["tool"], "show_document");
    assert_eq!(lines[0]["lastActivity"]["text"], "Store launch");

    let answered = app
        .call(
            "chat.act",
            json!({ "itemId": id, "version": 1, "button": "shop" }),
        )
        .await
        .expect("chosen");
    assert_eq!(answered["body"]["answer"]["button"], "shop");
    assert_eq!(answered["body"]["answer"]["text"], "Own shop");
    // The answer keeps it a document.
    assert_eq!(answered["body"]["document"]["kind"], "decision");
    let lines = process.wait_lines(1).await;
    assert_eq!(
        text_of(&lines[0]),
        format!("Answer on your card {id} \"Store launch\":\n\nOwn shop")
    );
}

#[tokio::test]
async fn a_document_shown_again_stays_a_document() {
    let (_t, mut app, bot, _process, mut mcp) = one_bot().await;
    let shown = mcp.tool("show_document", decision()).await.expect("shown");
    let id = shown["card_id"].as_str().expect("id").to_owned();
    let mut changed = decision();
    changed["document"] = json!(id);
    changed["kind"] = json!("plan");
    changed["summary"] = json!("The own shop it is.");
    let again = mcp
        .tool("show_document", changed)
        .await
        .expect("shown again");
    assert_eq!(again["card_id"], id);
    assert_eq!(again["version"], 2);
    let doc = item(&mut app, &bot, &id).await;
    assert_eq!(doc["body"]["version"], 2);
    assert_eq!(doc["body"]["document"]["kind"], "plan");
    assert_eq!(doc["body"]["document"]["summary"], "The own shop it is.");

    // A card stays a card, and a document a document.
    let as_card = json!({ "card": id, "title": "X", "blocks": [{ "type": "text", "text": "Hi" }] });
    let err = mcp
        .tool("show_card", as_card)
        .await
        .expect_err("a document");
    assert!(err.contains("is a document"), "{err}");
    let card = mcp
        .tool(
            "show_card",
            json!({ "title": "X", "blocks": [{ "type": "text", "text": "Hi" }] }),
        )
        .await
        .expect("a card");
    let mut over = decision();
    over["document"] = card["card_id"].clone();
    let err = mcp.tool("show_document", over).await.expect_err("a card");
    assert!(err.contains("is a card"), "{err}");

    let mut bad = decision();
    bad["document"] = json!("doc_nope");
    let err = mcp.tool("show_document", bad).await.expect_err("bad id");
    assert!(err.contains("card_id show_document gave you"), "{err}");
    let mut empty = decision();
    empty["summary"] = json!(" ");
    let err = mcp
        .tool("show_document", empty)
        .await
        .expect_err("no summary");
    assert!(err.contains("summary"), "{err}");
    let mut kind = decision();
    kind["kind"] = json!("poem");
    let err = mcp.tool("show_document", kind).await.expect_err("no kind");
    assert!(err.contains("poem"), "{err}");
}

#[tokio::test]
async fn the_bots_documents_are_listed_newest_first() {
    let (_t, mut app, bot, _process, mut mcp) = one_bot().await;
    let first = mcp.tool("show_document", decision()).await.expect("first");
    mcp.tool(
        "show_card",
        json!({ "title": "Not a document", "blocks": [{ "type": "text", "text": "Hi" }] }),
    )
    .await
    .expect("a card");
    let mut plan = decision();
    plan["kind"] = json!("plan");
    plan["title"] = json!("Launch plan");
    let second = mcp.tool("show_document", plan).await.expect("second");

    let listed = app
        .call("documents.list", json!({ "botId": bot["id"] }))
        .await
        .expect("listed");
    let ids: Vec<_> = listed
        .as_array()
        .expect("items")
        .iter()
        .map(|item| item["id"].clone())
        .collect();
    assert_eq!(ids, [second["card_id"].clone(), first["card_id"].clone()]);
    assert_eq!(listed[0]["body"]["document"]["kind"], "plan");

    let unknown = app
        .call(
            "documents.list",
            json!({ "botId": "bot_01JAAAAAAAAAAAAAAAAAAAAAAA" }),
        )
        .await
        .expect_err("no such bot");
    assert_eq!(unknown.code, -32002);
}

#[tokio::test]
async fn pictures_are_the_bots_files_found_by_the_daemon() {
    let (_t, mut app, bot, _process, mut mcp) = one_bot().await;
    let workspace = std::path::PathBuf::from(bot["workspace"].as_str().expect("workspace"));
    std::fs::create_dir_all(workspace.join("shots")).expect("dirs");
    std::fs::write(workspace.join("shots/home.png"), b"png").expect("png");
    std::fs::write(workspace.join("notes.txt"), b"text").expect("txt");

    let mut doc = decision();
    doc["blocks"] = json!([
        { "type": "image", "path": "shots/home.png", "caption": "The home page",
          "file": { "path": "C:/elsewhere/secret.png", "name": "secret.png", "folder": "",
                    "mediaType": "image/png", "size": 1, "modifiedAt": 1, "writtenByBot": true } },
    ]);
    let shown = mcp.tool("show_document", doc).await.expect("shown");
    let item = item(&mut app, &bot, shown["card_id"].as_str().expect("id")).await;
    let picture = &item["body"]["blocks"][0];
    assert_eq!(picture["caption"], "The home page");
    // The daemon's file, not the bot's word for it.
    assert_eq!(picture["file"]["name"], "home.png");
    assert_eq!(picture["file"]["size"], 3);
    let path = picture["path"].as_str().expect("path");
    assert!(std::path::Path::new(path).is_absolute(), "{path}");
    assert_eq!(picture["file"]["path"], picture["path"]);

    let mut text = decision();
    text["blocks"] = json!([{ "type": "image", "path": "notes.txt" }]);
    let err = mcp
        .tool("show_document", text)
        .await
        .expect_err("not a picture");
    assert!(err.contains("notes.txt is not a picture"), "{err}");
    let mut gone = decision();
    gone["blocks"] = json!([{ "type": "image", "path": "shots/nope.png" }]);
    let err = mcp.tool("show_document", gone).await.expect_err("no file");
    assert!(err.contains("the picture shots/nope.png"), "{err}");
}
