//! The subagents of a plugin on Codex and Antigravity (spec 41.10). Claude
//! Code's are a Markdown file with a header; Antigravity's too, with its own
//! names for the tools, and Codex's are a TOML file the thread names.

use std::io;
use std::path::{Path, PathBuf};

use super::parts::Part;
use crate::skills::{fields, quoted, split};

/// Longest description kept, in characters.
const DESCRIPTION_MAX: usize = 1536;

/// What a subagent's file says that the other engines know too. The model
/// and the rest of its header are Claude Code's.
struct Helper {
    /// Its name, without the plugin's.
    name: String,
    description: String,
    /// The Claude Code tools it may use; `None` for all of them.
    tools: Option<Vec<String>>,
    denied: Vec<String>,
    instructions: String,
}

fn read(part: &Part) -> Option<Helper> {
    let text = std::fs::read_to_string(&part.at).ok()?;
    let (front, body) = split(&text);
    let mut helper = Helper {
        name: part.name.clone(),
        description: String::new(),
        tools: None,
        denied: Vec::new(),
        instructions: body.trim().to_owned(),
    };
    for field in fields(front) {
        match field.key.as_str() {
            "description" => {
                helper.description = field.value.chars().take(DESCRIPTION_MAX).collect();
            }
            "tools" => {
                let tools = field.tools();
                helper.tools = (!tools.iter().any(|tool| tool == "*")).then_some(tools);
            }
            "disallowedTools" => helper.denied = field.tools(),
            _ => {}
        }
    }
    if helper.description.is_empty() {
        helper.description.clone_from(&helper.name);
    }
    Some(helper)
}

/// The subagents among `parts`, with the plugin's folder put in.
fn read_all(parts: &[Part], fill: &impl Fn(&str) -> String) -> Vec<Helper> {
    parts
        .iter()
        .filter(|part| super::valid(&part.name))
        .filter_map(read)
        .map(|helper| Helper {
            instructions: fill(&helper.instructions),
            ..helper
        })
        .collect()
}

/// Leaves in `agents/` of the copy in `dir` only what Antigravity loads as
/// the subagents in `parts`, called `<plugin>:<name>`.
pub(super) fn for_agy(
    dir: &Path,
    plugin: &str,
    parts: &[Part],
    fill: &impl Fn(&str) -> String,
) -> io::Result<()> {
    let helpers = read_all(parts, fill);
    let folder = dir.join("agents");
    for entry in std::fs::read_dir(&folder).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.extension().is_some_and(|ext| ext == "md") {
            std::fs::remove_file(&path)?;
        } else if path.join("agent.md").is_file() {
            std::fs::remove_file(path.join("agent.md"))?;
        }
    }
    for helper in helpers {
        std::fs::create_dir_all(&folder)?;
        let text = format!(
            "---\nname: {}\ndescription: {}\nmainAgent: false\ntools: [{}]\n---\n\n{}\n",
            quoted(&format!("{plugin}:{}", helper.name)),
            quoted(&helper.description),
            agy_tools(&helper).join(", "),
            helper.instructions,
        );
        std::fs::write(folder.join(format!("{}.md", helper.name)), text)?;
    }
    Ok(())
}

/// The names Antigravity has for a subagent's tools. Without the list it
/// gets no terminal, and a name it does not know keeps it from starting.
fn agy_tools(helper: &Helper) -> Vec<&'static str> {
    const ALL: [&str; 6] = [
        "read_file",
        "write_file",
        "edit_file",
        "run_command",
        "manage_task",
        "search_web",
    ];
    // `Bash(git *)` counts as the whole tool: each command is asked anyway.
    let has = |list: &[String], names: &[&str]| {
        list.iter()
            .any(|tool| names.contains(&tool.split('(').next().unwrap_or_default().trim()))
    };
    let mut tools: Vec<&str> = ALL
        .into_iter()
        .filter(|tool| {
            let names: &[&str] = match *tool {
                "read_file" => &["Read", "Glob", "Grep", "LS", "NotebookRead"],
                "write_file" => &["Write"],
                "edit_file" => &["Edit", "MultiEdit", "NotebookEdit"],
                "search_web" => &["WebSearch", "WebFetch"],
                _ => &["Bash", "PowerShell"],
            };
            // Only the first is the tool itself: without `Grep` it still reads.
            helper.tools.as_ref().is_none_or(|list| has(list, names))
                && !has(&helper.denied, &names[..1])
        })
        .collect();
    tools.push("send_message");
    tools
}

/// A subagent as a Codex thread names it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CodexHelper {
    /// `<plugin>:<name>`.
    pub name: String,
    pub description: String,
    pub file: PathBuf,
}

/// Writes the subagents in `parts` as Codex reads them, next to the ones of
/// Claude Code.
pub(super) fn for_codex(
    dir: &Path,
    plugin: &str,
    parts: &[Part],
    fill: &impl Fn(&str) -> String,
) -> io::Result<()> {
    for helper in read_all(parts, fill) {
        let folder = dir.join("agents");
        std::fs::create_dir_all(&folder)?;
        let mut table = toml::Table::new();
        table.insert("name".into(), format!("{plugin}:{}", helper.name).into());
        table.insert("description".into(), helper.description.into());
        table.insert("developer_instructions".into(), helper.instructions.into());
        std::fs::write(
            folder.join(format!("{}.toml", helper.name)),
            table.to_string(),
        )?;
    }
    Ok(())
}

/// The ones [`for_codex`] wrote in the copy at `dir` of `plugin`.
pub(super) fn of_codex(dir: &Path, plugin: &str) -> Vec<CodexHelper> {
    let mut found: Vec<CodexHelper> = std::fs::read_dir(dir.join("agents"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "toml"))
        .filter_map(|file| {
            let table: toml::Table = std::fs::read_to_string(&file).ok()?.parse().ok()?;
            let name = table.get("name")?.as_str()?.to_owned();
            // One that came in the plugin is not one of these.
            name.strip_prefix(plugin)?.strip_prefix(':')?;
            Some(CodexHelper {
                name,
                description: table.get("description")?.as_str()?.to_owned(),
                file,
            })
        })
        .collect();
    found.sort_by(|a, b| a.name.cmp(&b.name));
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    const REVIEWER: &str = "---\nname: Reviewer\ndescription: Reviews \"text\".\nmodel: sonnet\ntools: Read, Grep, Bash(git diff *)\n---\n\nRead ${CLAUDE_PLUGIN_ROOT}/style.md.\n";

    fn plugin() -> (tempfile::TempDir, Vec<Part>) {
        let root = tempfile::tempdir().expect("dir");
        let folder = root.path().join("agents");
        std::fs::create_dir_all(&folder).expect("agents");
        std::fs::write(folder.join("reviewer.md"), REVIEWER).expect("reviewer");
        std::fs::write(folder.join("unlisted.md"), "Not in the manifest.").expect("unlisted");
        let parts = vec![Part {
            name: "reviewer".into(),
            at: folder.join("reviewer.md"),
        }];
        (root, parts)
    }

    fn fill(text: &str) -> String {
        text.replace("${CLAUDE_PLUGIN_ROOT}", "w/kit")
    }

    #[test]
    fn antigravity_gets_its_own_names_for_the_tools() {
        let (root, parts) = plugin();
        for_agy(root.path(), "kit", &parts, &fill).expect("agy");
        let folder = root.path().join("agents");
        assert_eq!(
            std::fs::read_to_string(folder.join("reviewer.md")).expect("file"),
            "---\nname: \"kit:reviewer\"\ndescription: \"Reviews \\\"text\\\".\"\nmainAgent: false\ntools: [read_file, run_command, manage_task, send_message]\n---\n\nRead w/kit/style.md.\n"
        );
        assert!(!folder.join("unlisted.md").exists());
    }

    #[test]
    fn one_without_a_list_of_tools_gets_them_all_but_the_ones_denied() {
        let helper = |tools: Option<Vec<&str>>, denied: Vec<&str>| Helper {
            name: "x".into(),
            description: String::new(),
            tools: tools.map(|list| list.into_iter().map(str::to_owned).collect()),
            denied: denied.into_iter().map(str::to_owned).collect(),
            instructions: String::new(),
        };
        assert_eq!(agy_tools(&helper(None, vec![])).len(), 7);
        assert_eq!(
            agy_tools(&helper(None, vec!["Write", "Edit", "Bash", "Grep"])),
            ["read_file", "search_web", "send_message"]
        );
        // Only tools of a server: none of the engine's.
        assert_eq!(
            agy_tools(&helper(Some(vec!["mcp__docs__find"]), vec![])),
            ["send_message"]
        );
    }

    #[test]
    fn codex_gets_a_file_the_thread_names() {
        let (root, parts) = plugin();
        for_codex(root.path(), "kit", &parts, &fill).expect("codex");
        std::fs::write(root.path().join("agents/theirs.toml"), "name = \"other\"\n")
            .expect("theirs");
        let found = of_codex(root.path(), "kit");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "kit:reviewer");
        assert_eq!(found[0].description, "Reviews \"text\".");
        let text = std::fs::read_to_string(&found[0].file).expect("file");
        let table: toml::Table = text.parse().expect("toml");
        assert_eq!(
            table["developer_instructions"].as_str(),
            Some("Read w/kit/style.md.")
        );
        assert!(!table.contains_key("model"));
    }
}
