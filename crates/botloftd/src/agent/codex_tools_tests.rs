//! Tests of what a Codex item is in the chat (`codex_tools.rs`). The shapes
//! are what Codex 0.165 sent on 2026-12-23.

use super::*;

fn change(path: &str, kind: Value, diff: &str) -> Value {
    json!({ "path": path, "kind": kind, "diff": diff })
}

fn patch(changes: &[Value]) -> Vec<(String, String, Value)> {
    of(&json!({ "type": "fileChange", "id": "p", "changes": changes }))
        .into_iter()
        .map(|tool| (tool.id, tool.name, tool.input))
        .collect()
}

#[test]
fn a_patch_is_one_tool_for_each_file_with_what_changes_in_it() {
    let update = json!({ "type": "update", "move_path": null });
    let tools = patch(&[
        change("w/new.txt", json!({ "type": "add" }), "one\ntwo\n"),
        change(
            "w/old.txt",
            update.clone(),
            "@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n",
        ),
        change("w/gone.txt", json!({ "type": "delete" }), "bye\n"),
        change(
            "w/long.txt",
            update,
            "@@ -1 +1,2 @@\n-a\n+b\n+c\n@@ -9,2 +10 @@\n x\n-y\n\\ No newline at end of file\n",
        ),
    ]);
    let expected = [
        (
            "p",
            "Write",
            json!({ "file_path": "w/new.txt", "content": "one\ntwo\n" }),
        ),
        (
            "p#1",
            "Edit",
            json!({
                "file_path": "w/old.txt",
                "old_string": "one\ntwo\nthree",
                "new_string": "one\nTWO\nthree",
            }),
        ),
        ("p#2", "Delete", json!({ "file_path": "w/gone.txt" })),
        (
            "p#3",
            "MultiEdit",
            json!({
                "file_path": "w/long.txt",
                "edits": [
                    { "old_string": "a", "new_string": "b\nc" },
                    { "old_string": "x\ny", "new_string": "x" },
                ],
            }),
        ),
    ];
    let expected = expected.map(|(id, name, input)| (id.to_owned(), name.to_owned(), input));
    assert_eq!(tools, expected);
}

#[test]
fn a_moved_file_is_the_new_one_and_the_old_one_gone() {
    let moved = json!({ "type": "update", "move_path": "w/b.txt" });
    let names = |tools: Vec<(String, String, Value)>| -> Vec<(String, Value)> {
        tools
            .into_iter()
            .map(|(_, name, input)| (name, input["file_path"].clone()))
            .collect()
    };
    let gone = ("Delete".to_owned(), json!("w/a.txt"));
    // What comes after the hunk is not part of it.
    let diff = "@@ -1 +1 @@\n-a\n+b\n\n\nMoved to: w/b.txt";
    assert_eq!(
        names(patch(&[change("w/a.txt", moved.clone(), diff)])),
        [("Edit".to_owned(), json!("w/b.txt")), gone.clone()]
    );
    assert_eq!(
        names(patch(&[change("w/a.txt", moved, "")])),
        [("Write".to_owned(), json!("w/b.txt")), gone]
    );
}

#[test]
fn a_line_that_looks_like_a_header_stays_in_its_hunk() {
    let diff = "@@ -1,2 +1,2 @@\n-@@ -1 +1 @@\n+--- x\n \n";
    assert_eq!(
        hunks(diff),
        [json!({ "old_string": "@@ -1 +1 @@\n", "new_string": "--- x\n" })]
    );
    assert!(hunks("nothing like a diff").is_empty());
}

#[test]
fn a_search_waits_for_its_words_and_the_rest_has_a_name_the_chat_knows() {
    let search = |query: &str, action: Value| {
        of(&json!({ "type": "webSearch", "id": "s", "query": query, "action": action }))
            .into_iter()
            .map(|tool| (tool.name, tool.input))
            .next()
    };
    assert_eq!(search("", Value::Null), None);
    assert_eq!(
        search("weather", json!({ "type": "search", "query": "weather" })),
        Some(("WebSearch".to_owned(), json!({ "query": "weather" })))
    );
    let page = json!({ "type": "openPage", "url": "https://example.com" });
    assert_eq!(
        search("https://example.com", page),
        Some((
            "WebFetch".to_owned(),
            json!({ "url": "https://example.com" })
        ))
    );
    let view = of(&json!({ "type": "imageView", "id": "v", "path": "w/a.png" }));
    assert_eq!(view[0].name, "Read");
    assert_eq!(view[0].input, json!({ "file_path": "w/a.png" }));
    // These have no status: they end when they are done.
    assert_eq!(
        outcome(&json!({ "type": "imageView", "id": "v" })),
        (false, String::new())
    );
    assert!(of(&json!({ "type": "reasoning", "id": "r" })).is_empty());
}

#[test]
fn the_steps_are_the_list_of_claude_code() {
    let plan = json!([
        { "step": "Read", "status": "completed" },
        { "step": "Write", "status": "inProgress" },
        { "step": "Check", "status": "pending" },
    ]);
    assert_eq!(
        steps(&plan),
        json!({ "todos": [
            { "content": "Read", "status": "completed" },
            { "content": "Write", "status": "in_progress" },
            { "content": "Check", "status": "pending" },
        ] })
    );
}
