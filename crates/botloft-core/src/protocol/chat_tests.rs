use super::*;

#[test]
fn items_carry_their_kind() {
    let body = ChatBody::Reply(ReplyItem {
        text: "done".into(),
        cloud: None,
    });
    let json = serde_json::to_value(&body).expect("serialize");
    assert_eq!(json, serde_json::json!({ "kind": "reply", "text": "done" }));
    let tool = ChatBody::Tool(ToolItem {
        tool_use_id: "toolu_1".into(),
        name: "Bash".into(),
        summary: "npm test".into(),
        explanation: None,
        input: "{}".into(),
        status: ToolStatus::Running,
        output: None,
        file: None,
        lines: None,
        wait_ms: None,
    });
    let mut json = serde_json::to_value(&tool).expect("serialize");
    assert_eq!(json["kind"], "tool");
    assert_eq!(json["toolUseId"], "toolu_1");
    // Items stored before a field existed still read.
    let object = json.as_object_mut().expect("object");
    object.remove("explanation");
    object.remove("lines");
    assert_eq!(serde_json::from_value::<ChatBody>(json).ok(), Some(tool));
}

#[test]
fn a_turn_names_its_session_only_when_it_has_one() {
    let old = serde_json::json!({ "kind": "turn", "durationMs": 5, "error": null });
    let ChatBody::Turn(turn) = serde_json::from_value(old).expect("old turn") else {
        panic!("a turn");
    };
    assert_eq!(turn.session, None);
    let json = serde_json::to_value(ChatBody::Turn(turn.clone())).expect("serialize");
    assert!(json.get("session").is_none());
    let kept = TurnItem {
        session: Some("s1".into()),
        ..turn
    };
    let json = serde_json::to_value(ChatBody::Turn(kept)).expect("serialize");
    assert_eq!(json["session"], "s1");
}
