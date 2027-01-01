//! The branches the cloud's tasks push and the result in each (spec 54.7),
//! read as the rest of the repository is: nothing of it touches the disk
//! outside git's own store.

use super::git::{AWAY, Bare, Fail, HERE};
use super::results::readable;

/// The most of a result that comes to the chat, in bytes.
pub const RESULT_MAX: usize = 64 * 1024;
/// A file bigger than this is no answer, and is not read at all.
const FILE_MAX: u64 = 5 * 1024 * 1024;
const RESULT: &str = "result.md";

/// A branch and the commit it is at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Branch {
    pub name: String,
    pub commit: String,
}

impl Bare {
    /// The branches that begin with `prefix`.
    pub fn branches(&self, prefix: &str) -> Result<Vec<Branch>, Fail> {
        let pattern = format!("refs/heads/{prefix}*");
        let said = self.git(&["ls-remote", "--", self.remote(), &pattern], AWAY)?;
        Ok(listed(&said))
    }

    /// The result in `branch` and whether it was cut; `None` when there is
    /// none to read.
    pub fn result(&self, branch: &Branch) -> Result<Option<(String, bool)>, Fail> {
        let from = format!("refs/heads/{}", branch.name);
        let args = [
            "fetch",
            "-q",
            "--depth=1",
            "--no-tags",
            "--force",
            "--",
            self.remote(),
            &from,
        ];
        self.git(&args, AWAY)?;
        let file = format!("{}:{RESULT}", branch.commit);
        let Ok(size) = self.git(&["cat-file", "-s", &file], HERE) else {
            return Ok(None);
        };
        if size
            .trim()
            .parse::<u64>()
            .map_or(true, |size| size > FILE_MAX)
        {
            return Ok(None);
        }
        let text = self.git(&["cat-file", "blob", &file], HERE)?;
        Ok(readable(&text))
    }
}

/// What `ls-remote` listed: `<commit>\t<ref>` on each line.
fn listed(said: &str) -> Vec<Branch> {
    let line = |line: &str| {
        let (commit, name) = line.split_once('\t')?;
        let whole = commit.len() >= 40 && commit.bytes().all(|b| b.is_ascii_hexdigit());
        whole.then_some(Branch {
            name: name.strip_prefix("refs/heads/")?.to_owned(),
            commit: commit.to_owned(),
        })
    };
    said.lines().filter_map(line).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_whole_lines_are_branches() {
        let commit = "a".repeat(40);
        let said = format!("{commit}\trefs/heads/claude/x\nwarning: hi\n-x\trefs/heads/y\n");
        let found = listed(&said);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "claude/x");
    }
}
