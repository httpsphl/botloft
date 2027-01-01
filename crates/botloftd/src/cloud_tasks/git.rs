//! The crew's repository through the owner's `git` (spec 54.5), signed in as
//! the owner already is. It works on a bare copy in Botloft's data and
//! writes the commit by hand: no file of the repository is ever put on the
//! disk, no hook runs, and nothing changes a byte of what is sent.

use std::collections::BTreeSet;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::copy::{AGENTS, Piece, RULES};
use crate::platform;

/// For what stays on this computer.
pub(super) const HERE: Duration = Duration::from_secs(30);
/// For what goes over the network.
pub(super) const AWAY: Duration = Duration::from_secs(120);
/// Arguments of one call, so the command line never gets too long.
const BATCH: usize = 40;

/// Never stops to ask: no prompt, no window. What git says is read, so it
/// says it in English.
const ENV: [(&str, &str); 16] = [
    ("GIT_TERMINAL_PROMPT", "0"),
    ("GCM_INTERACTIVE", "never"),
    ("GIT_ASKPASS", ""),
    ("SSH_ASKPASS_REQUIRE", "never"),
    ("LC_ALL", "C"),
    ("GIT_AUTHOR_NAME", "Botloft"),
    ("GIT_COMMITTER_NAME", "Botloft"),
    // A file name with a `*` in it is only that name.
    ("GIT_LITERAL_PATHSPECS", "1"),
    // This folder and no other, whatever is above it.
    ("GIT_DIR", "."),
    // Over the owner's own settings: no hook, no window, no cleaning up.
    ("GIT_CONFIG_COUNT", "3"),
    ("GIT_CONFIG_KEY_0", "core.hooksPath"),
    ("GIT_CONFIG_VALUE_0", "/dev/null"),
    ("GIT_CONFIG_KEY_1", "core.askPass"),
    ("GIT_CONFIG_VALUE_1", ""),
    ("GIT_CONFIG_KEY_2", "gc.auto"),
    ("GIT_CONFIG_VALUE_2", "0"),
];
const EMAIL: &str = "botloft@localhost";

/// Why git could not do it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fail {
    /// Git is not on this computer.
    NoGit,
    /// Git is not signed in to GitHub.
    SignIn,
    /// No such repository, or not one the owner can see.
    NotFound,
    /// The owner may read it but not write to it.
    ReadOnly,
    /// Someone else wrote to it meanwhile.
    Moved,
    /// Anything else, a network that is off above all.
    Other,
}

/// The repository as it is on GitHub now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Head {
    /// `refs/heads/...`
    pub branch: String,
    /// `None` when it has nothing in it yet.
    pub commit: Option<String>,
}

pub struct Bare {
    dir: PathBuf,
    remote: String,
}

impl Bare {
    /// The bare copy in `dir`, made when it is not there.
    pub fn open(dir: PathBuf, remote: String) -> Result<Self, Fail> {
        std::fs::create_dir_all(&dir).map_err(|_| Fail::Other)?;
        let bare = Self { dir, remote };
        if !bare.dir.join("HEAD").is_file() {
            // With no template: those could bring hooks.
            bare.git(&["init", "-q", "--bare", "--template=", "."], HERE)?;
        }
        Ok(bare)
    }

    pub(super) fn remote(&self) -> &str {
        &self.remote
    }

    /// Reads where the repository stands and brings its last commit.
    pub fn fetch(&self) -> Result<Head, Fail> {
        let said = self.git(&["ls-remote", "--symref", "--", &self.remote, "HEAD"], AWAY)?;
        let branch = said
            .lines()
            .find_map(|line| line.strip_prefix("ref: ")?.split('\t').next())
            .unwrap_or("refs/heads/main")
            .to_owned();
        let some = said.lines().any(|line| !line.starts_with("ref: "));
        if !some {
            return Ok(Head {
                branch,
                commit: None,
            });
        }
        let args = [
            "fetch",
            "-q",
            "--depth=1",
            "--no-tags",
            "--force",
            "--",
            &self.remote,
            "HEAD",
        ];
        self.git(&args, AWAY)?;
        let commit = self.git(&["rev-parse", "--verify", "FETCH_HEAD"], HERE)?;
        Ok(Head {
            branch,
            commit: Some(commit.trim().to_owned()),
        })
    }

    /// The names at the top of a commit.
    pub fn top(&self, commit: &str) -> Result<Vec<String>, Fail> {
        let said = self.git(&["ls-tree", "-z", "--name-only", commit], HERE)?;
        Ok(names(&said))
    }

    /// The text of the rules file in a commit, when it has one.
    pub fn rules(&self, commit: &str) -> Option<String> {
        let object = format!("{commit}:{RULES}");
        self.git(&["cat-file", "blob", &object], HERE).ok()
    }

    /// Sends `pieces` on top of `head`: the rules and the whole folder of
    /// the agent `slug`. Folders of agents not in `agents` go; the rest of
    /// the repository stays. The commit that has it; the one there already
    /// when nothing is new.
    pub fn send(
        &self,
        head: &Head,
        slug: &str,
        agents: &[String],
        pieces: &[Piece],
    ) -> Result<String, Fail> {
        // Under the data folder, away from the agents, and gone at the end.
        let work = Scratch::new(self.dir.join("sending"))?;
        let index = work.0.join("index").to_string_lossy().into_owned();
        let index = [("GIT_INDEX_FILE", index.as_str())];
        if let Some(commit) = &head.commit {
            self.run(&["read-tree", commit], HERE, &index)?;
            let listed = self.run(&["ls-files", "-z", "--", AGENTS], HERE, &index)?;
            let gone: Vec<String> = names(&listed)
                .into_iter()
                .filter(|path| {
                    let folder = path
                        .strip_prefix(AGENTS)
                        .and_then(|rest| rest.trim_start_matches('/').split('/').next());
                    folder.is_none_or(|folder| {
                        folder == slug || !agents.iter().any(|agent| agent == folder)
                    })
                })
                .collect();
            for batch in gone.chunks(BATCH) {
                let mut args = vec!["rm", "--cached", "-q", "-f", "--"];
                args.extend(batch.iter().map(String::as_str));
                self.run(&args, HERE, &index)?;
            }
        }
        for batch in pieces.chunks(BATCH) {
            self.add(&work.0, batch, &index)?;
        }
        let tree = self.run(&["write-tree"], HERE, &index)?;
        let tree = tree.trim();
        if let Some(commit) = &head.commit {
            let there = self.git(&["rev-parse", &format!("{commit}^{{tree}}")], HERE)?;
            if there.trim() == tree {
                return Ok(commit.clone());
            }
        }
        let mut args = vec!["commit-tree", tree, "-m", "Update from Botloft"];
        if let Some(commit) = &head.commit {
            args.extend(["-p", commit]);
        }
        let commit = self.git(&args, HERE)?;
        let commit = commit.trim().to_owned();
        let to = format!("{commit}:{}", head.branch);
        self.git(
            &["push", "-q", "--no-verify", "--", &self.remote, &to],
            AWAY,
        )?;
        Ok(commit)
    }

    /// Puts `pieces` in the index, byte for byte.
    fn add(&self, work: &Path, pieces: &[Piece], index: &[(&str, &str)]) -> Result<(), Fail> {
        let mut args = vec![
            "hash-object".to_owned(),
            "-w".to_owned(),
            "--no-filters".to_owned(),
            "--".to_owned(),
        ];
        for (n, piece) in pieces.iter().enumerate() {
            let file = work.join(n.to_string());
            std::fs::write(&file, &piece.bytes).map_err(|_| Fail::Other)?;
            args.push(file.to_string_lossy().into_owned());
        }
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        let hashes = self.run(&args, HERE, &[])?;
        let hashes: Vec<&str> = hashes.lines().collect();
        if hashes.len() != pieces.len() {
            return Err(Fail::Other);
        }
        let mut args = vec!["update-index".to_owned(), "--add".to_owned()];
        for (piece, hash) in pieces.iter().zip(hashes) {
            args.push("--cacheinfo".to_owned());
            args.push(format!("100644,{hash},{}", piece.path));
        }
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        self.run(&args, HERE, index).map(|_| ())
    }

    pub(super) fn git(&self, args: &[&str], limit: Duration) -> Result<String, Fail> {
        self.run(args, limit, &[])
    }

    pub(super) fn run(
        &self,
        args: &[&str],
        limit: Duration,
        more: &[(&str, &str)],
    ) -> Result<String, Fail> {
        let mut env = ENV.to_vec();
        env.extend([("GIT_AUTHOR_EMAIL", EMAIL), ("GIT_COMMITTER_EMAIL", EMAIL)]);
        env.extend(more);
        let output = platform::run_helper("git", args, &self.dir, &env, limit).map_err(|err| {
            if err.kind() == io::ErrorKind::NotFound {
                Fail::NoGit
            } else {
                Fail::Other
            }
        })?;
        if output.status.success() {
            return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
        }
        Err(why(&String::from_utf8_lossy(&output.stderr)))
    }
}

fn names(listed: &str) -> Vec<String> {
    let names: BTreeSet<&str> = listed.split('\0').filter(|name| !name.is_empty()).collect();
    names.into_iter().map(str::to_owned).collect()
}

/// What git's error means for the owner. The text itself is never kept: it
/// can hold the repository's address.
fn why(said: &str) -> Fail {
    let said = said.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|word| said.contains(word));
    if has(&["write access to repository not granted", "denied to "]) {
        Fail::ReadOnly
    } else if has(&[
        "could not read username",
        "could not read password",
        "authentication failed",
        "permission denied (publickey",
        "terminal prompts disabled",
        "host key verification failed",
    ]) {
        Fail::SignIn
    } else if has(&["repository not found", "does not appear to be a git repo"]) {
        Fail::NotFound
    } else if has(&["non-fast-forward", "fetch first", "[rejected]"]) {
        Fail::Moved
    } else {
        Fail::Other
    }
}

/// A folder that goes away with what is in it.
struct Scratch(PathBuf);

impl Scratch {
    fn new(dir: PathBuf) -> Result<Self, Fail> {
        // One left by a daemon that stopped half way.
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(|_| Fail::Other)?;
        Ok(Self(dir))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_git_says_tells_the_reason() {
        for (said, fail) in [
            (
                "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
                Fail::SignIn,
            ),
            (
                "git@github.com: Permission denied (publickey).",
                Fail::SignIn,
            ),
            ("remote: Repository not found.", Fail::NotFound),
            (
                "remote: Permission to ana/tasks.git denied to bob.\nfatal: ... error: 403",
                Fail::ReadOnly,
            ),
            (" ! [rejected] abc -> main (fetch first)", Fail::Moved),
            (
                "fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host",
                Fail::Other,
            ),
        ] {
            assert_eq!(why(said), fail, "{said}");
        }
    }
}
