//! Which calls ask for a picture, and the folder a conversation has.

use serde_json::json;

use super::*;

#[test]
fn a_call_to_the_helper_that_draws_asks_for_a_picture() {
    let helper = json!({ "toolCallId": "c-1", "name": "invoke_subagent", "args": {
        "Prompt": "A kitten", "Role": "Image Generator", "TypeName": "image-generator" } });
    let asks = asked(&helper).expect("a picture");
    assert_eq!(asks.id, "c-1");
    assert_eq!(asks.role, "Image Generator");
    assert_eq!(asks.prompt, "A kitten");
    assert_eq!(asks.ratio, None);
    let direct = json!({ "toolCallId": "c-2", "name": "generate_image", "args": {
        "Prompt": "A kitten", "ImageName": "kitten", "AspectRatio": "4:3" } });
    assert_eq!(asked(&direct).and_then(|a| a.ratio).as_deref(), Some("4:3"));
    let other = json!({ "toolCallId": "c-3", "name": "invoke_subagent", "args": {
        "Prompt": "Read it", "Role": "Reader", "TypeName": "research" } });
    assert_eq!(asked(&other), None);
}

#[test]
fn what_a_conversation_already_had_is_not_new() {
    let dir = tempfile::tempdir().expect("tempdir");
    let brain = gemini_dir(dir.path()).join("antigravity-cli/brain/s-1");
    std::fs::create_dir_all(&brain).expect("dir");
    std::fs::write(brain.join("old_1.jpg"), b"old").expect("file");
    let pictures = Pictures::new(dir.path());
    for elsewhere in ["", "../s-1", r"s\1", "s/1"] {
        pictures.of_session(elsewhere);
        assert_eq!(pictures.lock().folder, None);
    }
    pictures.of_session("s-1");
    let mut state = pictures.lock();
    state.asked = vec![Asked {
        id: "c-1".into(),
        prompt: "Anything".into(),
        role: "Artist".into(),
        ratio: None,
    }];
    assert_eq!(state.found(true), []);
    let file = brain.join("new_2.jpg");
    std::fs::write(&file, b"new").expect("file");
    let found = state.found(true);
    assert!(matches!(&found[..], [Found::Picture { file: new, .. }] if new.ends_with("new_2.jpg")));
}
