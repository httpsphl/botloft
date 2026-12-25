//! Whether an edit is in the crew's work folder, for a bot that accepts
//! edits on an engine that does not count that folder as its own (spec 30.3).

use std::path::{Component, Path, PathBuf};

/// Whether `file` is in `folder`, where it really is (links followed). A
/// name that starts with a dot does not count: git, editors and engines run
/// what some of those hold, so the owner is asked.
pub(super) fn in_work_folder(folder: &Path, file: &str) -> bool {
    let file = Path::new(file);
    if !file.is_absolute() || file.components().any(|part| part == Component::ParentDir) {
        return false;
    }
    let (Some(real), Ok(folder)) = (real(file), std::fs::canonicalize(folder)) else {
        return false;
    };
    real.strip_prefix(&folder).is_ok_and(|inner| {
        inner.components().next().is_some()
            && inner
                .components()
                .all(|part| !part.as_os_str().to_string_lossy().starts_with('.'))
    })
}

/// Where a file is, or will be: the nearest folder that exists, followed to
/// where it really is, and the rest of the path.
fn real(file: &Path) -> Option<PathBuf> {
    let there = file
        .ancestors()
        .find(|path| path.symlink_metadata().is_ok())?;
    let rest = file.strip_prefix(there).ok()?;
    // A link that leads nowhere has no real path: not one to follow.
    let real = std::fs::canonicalize(there).ok()?;
    Some(if rest.as_os_str().is_empty() {
        real
    } else {
        real.join(rest)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_files_of_the_work_folder_count() {
        let root = tempfile::tempdir().expect("dir");
        let work = root.path().join("site");
        std::fs::create_dir_all(work.join(".git").join("hooks")).expect("dirs");
        std::fs::write(work.join("a.txt"), "a").expect("file");
        std::fs::write(root.path().join("out.txt"), "a").expect("file");
        let counts = |file: PathBuf| in_work_folder(&work, &file.to_string_lossy());
        assert!(counts(work.join("a.txt")));
        assert!(counts(work.join("new").join("page").join("index.html")));
        // The folder itself, one beside it, and ways out of it.
        assert!(!counts(work.clone()));
        assert!(!counts(root.path().join("out.txt")));
        assert!(!counts(root.path().join("site2").join("a.txt")));
        assert!(!counts(work.join("..").join("out.txt")));
        assert!(!in_work_folder(&work, "a.txt"));
        assert!(!in_work_folder(&work, ""));
        // What git and editors run.
        assert!(!counts(work.join(".git").join("hooks").join("pre-commit")));
        assert!(!counts(work.join("pkg").join(".vscode").join("tasks.json")));
        assert!(!counts(work.join(".mcp.json")));
    }

    #[cfg(unix)]
    #[test]
    fn a_link_out_of_the_folder_does_not_count() {
        let root = tempfile::tempdir().expect("dir");
        let work = root.path().join("site");
        std::fs::create_dir_all(&work).expect("dirs");
        std::os::unix::fs::symlink(root.path(), work.join("up")).expect("link");
        std::os::unix::fs::symlink(root.path().join("gone"), work.join("new")).expect("link");
        for file in ["up/a.txt", "new"] {
            assert!(
                !in_work_folder(&work, &work.join(file).to_string_lossy()),
                "{file}"
            );
        }
    }
}
