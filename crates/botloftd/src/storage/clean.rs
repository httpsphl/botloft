//! Clearing the temporary files of the agents' browsers: only the
//! directories [`super::walk::temporary_dirs`] finds, in profiles no
//! browser may be running on, held so that none starts meanwhile. Cookies,
//! logins and site storage stay.

use std::fs;
use std::path::Path;

use super::walk;

/// What a clearing did.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Cleared {
    /// Bytes that were there minus bytes still there.
    pub freed: u64,
    /// Profiles left with some or all of their temporary files: their
    /// browser was in use, or a file could not be removed.
    pub skipped: u32,
}

/// Clears the temporary files of every profile under `root` that `hold`
/// holds; the hold is let go once that profile is done. A profile `hold`
/// refuses is left alone, and one with a directory that cannot be removed
/// whole is left with what remains: both count as skipped.
pub fn browser_temporary<H>(root: &Path, hold: impl Fn(&str) -> Option<H>) -> Cleared {
    let mut cleared = Cleared::default();
    let Ok(real_root) = root.canonicalize() else {
        return cleared;
    };
    let Ok(profiles) = fs::read_dir(root) else {
        return cleared;
    };
    for entry in profiles.filter_map(Result::ok) {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if !kind.is_dir() || kind.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(held) = hold(&name) else {
            cleared.skipped += 1;
            continue;
        };
        let mut whole = true;
        for dir in walk::temporary_dirs(&entry.path()) {
            if !inside(&dir, root, &real_root) {
                continue;
            }
            let before = walk::size(&dir, &[]);
            if fs::remove_dir_all(&dir).is_err() {
                whole = false;
            }
            let after = walk::size(&dir, &[]);
            cleared.freed = cleared.freed.saturating_add(before.saturating_sub(after));
        }
        drop(held);
        if !whole {
            cleared.skipped += 1;
        }
    }
    cleared
}

/// Whether `dir` is a real directory (not a link) inside the browsers'
/// root, by its name and by where it really is.
fn inside(dir: &Path, root: &Path, real_root: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(dir) else {
        return false;
    };
    if !meta.is_dir() || meta.file_type().is_symlink() {
        return false;
    }
    let no_parent = dir
        .components()
        .all(|part| !matches!(part, std::path::Component::ParentDir));
    no_parent
        && dir.starts_with(root)
        && dir
            .canonicalize()
            .is_ok_and(|real| real.starts_with(real_root) && real != real_root)
}
