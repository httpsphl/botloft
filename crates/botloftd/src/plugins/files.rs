//! The files of a plugin as a copy takes them (spec 41.3): which stay out,
//! how much one copy may hold, and the print that tells whether the plugin
//! changed.

use std::hash::{DefaultHasher, Hash, Hasher};
use std::io;
use std::path::Path;
use std::time::UNIX_EPOCH;

/// The file that marks a copy as Botloft's.
pub(super) const MARK: &str = ".botloft-plugin";
/// Most files and bytes one copy may hold.
const MAX_FILES: usize = 5000;
const MAX_BYTES: u64 = 100 * 1024 * 1024;
/// Left out wherever they are: links are left out too.
const NEVER: [&str; 2] = [MARK, ".git"];
/// Left out at the plugin's root: Claude Code's own marks, and the MCP
/// servers, which agents do not get (spec 41.4).
const NOT_AT_ROOT: [&str; 3] = [".in_use", ".orphaned_at", ".mcp.json"];
/// Folders of packages downloaded for the plugin, wherever they are. Claude
/// Code itself puts the first one in the owner's plugins (spec 19).
const PACKAGES: [&str; 3] = ["node_modules", ".venv", "venv"];

/// How much of a plugin goes to the agents.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Fit {
    /// All of it.
    Whole,
    /// It is too big with its downloaded packages, and fits without them.
    WithoutPackages,
    /// It is too big even so: no agent gets it.
    TooBig,
    /// It is only a mod, which no agent gets (spec 41.4).
    OnlyMods,
}

impl Fit {
    /// Whether it can be given to an agent.
    pub(super) fn goes(self) -> bool {
        matches!(self, Fit::Whole | Fit::WithoutPackages)
    }
}

/// How much of the plugin in `dir` fits in a copy, counted the way a copy
/// takes it. A folder that cannot be read counts as fitting: its copy fails
/// later, with the reason.
pub(super) fn fit(dir: &Path) -> Fit {
    let too_big = |packages| {
        let copied = take(dir, dir, None, packages, &mut (MAX_FILES, MAX_BYTES));
        matches!(copied, Err(err) if err.kind() == io::ErrorKind::FileTooLarge)
    };
    if !too_big(true) {
        Fit::Whole
    } else if !too_big(false) {
        Fit::WithoutPackages
    } else {
        Fit::TooBig
    }
}

/// Copies the plugin in `from` to `to`, with its downloaded packages or
/// without them.
pub(super) fn copy(from: &Path, to: &Path, packages: bool) -> io::Result<()> {
    take(from, from, Some(to), packages, &mut (MAX_FILES, MAX_BYTES))
}

/// Goes through the folder `from` of the plugin in `root` as a copy takes
/// it, against `budget`, copying each file to `to` when there is one.
fn take(
    root: &Path,
    from: &Path,
    to: Option<&Path>,
    packages: bool,
    budget: &mut (usize, u64),
) -> io::Result<()> {
    if let Some(to) = to {
        std::fs::create_dir_all(to)?;
    }
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let name = entry.file_name();
        // A link inside a plugin could point anywhere: it is left out.
        if kind.is_symlink() || left_out(&name.to_string_lossy(), from == root, packages) {
            continue;
        }
        let target = to.map(|to| to.join(&name));
        if kind.is_dir() {
            take(root, &entry.path(), target.as_deref(), packages, budget)?;
        } else if kind.is_file() {
            let size = entry.metadata()?.len();
            if budget.0 == 0 || size > budget.1 {
                return Err(io::Error::new(
                    io::ErrorKind::FileTooLarge,
                    "the plugin is too big to copy",
                ));
            }
            budget.0 -= 1;
            budget.1 -= size;
            if let Some(target) = target {
                std::fs::copy(entry.path(), target)?;
            }
        }
    }
    Ok(())
}

fn left_out(name: &str, at_root: bool, packages: bool) -> bool {
    NEVER.contains(&name)
        || (at_root && NOT_AT_ROOT.contains(&name))
        || (!packages && PACKAGES.contains(&name))
}

/// A print of the plugin in `dir`, with its downloaded packages or without
/// them: every file's path, size and time. Two copies of the same plugin
/// have the same print.
pub(super) fn print(dir: &Path, packages: bool) -> io::Result<String> {
    let mut hasher = DefaultHasher::new();
    walk(dir, dir, packages, &mut hasher)?;
    Ok(format!("{:016x}", hasher.finish()))
}

fn walk(root: &Path, dir: &Path, packages: bool, hasher: &mut DefaultHasher) -> io::Result<()> {
    let mut entries: Vec<_> = std::fs::read_dir(dir)?.filter_map(Result::ok).collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let kind = entry.file_type()?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if kind.is_symlink() || left_out(&name, dir == root, packages) {
            continue;
        }
        let path = entry.path();
        path.strip_prefix(root).unwrap_or(&path).hash(hasher);
        if kind.is_dir() {
            walk(root, &path, packages, hasher)?;
        } else {
            let meta = entry.metadata()?;
            meta.len().hash(hasher);
            let time = meta
                .modified()
                .ok()
                .and_then(|at| at.duration_since(UNIX_EPOCH).ok());
            time.map(|at| at.as_millis()).hash(hasher);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A file of `size` bytes that takes no time to write.
    fn sized(dir: &Path, path: &str, size: u64) {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        let file = std::fs::File::create(path).expect("file");
        file.set_len(size).expect("size");
    }

    #[test]
    fn a_plugin_too_big_with_its_packages_fits_without_them() {
        let root = tempfile::tempdir().expect("dir");
        let dir = root.path();
        sized(dir, "skills/review/SKILL.md", 10);
        sized(dir, "node_modules/small/index.js", 10);
        assert_eq!(fit(dir), Fit::Whole);
        // What never goes does not count.
        sized(dir, ".git/pack", MAX_BYTES + 1);
        assert_eq!(fit(dir), Fit::Whole);

        // Packages count wherever they are.
        sized(dir, "server/node_modules/big/data.bin", MAX_BYTES);
        assert_eq!(fit(dir), Fit::WithoutPackages);
        let before = print(dir, false).expect("print");
        sized(dir, "server/.venv/lib/data.bin", MAX_BYTES);
        assert_eq!(fit(dir), Fit::WithoutPackages);
        // A copy that does not have them is not made again because of them.
        assert_eq!(print(dir, false).expect("print"), before);

        let to = root.path().with_extension("copy");
        copy(dir, &to, false).expect("copy");
        assert!(to.join("skills/review/SKILL.md").is_file());
        assert!(to.join("server").is_dir());
        for gone in ["node_modules", "server/node_modules", "server/.venv"] {
            assert!(!to.join(gone).exists(), "{gone}");
        }
        std::fs::remove_dir_all(&to).expect("clean");

        sized(dir, "assets/film.mp4", MAX_BYTES + 1);
        assert_eq!(fit(dir), Fit::TooBig);
        assert_eq!(fit(&dir.join("gone")), Fit::Whole);
    }
}
