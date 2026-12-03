use serde_json::json;

use super::*;
use crate::protocol::{
    CalloutTone, CardDocument, CardItem, CardOption, ChatBody, DocumentKind, StepStatus,
};

fn blocks(value: serde_json::Value) -> Vec<CardBlock> {
    serde_json::from_value(value).expect("blocks")
}

fn decision() -> Vec<CardBlock> {
    blocks(json!([
        { "type": "heading", "text": " Where to sell " },
        { "type": "callout", "text": " The fair closes in May. " },
        { "type": "stats", "items": [{ "label": "Budget", "value": "R$ 12.400", "note": " " }] },
        { "type": "steps", "items": [
            { "title": "Photos", "status": "done" },
            { "title": "Texts", "text": "Two lines\nfor each", "status": "doing" },
        ] },
        { "type": "checklist", "items": [{ "text": "Bank account", "done": true }, { "text": "Logo" }] },
        { "type": "options", "items": [
            { "id": "shop", "title": "Own shop", "pros": ["Cheaper"], "cons": ["Slower"], "recommended": true },
            { "id": "market", "title": "Marketplace", "text": "Fees of 16%." },
        ] },
        { "type": "buttons", "buttons": [{ "id": "later", "label": "Decide later" }] },
    ]))
}

fn document(blocks: Vec<CardBlock>) -> CardItem {
    let (title, summary, blocks) =
        check_document("Store launch", "Two ways to sell.", blocks).expect("valid");
    CardItem {
        version: 1,
        title,
        blocks,
        answer: None,
        document: Some(CardDocument {
            kind: DocumentKind::Decision,
            summary,
        }),
    }
}

#[test]
fn a_document_is_tidied() {
    let (title, summary, kept) =
        check_document(" Store launch ", "  Two ways\n to sell.  ", decision()).expect("valid");
    assert_eq!(title, "Store launch");
    assert_eq!(summary, "Two ways to sell.");
    assert_eq!(
        kept[0],
        CardBlock::Heading {
            text: "Where to sell".into()
        }
    );
    // A highlight without a tone is a plain note.
    assert_eq!(
        kept[1],
        CardBlock::Callout {
            tone: CalloutTone::Info,
            title: None,
            text: "The fair closes in May.".into(),
        }
    );
    let CardBlock::Stats { items } = &kept[2] else {
        panic!("stats")
    };
    assert_eq!(items[0].note, None);
    let CardBlock::Steps { items } = &kept[3] else {
        panic!("steps")
    };
    assert_eq!(items[1].status, Some(StepStatus::Doing));
    assert_eq!(items[1].text.as_deref(), Some("Two lines\nfor each"));
    let CardBlock::Options { items } = &kept[5] else {
        panic!("options")
    };
    assert_eq!(items[0].id.as_deref(), Some("shop"));
    assert!(items[1].pros.is_empty());
}

#[test]
fn a_document_keeps_to_its_limits() {
    let fails = |summary: &str, blocks: Vec<CardBlock>| {
        check_document("Plan", summary, blocks)
            .expect_err("refused")
            .0
    };
    let text = |text: &str| CardBlock::Text { text: text.into() };
    assert!(fails(" ", vec![text("Hi")]).contains("summary"));
    assert!(fails(&"a".repeat(601), vec![text("Hi")]).contains("summary"));
    // A document holds more blocks than a card.
    assert!(check_document("Plan", "Short.", vec![text("Hi"); 60]).is_ok());
    assert!(fails("Short.", vec![text("Hi"); 61]).contains("a document takes 1 to 60 blocks"));
    assert!(
        check("Plan", vec![text("Hi"); 21])
            .expect_err("too many")
            .0
            .contains("a card takes 1 to 20 blocks")
    );
    let big = vec![text(&"a".repeat(4_000)); 17];
    assert!(fails("Short.", big).contains("under 64 KB"));
    let one = blocks(json!([{ "type": "options", "items": [{ "title": "Only" }] }]));
    assert!(fails("Short.", one).contains("options takes 2 to 6"));
    let two = blocks(json!([{ "type": "options", "items": [
        { "title": "A", "recommended": true }, { "title": "B", "recommended": true },
    ] }]));
    assert!(fails("Short.", two).contains("recommend one option"));
    let stats = blocks(
        json!([{ "type": "stats", "items": vec![json!({ "label": "N", "value": "1" }); 7] }]),
    );
    assert!(fails("Short.", stats).contains("stats takes 1 to 6"));
    let line = blocks(json!([{ "type": "checklist", "items": [{ "text": "two\nlines" }] }]));
    assert!(fails("Short.", line).contains("one line"));
}

#[test]
fn options_the_owner_can_choose_are_buttons() {
    // An option's id is a button's id: it cannot repeat.
    let same = blocks(json!([
        { "type": "buttons", "buttons": [{ "id": "a", "label": "A" }] },
        { "type": "options", "items": [{ "id": "a", "title": "A" }, { "title": "B" }] },
    ]));
    assert!(
        check_document("Plan", "Short.", same)
            .expect_err("repeated")
            .0
            .contains("used twice")
    );
    // And it counts toward the six buttons.
    let many = blocks(json!([
        { "type": "buttons", "buttons": [
            { "id": "b1", "label": "1" }, { "id": "b2", "label": "2" },
            { "id": "b3", "label": "3" }, { "id": "b4", "label": "4" },
        ] },
        { "type": "options", "items": [
            { "id": "o1", "title": "A" }, { "id": "o2", "title": "B" }, { "id": "o3", "title": "C" },
        ] },
    ]));
    assert!(
        check_document("Plan", "Short.", many)
            .expect_err("too many")
            .0
            .contains("at most 6 buttons")
    );
    let doc = document(decision());
    assert_eq!(
        answer(&doc, Some("shop"), None).expect("chosen"),
        (Some("shop".to_owned()), "Own shop".to_owned())
    );
    assert_eq!(
        answer(&doc, Some("later"), None).expect("pressed"),
        (Some("later".to_owned()), "Decide later".to_owned())
    );
    assert!(answer(&doc, Some("nope"), None).is_err());
}

#[test]
fn a_document_reads_as_markdown() {
    let text = as_markdown(&document(decision()));
    assert!(
        text.starts_with("**Store launch**\n\n_Two ways to sell._"),
        "{text}"
    );
    assert!(text.contains("### Where to sell"), "{text}");
    assert!(text.contains("> The fair closes in May."), "{text}");
    assert!(text.contains("- **Budget:** R$ 12.400"), "{text}");
    assert!(
        text.contains("1. **Photos** ✓\n2. **Texts**: Two lines for each"),
        "{text}"
    );
    assert!(text.contains("- [x] Bank account\n- [ ] Logo"), "{text}");
    assert!(
        text.contains("**Own shop** ★\n- + Cheaper\n- − Slower"),
        "{text}"
    );
    assert!(!text.contains("Decide later"), "{text}");
}

#[test]
fn a_document_has_its_own_conversation_line() {
    let doc = document(decision());
    let line = crate::chat::activity(&ChatBody::Card(doc.clone()), 5).expect("a line");
    assert_eq!(line.text, "Store launch");
    assert_eq!(line.tool.as_deref(), Some("show_document"));
    let card = CardItem {
        document: None,
        ..doc
    };
    let line = crate::chat::activity(&ChatBody::Card(card), 5).expect("a line");
    assert_eq!(line.tool, None);
}

#[test]
fn every_text_of_a_document_is_reached() {
    let mut doc = document(decision());
    let mut seen = Vec::new();
    each_text(&mut doc, |text| {
        seen.push(text.clone());
        text.make_ascii_uppercase();
    });
    for said in [
        "Store launch",
        "Two ways to sell.",
        "Where to sell",
        "R$ 12.400",
        "Logo",
    ] {
        assert!(seen.iter().any(|one| one == said), "{said} in {seen:?}");
    }
    for said in ["Own shop", "Cheaper", "Slower", "Fees of 16%."] {
        assert!(seen.iter().any(|one| one == said), "{said} in {seen:?}");
    }
    assert_eq!(doc.title, "STORE LAUNCH");
    let CardBlock::Options { items } = &doc.blocks[5] else {
        panic!("options")
    };
    assert_eq!(
        items[0],
        CardOption {
            id: Some("shop".into()),
            title: "OWN SHOP".into(),
            text: None,
            pros: vec!["CHEAPER".into()],
            cons: vec!["SLOWER".into()],
            recommended: true,
        }
    );
    // Labels of buttons are not texts.
    assert!(!seen.iter().any(|one| one == "Decide later"));
}

#[test]
fn pictures_are_checked_and_never_the_bots_own_file() {
    let shown = blocks(json!([
        { "type": "image", "path": " shots/home.png ", "caption": " The home page ",
          "file": { "path": "C:/secret.png", "name": "secret.png", "folder": "", "mediaType": "image/png",
                    "size": 1, "modifiedAt": 1, "writtenByBot": true } },
        { "type": "image", "path": "a.png", "caption": " " },
    ]));
    let (_, kept) = check("Pages", shown).expect("valid");
    assert_eq!(
        kept[0],
        CardBlock::Image {
            path: "shots/home.png".into(),
            caption: Some("The home page".into()),
            file: None,
        }
    );
    let CardBlock::Image { caption, .. } = &kept[1] else {
        panic!("image")
    };
    assert_eq!(*caption, None);
    let many = blocks(json!(vec![json!({ "type": "image", "path": "a.png" }); 11]));
    assert!(
        check("Pages", many)
            .expect_err("too many")
            .0
            .contains("at most 10 pictures")
    );
    let mut doc = document(blocks(json!([
        { "type": "image", "path": "shots/home.png", "caption": "Home" },
        { "type": "image", "path": "shots/cart.png" },
    ])));
    let text = as_markdown(&doc);
    assert!(text.contains("🖼 Home\n\n🖼 cart.png"), "{text}");
    each_text(&mut doc, |text| text.make_ascii_uppercase());
    let CardBlock::Image { caption, path, .. } = &doc.blocks[0] else {
        panic!("image")
    };
    assert_eq!(caption.as_deref(), Some("HOME"));
    assert_eq!(path, "shots/home.png");
}
