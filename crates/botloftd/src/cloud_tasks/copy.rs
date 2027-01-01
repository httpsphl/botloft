//! What of an agent goes to the cloud (spec 54.5), whole and in memory: the
//! same bytes are shown to the owner, checked for keys, counted in the
//! fingerprint and sent.

use std::path::Path;

use botloft_core::ids::{BotId, CrewId};
use botloft_core::key_scan;
use botloft_core::keys::redact;
use botloft_core::protocol::{TaskFileKind, TaskProblem, TaskProblemKind};
use botloft_store::BotRecord;
use sha2::{Digest, Sha256};

use super::words;
use crate::service::files;
use crate::state::Daemon;

/// The rules of the tasks, which Claude Code loads by itself.
pub const RULES: &str = "CLAUDE.md";
/// The folder with one folder for each agent.
pub const AGENTS: &str = "agents";

pub const FILES_MAX: usize = 30;
pub const FILE_MAX_BYTES: u64 = 5 * 1024 * 1024;
pub const TOTAL_MAX_BYTES: u64 = 20 * 1024 * 1024;

/// Folders in an agent's own that are Botloft's or git's, not its work.
const INTERNAL: [&str; 3] = [".botloft", ".claude", ".git"];
/// Files that are made to hold keys, whatever is in them.
const KEY_FILES: [&str; 5] = [".npmrc", ".netrc", ".pgpass", "credentials.json", "id_rsa"];
const KEY_ENDINGS: [&str; 6] = ["pem", "key", "pfx", "p12", "ppk", "kdbx"];

/// One file of the copy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Piece {
    pub path: String,
    pub kind: TaskFileKind,
    pub bytes: Vec<u8>,
    /// Where a chosen file is on this computer, as it was asked for.
    pub source: Option<String>,
}

pub struct TaskCopy {
    pub pieces: Vec<Piece>,
    pub problems: Vec<TaskProblem>,
    /// The notes that went in, in the memory's order.
    pub memory: Vec<String>,
}

impl TaskCopy {
    /// Stands for every byte of it and for the repository it goes to.
    pub fn fingerprint(&self, repo: &str) -> String {
        let mut hash = Sha256::new();
        let mut part = |bytes: &[u8]| {
            hash.update((bytes.len() as u64).to_le_bytes());
            hash.update(bytes);
        };
        part(repo.as_bytes());
        for piece in &self.pieces {
            part(piece.path.as_bytes());
            part(&piece.bytes);
        }
        hex::encode(hash.finalize())
    }
}

/// Makes the copy: the rules, who the agent is, the notes of `memory` that
/// `known` still has, and `files`.
pub fn make(
    daemon: &Daemon,
    crew: &CrewId,
    bot: &BotRecord,
    known: &[String],
    memory: &[String],
    files: &[String],
) -> TaskCopy {
    let folder = format!("{AGENTS}/{}", bot.slug);
    let memory: Vec<String> = known
        .iter()
        .filter(|line| memory.contains(line))
        .cloned()
        .collect();
    let written = |path: String, kind, text: String| Piece {
        path,
        kind,
        bytes: text.into_bytes(),
        source: None,
    };
    let mut pieces = vec![
        written(RULES.to_owned(), TaskFileKind::Rules, words::rules(crew)),
        written(
            format!("{folder}/instructions.md"),
            TaskFileKind::Instructions,
            words::instructions(bot),
        ),
    ];
    if !memory.is_empty() {
        pieces.push(written(
            format!("{folder}/memory.md"),
            TaskFileKind::Memory,
            words::memory(bot, &memory),
        ));
    }
    let mut problems = Vec::new();
    chosen(daemon, &bot.id, &folder, files, &mut pieces, &mut problems);
    let keys = every_key(daemon);
    for piece in &pieces {
        if holds_key(piece, &keys) {
            problems.push(TaskProblem {
                kind: TaskProblemKind::Key,
                part: piece.kind,
                source: piece.source.clone(),
            });
        }
    }
    TaskCopy {
        pieces,
        problems,
        memory,
    }
}

/// Reads each file the owner chose, once: only the agent's files, as the
/// files panel reaches them.
fn chosen(
    daemon: &Daemon,
    bot: &BotId,
    folder: &str,
    files: &[String],
    pieces: &mut Vec<Piece>,
    problems: &mut Vec<TaskProblem>,
) {
    let mut wrong = |kind, source: Option<&String>| {
        problems.push(TaskProblem {
            kind,
            part: TaskFileKind::File,
            source: source.cloned(),
        });
    };
    if files.len() > FILES_MAX {
        return wrong(TaskProblemKind::TooMany, None);
    }
    let mut total = 0;
    let mut names: Vec<String> = Vec::new();
    for (n, source) in files.iter().enumerate() {
        if files[..n].contains(source) {
            continue;
        }
        let found =
            files::located(daemon, bot, Path::new(source)).filter(|(path, _)| !internal(path));
        let Some((path, size)) = found else {
            wrong(TaskProblemKind::Gone, Some(source));
            continue;
        };
        if size > FILE_MAX_BYTES {
            wrong(TaskProblemKind::TooBig, Some(source));
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else {
            wrong(TaskProblemKind::Gone, Some(source));
            continue;
        };
        total += bytes.len() as u64;
        if bytes.len() as u64 > FILE_MAX_BYTES || total > TOTAL_MAX_BYTES {
            wrong(TaskProblemKind::TooBig, Some(source));
            continue;
        }
        let name = free_name(Path::new(source), &names);
        names.push(name.to_lowercase());
        pieces.push(Piece {
            path: format!("{folder}/files/{name}"),
            kind: TaskFileKind::File,
            bytes,
            source: Some(source.clone()),
        });
    }
}

fn internal(path: &Path) -> bool {
    path.components().any(|part| {
        let part = part.as_os_str().to_string_lossy().to_lowercase();
        INTERNAL.contains(&part.as_str())
    })
}

/// The file's name, with a number when another one took it.
fn free_name(path: &Path, taken: &[String]) -> String {
    let name = path
        .file_name()
        .map_or_else(|| "file".into(), |name| name.to_string_lossy().into_owned());
    let (stem, end) = match name.rsplit_once('.') {
        Some((stem, end)) if !stem.is_empty() => (stem.to_owned(), format!(".{end}")),
        _ => (name.clone(), String::new()),
    };
    let mut free = name;
    let mut n = 2;
    while taken.contains(&free.to_lowercase()) {
        free = format!("{stem}-{n}{end}");
        n += 1;
    }
    free
}

/// The keys of every agent (spec 32): one of another agent, copied to a
/// file of this one, does not go either.
fn every_key(daemon: &Daemon) -> Vec<(String, String)> {
    let bots = daemon.store().bots(None, true).unwrap_or_default();
    let secrets = daemon.paths.secrets();
    bots.iter()
        .flat_map(|bot| daemon.keys.pairs(&secrets, &bot.id).to_vec())
        .collect()
}

/// Whether a text of the owner's has a key in it.
pub fn text_holds_key(daemon: &Daemon, text: &str) -> bool {
    let piece = Piece {
        path: String::new(),
        kind: TaskFileKind::Instructions,
        bytes: text.as_bytes().to_vec(),
        source: None,
    };
    holds_key(&piece, &every_key(daemon))
}

fn holds_key(piece: &Piece, keys: &[(String, String)]) -> bool {
    if piece.source.is_some() && made_for_keys(&piece.path) {
        return true;
    }
    // Without the zeros, a file in UTF-16 reads as the letters it has.
    let bytes: Vec<u8> = piece.bytes.iter().copied().filter(|b| *b != 0).collect();
    let text = String::from_utf8_lossy(&bytes);
    !key_scan::find(&text).is_empty()
        || text.contains("PRIVATE KEY-----")
        || redact(&text, keys).is_some()
}

fn made_for_keys(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path).to_lowercase();
    name.starts_with(".env")
        || KEY_FILES.contains(&name.as_str())
        || name
            .rsplit_once('.')
            .is_some_and(|(_, end)| KEY_ENDINGS.contains(&end))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(path: &str, bytes: &[u8]) -> Piece {
        Piece {
            path: path.into(),
            kind: TaskFileKind::File,
            bytes: bytes.into(),
            source: Some(path.into()),
        }
    }

    #[test]
    fn a_key_is_found_in_the_text_the_name_and_among_the_agents() {
        let keys = [("SHOP_TOKEN".to_owned(), "swordfish-42".to_owned())];
        let pasted = format!("token: ghp_{}", "a1".repeat(12));
        let wide: Vec<u8> = pasted.encode_utf16().flat_map(u16::to_le_bytes).collect();
        for piece in [
            file("a/notes.txt", pasted.as_bytes()),
            file("a/wide.txt", &wide),
            file("a/list.csv", b"x,swordfish-42"),
            file("a/.env.local", b""),
            file("a/server.PEM", b""),
            file("a/x.txt", b"-----BEGIN RSA PRIVATE KEY-----"),
        ] {
            assert!(holds_key(&piece, &keys), "{}", piece.path);
        }
        assert!(!holds_key(&file("a/plan.md", b"Monkey business"), &keys));
    }

    #[test]
    fn two_files_of_the_same_name_both_go() {
        let taken = ["plan.md".to_owned(), "plan-2.md".to_owned()];
        assert_eq!(free_name(Path::new("x/Plan.md"), &taken), "Plan-3.md");
        assert_eq!(free_name(Path::new("x/other.md"), &taken), "other.md");
        assert_eq!(free_name(Path::new(".gitignore"), &[]), ".gitignore");
    }

    #[test]
    fn the_fingerprint_stands_for_every_byte_and_the_place() {
        let copy = |bytes: &[u8]| TaskCopy {
            pieces: vec![file("a", bytes)],
            problems: Vec::new(),
            memory: Vec::new(),
        };
        let one = copy(b"one").fingerprint("ana/tasks");
        assert_eq!(one, copy(b"one").fingerprint("ana/tasks"));
        assert_ne!(one, copy(b"onE").fingerprint("ana/tasks"));
        assert_ne!(one, copy(b"one").fingerprint("ana/other"));
    }
}
