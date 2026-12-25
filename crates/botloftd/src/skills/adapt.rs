//! A copy of a skill as Codex and Antigravity take it (spec 38.3). They read
//! the same `SKILL.md` as Claude Code, but by the name in its header and not
//! by its folder's, and Codex refuses one without a header, a name or a
//! description, which Claude Code takes. Only the agent's copy changes.

use std::io;
use std::path::Path;

use botloft_core::protocol::AgentKind;

use super::meta;

/// Longest name Codex takes, in characters.
const CODEX_NAME_MAX: usize = 64;
/// Longest description made from the skill's own text, in characters.
const FIRST_LINE_MAX: usize = 200;

/// Changes the copy in `dir` of the skill `name` for `agent`, which will read
/// it at `place`.
pub(crate) fn adapt(dir: &Path, place: &Path, name: &str, agent: AgentKind) -> io::Result<()> {
    if agent == AgentKind::Claude {
        return Ok(());
    }
    let file = dir.join("SKILL.md");
    // One that is not text stays as it is.
    let Ok(text) = std::fs::read_to_string(&file) else {
        return Ok(());
    };
    let name: String = match agent {
        AgentKind::Codex => name.chars().take(CODEX_NAME_MAX).collect(),
        _ => name.to_owned(),
    };
    // Claude Code puts the folder in as it reads the skill; the others leave
    // the name of the variable.
    let filled = text.replace("${CLAUDE_SKILL_DIR}", &slashed(place));
    std::fs::write(&file, with_header(&filled, &name))?;
    // Antigravity knows this line of the header; Codex has a file for it.
    if agent == AgentKind::Codex && meta::parse(&text).only_by_name {
        only_by_name(dir)?;
    }
    Ok(())
}

/// `text` with the name of its folder in the header, and a description:
/// with when to use it, which only Claude Code reads apart, or the first
/// line of the skill when it has none. The rest of the header stays.
fn with_header(text: &str, name: &str) -> String {
    let (front, body) = meta::split(text);
    let key = |line: &str| -> Option<String> {
        let inside = line.starts_with([' ', '\t', '-', '#']);
        let (key, _) = line.split_once(':').filter(|_| !inside)?;
        Some(key.trim().to_owned())
    };
    let said = meta::parse(text).description;
    let again = said.is_empty()
        || front
            .lines()
            .any(|line| key(line).as_deref() == Some("when_to_use"));
    let mut out = format!("---\nname: {}\n", quoted(name));
    if again {
        let description = if said.is_empty() {
            first_line(body).unwrap_or_else(|| name.to_owned())
        } else {
            said
        };
        out.push_str(&format!("description: {}\n", quoted(&description)));
    }
    // A key takes the lines under it along.
    let mut dropping = false;
    for line in front.lines() {
        if let Some(key) = key(line) {
            dropping = match key.as_str() {
                "name" => true,
                "description" | "when_to_use" => again,
                _ => false,
            };
        }
        if !dropping {
            // The last one keeps half of a Windows line end.
            out.push_str(line.trim_end_matches('\r'));
            out.push('\n');
        }
    }
    out.push_str("---\n");
    out.push_str(body);
    out
}

/// A path as every shell and language takes it.
pub(crate) fn slashed(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// A JSON string is a YAML one too.
pub(crate) fn quoted(value: &str) -> String {
    serde_json::Value::from(value).to_string()
}

fn first_line(body: &str) -> Option<String> {
    body.lines()
        .map(|line| line.trim_start_matches('#').trim())
        .find(|line| !line.is_empty())
        .map(|line| line.chars().take(FIRST_LINE_MAX).collect())
}

/// Codex uses the skill only when it is called by name: what
/// `disable-model-invocation` says to Claude Code, in the file Codex reads.
fn only_by_name(dir: &Path) -> io::Result<()> {
    let folder = dir.join("agents");
    let file = folder.join("openai.yaml");
    let have = std::fs::read_to_string(&file).unwrap_or_default();
    if have.contains("allow_implicit_invocation") {
        return Ok(());
    }
    std::fs::create_dir_all(&folder)?;
    std::fs::write(&file, with_policy(&have))
}

fn with_policy(have: &str) -> String {
    const NO: &str = "allow_implicit_invocation: false";
    let lines: Vec<&str> = have.lines().collect();
    let Some(at) = lines.iter().position(|line| line.trim_end() == "policy:") else {
        let gap = if have.is_empty() || have.ends_with('\n') {
            ""
        } else {
            "\n"
        };
        return format!("{have}{gap}policy:\n  {NO}\n");
    };
    // As far in as what is there already.
    let indent = lines.get(at + 1).map_or("  ", |next| {
        let blank = &next[..next.len() - next.trim_start().len()];
        if blank.is_empty() { "  " } else { blank }
    });
    let mut out = lines[..=at].join("\n");
    out.push_str(&format!("\n{indent}{NO}\n"));
    for line in &lines[at + 1..] {
        out.push_str(line);
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_name_is_the_folders_and_the_rest_of_the_header_stays() {
        let text = "---\nname: Nice Name\ndescription: Ships: the app.\nallowed-tools:\n  - Read\n---\nBody\n";
        assert_eq!(
            with_header(text, "deploy"),
            "---\nname: \"deploy\"\ndescription: Ships: the app.\nallowed-tools:\n  - Read\n---\nBody\n"
        );
        // When to use it goes with the description, wherever it is.
        let text = "---\r\nwhen_to_use: On \"release\"\r\ndescription: >\r\n  Ships\r\n  it.\r\nmodel: x\r\n---\r\nBody\r\n";
        assert_eq!(
            with_header(text, "deploy"),
            "---\nname: \"deploy\"\ndescription: \"Ships it. On \\\"release\\\"\"\nmodel: x\n---\nBody\r\n"
        );
    }

    #[test]
    fn a_skill_without_a_header_or_a_description_gets_one() {
        assert_eq!(
            with_header("\u{feff}\n## Makes tea\n\nBoil.\n", "tea"),
            "---\nname: \"tea\"\ndescription: \"Makes tea\"\n---\n\n## Makes tea\n\nBoil.\n"
        );
        assert_eq!(
            with_header("---\nname: tea\n---\n", "tea"),
            "---\nname: \"tea\"\ndescription: \"tea\"\n---\n"
        );
    }

    #[test]
    fn one_only_the_owner_calls_stays_that_way_on_codex() {
        let root = tempfile::tempdir().expect("dir");
        let skill = "---\nname: ship\ndescription: Ships.\ndisable-model-invocation: true\n---\n";
        let yaml = root.path().join("agents/openai.yaml");
        std::fs::write(root.path().join("SKILL.md"), skill).expect("skill");
        adapt(root.path(), root.path(), "ship", AgentKind::Agy).expect("agy");
        assert!(!yaml.exists());
        adapt(root.path(), root.path(), "ship", AgentKind::Codex).expect("codex");
        assert_eq!(
            std::fs::read_to_string(&yaml).expect("yaml"),
            "policy:\n  allow_implicit_invocation: false\n"
        );
        assert_eq!(
            with_policy("interface:\n  x: 1\npolicy:\n    products: []\n"),
            "interface:\n  x: 1\npolicy:\n    allow_implicit_invocation: false\n    products: []\n"
        );
        assert_eq!(
            with_policy("interface: {}"),
            "interface: {}\npolicy:\n  allow_implicit_invocation: false\n"
        );
    }

    #[test]
    fn codex_gets_a_name_it_takes_and_claude_code_the_skill_as_it_is() {
        let root = tempfile::tempdir().expect("dir");
        let file = root.path().join("SKILL.md");
        let place = Path::new("w/.agents/skills/tea");
        std::fs::write(&file, "Just text.\n").expect("skill");
        adapt(root.path(), place, "tea", AgentKind::Claude).expect("claude");
        assert_eq!(
            std::fs::read_to_string(&file).expect("same"),
            "Just text.\n"
        );
        std::fs::write(&file, "Just text.\nRun ${CLAUDE_SKILL_DIR}/x.py\n").expect("skill");
        adapt(root.path(), place, &"n".repeat(90), AgentKind::Codex).expect("codex");
        let text = std::fs::read_to_string(&file).expect("codex");
        assert!(text.contains(&format!("name: \"{}\"\n", "n".repeat(64))));
        assert!(text.contains("description: \"Just text.\"\n"));
        assert!(text.contains("Run w/.agents/skills/tea/x.py\n"), "{text}");
    }
}
