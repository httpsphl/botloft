//! Adding up what folders take on disk. A link is never followed (a
//! Windows junction is a link too), an entry that cannot be read is left
//! out, and a missing path counts 0: a measurement never fails.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Directory names whose contents a browser makes again by itself: what
/// the "temporary files" of a profile are. Compared without case.
const TEMPORARY: &[&str] = &[
    "Cache",
    "Code Cache",
    "GPUCache",
    "GrShaderCache",
    "ShaderCache",
    "GraphiteDawnCache",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "component_crx_cache",
    "extensions_crx_cache",
];

/// Whether a directory with this name holds temporary files.
pub fn is_temporary_name(name: &str) -> bool {
    TEMPORARY.iter().any(|temp| temp.eq_ignore_ascii_case(name))
}

/// The bytes of the files under `path` (a file counts its own length),
/// leaving out every path in `skip` and what is under it.
pub fn size(path: &Path, skip: &[PathBuf]) -> u64 {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.file_type().is_symlink() || skip.iter().any(|left| left == path) {
        return 0;
    }
    if !meta.is_dir() {
        return meta.len();
    }
    let mut total = 0u64;
    let mut stack = vec![path.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for (entry, kind) in entries(&dir) {
            let child = entry.path();
            if skip.contains(&child) {
                continue;
            }
            match kind {
                Kind::Dir => stack.push(child),
                Kind::File(len) => total = total.saturating_add(len),
            }
        }
    }
    total
}

enum Kind {
    Dir,
    File(u64),
}

/// The readable entries of `dir` that are not links.
fn entries(dir: &Path) -> impl Iterator<Item = (fs::DirEntry, Kind)> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let kind = entry.file_type().ok()?;
            if kind.is_symlink() {
                return None;
            }
            if kind.is_dir() {
                return Some((entry, Kind::Dir));
            }
            let len = entry.metadata().ok()?.len();
            Some((entry, Kind::File(len)))
        })
}

/// One browser profile: everything in it, and what of it is temporary.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ProfileSize {
    pub bytes: u64,
    pub temporary: u64,
}

/// Each profile folder directly under `root`, by folder name.
pub fn profiles(root: &Path) -> HashMap<String, ProfileSize> {
    let mut found = HashMap::new();
    for (entry, kind) in entries(root) {
        let name = entry.file_name().to_string_lossy().into_owned();
        let size = match kind {
            Kind::Dir => profile(&entry.path()),
            // A file beside the profiles still takes room.
            Kind::File(len) => ProfileSize {
                bytes: len,
                temporary: 0,
            },
        };
        found.insert(name, size);
    }
    found
}

/// A profile, in one pass: a temporary-file directory counts as temporary
/// directly in the profile or one level below it, never deeper.
fn profile(dir: &Path) -> ProfileSize {
    let mut size = ProfileSize::default();
    for (entry, kind) in entries(dir) {
        match kind {
            Kind::File(len) => size.bytes = size.bytes.saturating_add(len),
            Kind::Dir => {
                let path = entry.path();
                if is_temporary(&entry) {
                    let bytes = self::size(&path, &[]);
                    size.bytes = size.bytes.saturating_add(bytes);
                    size.temporary = size.temporary.saturating_add(bytes);
                    continue;
                }
                for (inner, inner_kind) in entries(&path) {
                    let bytes = match inner_kind {
                        Kind::File(len) => len,
                        Kind::Dir => self::size(&inner.path(), &[]),
                    };
                    size.bytes = size.bytes.saturating_add(bytes);
                    if matches!(inner_kind, Kind::Dir) && is_temporary(&inner) {
                        size.temporary = size.temporary.saturating_add(bytes);
                    }
                }
            }
        }
    }
    size
}

fn is_temporary(entry: &fs::DirEntry) -> bool {
    entry.file_name().to_str().is_some_and(is_temporary_name)
}

/// The temporary-file directories of a profile (see [`profile`]), real
/// directories only.
pub fn temporary_dirs(profile: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for (entry, kind) in entries(profile) {
        if !matches!(kind, Kind::Dir) {
            continue;
        }
        if is_temporary(&entry) {
            found.push(entry.path());
            continue;
        }
        for (inner, inner_kind) in entries(&entry.path()) {
            if matches!(inner_kind, Kind::Dir) && is_temporary(&inner) {
                found.push(inner.path());
            }
        }
    }
    found
}

/// The bytes of every entry directly under `root` and of every entry one
/// level below those, by full path: the crews' folders and the agents'.
pub fn two_levels(root: &Path) -> HashMap<PathBuf, u64> {
    let mut found = HashMap::new();
    for (entry, kind) in entries(root) {
        let path = entry.path();
        let bytes = match kind {
            Kind::File(len) => len,
            Kind::Dir => {
                let mut sum = 0u64;
                for (inner, inner_kind) in entries(&path) {
                    let bytes = match inner_kind {
                        Kind::File(len) => len,
                        Kind::Dir => size(&inner.path(), &[]),
                    };
                    sum = sum.saturating_add(bytes);
                    found.insert(inner.path(), bytes);
                }
                sum
            }
        };
        found.insert(path, bytes);
    }
    found
}
