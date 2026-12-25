//! Where the owner's skills are (spec 38.1): the folders of their own Claude
//! Code, Codex and Antigravity, and the claude.ai ones Claude Code keeps, and
//! what each agent's Claude Code listed, for the menu of `/` (38.11).

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use botloft_core::ids::BotId;
use botloft_core::protocol::SkillSource;

use crate::state::Daemon;

/// The owner's own skills, in their user folder: Claude Code's, the one
/// Codex and Antigravity share, and the older one of each.
const OWNER_FOLDERS: [&str; 4] = [
    ".claude/skills",
    ".agents/skills",
    ".codex/skills",
    ".gemini/config/skills",
];

/// Where the owner's skills are looked for; the owner's own folders unless
/// a test says otherwise.
#[derive(Default)]
pub struct Skills {
    root: Mutex<Option<PathBuf>>,
    /// What each agent's Claude Code listed in its last `system/init`, for
    /// the menu of `/` (spec 38.11). Kept while the daemon runs.
    seen: Mutex<HashMap<BotId, Vec<String>>>,
}

impl Skills {
    /// Looks for the owner's skills only in `root`, as in `~/.claude/skills`.
    pub fn use_root(&self, root: PathBuf) {
        *self.root.lock().unwrap_or_else(|p| p.into_inner()) = Some(root);
    }

    /// The folders to look in, Claude Code's first.
    fn roots(&self) -> Vec<PathBuf> {
        let set = self.root.lock().unwrap_or_else(|p| p.into_inner()).clone();
        match set {
            Some(root) => vec![root],
            None => crate::platform::agents_home()
                .map(|home| OWNER_FOLDERS.map(|folder| home.join(folder)).to_vec())
                .unwrap_or_default(),
        }
    }

    /// Keeps what the agent's Claude Code listed.
    pub(super) fn remember(&self, bot: &BotId, names: Vec<String>) {
        let mut seen = self.seen.lock().unwrap_or_else(|p| p.into_inner());
        seen.insert(bot.clone(), names);
    }

    /// What the agent's Claude Code listed last, if it started since the
    /// daemon did.
    pub(super) fn seen_by(&self, bot: &BotId) -> Vec<String> {
        let seen = self.seen.lock().unwrap_or_else(|p| p.into_inner());
        seen.get(bot).cloned().unwrap_or_default()
    }
}

/// A skill found in the owner's folders.
pub(super) struct Found {
    pub(super) dir: PathBuf,
    pub(super) source: SkillSource,
    /// Small enough for a copy (spec 38.3); a skill that is not goes to
    /// no agent.
    pub(super) fits: bool,
}

/// A folder name Botloft accepts as a skill's: what Claude Code would load,
/// and safe to join to a path.
pub(super) fn valid(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && !name.starts_with('.')
        && !name.eq_ignore_ascii_case("synced")
        && name
            .chars()
            .all(|ch| ch.is_alphanumeric() || matches!(ch, '-' | '_' | '.' | ' '))
}

/// The skills in `dir`: each folder with a `SKILL.md`.
fn skills_in(dir: &Path, source: SkillSource, into: &mut BTreeMap<String, Found>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        // The folder itself may be a link the owner made; it is followed.
        if valid(&name) && path.join("SKILL.md").is_file() && !into.contains_key(&name) {
            let fits = super::copy::fits(&path);
            into.insert(
                name,
                Found {
                    dir: path,
                    source,
                    fits,
                },
            );
        }
    }
}

/// The owner's skills by name: their own win over the claude.ai ones, and
/// Claude Code's over the other folders'.
pub(super) fn found(daemon: &Daemon) -> BTreeMap<String, Found> {
    in_roots(&daemon.skills.roots())
}

fn in_roots(roots: &[PathBuf]) -> BTreeMap<String, Found> {
    let mut all = BTreeMap::new();
    for root in roots {
        skills_in(root, SkillSource::Personal, &mut all);
    }
    let accounts = roots
        .first()
        .and_then(|root| std::fs::read_dir(root.join("synced")).ok());
    for account in accounts.into_iter().flatten().filter_map(Result::ok) {
        skills_in(&account.path(), SkillSource::ClaudeAi, &mut all);
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_skill_in_two_folders_is_claude_codes_and_the_accounts_come_last() {
        let home = tempfile::tempdir().expect("home");
        let roots = OWNER_FOLDERS.map(|folder| home.path().join(folder));
        let add = |folder: &Path, name: &str| {
            std::fs::create_dir_all(folder.join(name)).expect("skill");
            std::fs::write(folder.join(name).join("SKILL.md"), "Text").expect("skill");
        };
        add(&roots[0], "deploy");
        add(&roots[1], "deploy");
        add(&roots[1], "notes");
        // The skills that come with Codex are in a folder with a dot.
        add(&roots[2].join(".system"), "imagegen");
        add(&roots[3], "maps");
        add(&roots[0].join("synced/account"), "notes");
        add(&roots[0].join("synced/account"), "pdf");
        let all = in_roots(&roots);
        assert_eq!(
            all.keys().map(String::as_str).collect::<Vec<_>>(),
            ["deploy", "maps", "notes", "pdf"]
        );
        assert!(all["deploy"].dir.starts_with(&roots[0]));
        assert!(all["notes"].dir.starts_with(&roots[1]));
        assert_eq!(all["pdf"].source, SkillSource::ClaudeAi);
    }
}
