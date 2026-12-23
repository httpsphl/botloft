use botloft_core::protocol::ToolStatus;

use super::*;

fn call(name: &str, input: &str, file: Option<&str>) -> ToolItem {
    ToolItem {
        tool_use_id: "toolu_1".into(),
        name: name.into(),
        summary: String::new(),
        explanation: None,
        input: input.into(),
        status: ToolStatus::Done,
        output: None,
        file: file.map(str::to_owned),
        lines: None,
        wait_ms: None,
    }
}

fn kind(name: &str) -> Option<ActionKind> {
    kind_of(&call(name, "{}", None), &[])
}

#[test]
fn every_command_counts_and_reading_does_not() {
    assert_eq!(kind("Bash"), Some(ActionKind::Command));
    assert_eq!(kind("PowerShell"), Some(ActionKind::Command));
    for name in [
        "Read",
        "Glob",
        "Grep",
        "WebFetch",
        "WebSearch",
        "TodoWrite",
        "Agent",
    ] {
        assert_eq!(kind(name), None, "{name}");
    }
}

#[test]
fn a_file_counts_only_outside_the_agents_folders() {
    let folders = [
        normal(r"C:\Botloft\crews\ops\scout"),
        normal(r"C:\Work\Shared\"),
    ];
    let edit = |file| kind_of(&call("Edit", "{}", Some(file)), &folders);
    assert_eq!(edit(r"C:\Botloft\crews\ops\scout\notes.md"), None);
    assert_eq!(edit(r"C:\Work\Shared\report.md"), None);
    assert_eq!(
        edit(r"C:\Botloft\crews\ops\scout"),
        None,
        "the folder itself"
    );
    assert_eq!(
        edit(r"C:\Botloft\crews\ops\scouting\x.md"),
        Some(ActionKind::File),
        "a folder that only starts the same"
    );
    assert_eq!(
        edit(r"C:\Users\ana\Desktop\list.txt"),
        Some(ActionKind::File)
    );
    assert_eq!(edit(r"\\?\C:\Users\ana\x.txt"), Some(ActionKind::File));
    if cfg!(windows) {
        assert_eq!(
            edit(r"c:\work\shared\REPORT.md"),
            None,
            "case does not matter"
        );
    }
    assert_eq!(
        kind_of(&call("Write", "{}", None), &folders),
        None,
        "an older item without its file"
    );
}

#[test]
fn botloft_tools_count_when_they_act_on_a_page_or_an_app() {
    assert_eq!(
        kind("mcp__botloft__browser_click"),
        Some(ActionKind::Browser)
    );
    assert_eq!(
        kind("mcp__botloft__browser_type"),
        Some(ActionKind::Browser)
    );
    assert_eq!(
        kind("mcp__botloft__desktop_click_at"),
        Some(ActionKind::Desktop)
    );
    for name in [
        "browser_open",
        "browser_look",
        "browser_scroll",
        "desktop_look",
        "send_message",
        "tell_owner",
    ] {
        assert_eq!(kind(&format!("mcp__botloft__{name}")), None, "{name}");
    }
}

#[test]
fn the_owners_chrome_counts_when_it_clicks_types_or_fills() {
    let chrome = |name: &str, input: &str| {
        kind_of(
            &call(&format!("mcp__claude-in-chrome__{name}"), input, None),
            &[],
        )
    };
    assert_eq!(
        chrome("computer", r#"{"action":"left_click"}"#),
        Some(ActionKind::Chrome)
    );
    assert_eq!(
        chrome("computer", r#"{"action":"type","text":"hi"}"#),
        Some(ActionKind::Chrome)
    );
    assert_eq!(chrome("computer", r#"{"action":"screenshot"}"#), None);
    assert_eq!(chrome("computer", "cut {"), None, "an input that was cut");
    assert_eq!(chrome("form_input", "{}"), Some(ActionKind::Chrome));
    assert_eq!(chrome("navigate", "{}"), None);
    assert_eq!(chrome("read_page", "{}"), None);
}

#[test]
fn a_connected_tool_counts_unless_its_name_says_it_only_reads() {
    for name in [
        "mcp__claude_ai_Gmail__send_message",
        "mcp__claude_ai_Gmail__create_draft",
        "mcp__clickup__clickup_create_task",
        "mcp__calendar__updateEvent",
        "mcp__notes__untrash_note",
        "mcp__weather__forecast",
    ] {
        assert_eq!(kind(name), Some(ActionKind::Connector), "{name}");
    }
    for name in [
        "mcp__claude_ai_Gmail__search_threads",
        "mcp__clickup__clickup_get_task",
        "mcp__calendar__listEvents",
        "mcp__drive__read-file-content",
    ] {
        assert_eq!(kind(name), None, "{name}");
    }
    assert_eq!(kind("mcp__broken"), None, "no tool name");
}

#[test]
fn a_deleted_file_counts_only_outside_the_agents_folders() {
    let folders = [normal("/botloft/crews/ops/scout")];
    let delete = |input: &str| kind_of(&call("Delete", input, None), &folders);
    assert_eq!(
        delete(r#"{"file_path":"/home/ana/list.txt"}"#),
        Some(ActionKind::File)
    );
    assert_eq!(
        delete(r#"{"file_path":"/botloft/crews/ops/scout/old.md"}"#),
        None
    );
    assert_eq!(delete("{}"), None, "nothing says which");
}
