//! A copy of the database from before its schema changes (spec 12). An
//! update that goes wrong, or that the owner takes back, still finds the
//! data as the earlier Botloft read it.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Connection;

use crate::{Result, Store, StoreError, copier, migrate};

const PREFIX: &str = "botloft-v";
const SUFFIX: &str = ".db";

/// Where the copies go and how many stay.
#[derive(Debug, Clone, Copy)]
pub struct CopiesBefore<'a> {
    /// A folder next to the database, made with the first copy.
    pub dir: &'a Path,
    /// The moment, as it goes in the copy's name; a later one sorts after.
    pub stamp: &'a str,
    /// How many schema versions keep a copy, the newest of each. The copy
    /// just made always stays.
    pub keep: usize,
}

impl Store {
    /// [`Store::open`] for a database whose data matters. When its schema
    /// is about to change, a copy of it as it is goes to `copies` first, and
    /// without that copy nothing changes. A database that is new, or
    /// already at this build's schema, gets none.
    pub fn open_keeping_copy(path: &Path, copies: &CopiesBefore<'_>) -> Result<Self> {
        Self::init_with(Connection::open(path)?, Some(copies), migrate::MIGRATIONS)
    }
}

impl StoreError {
    /// Names the copy made before the migration that failed.
    pub(crate) fn with_copy(self, made: Option<PathBuf>) -> Self {
        match self {
            Self::Migration {
                version, source, ..
            } => Self::Migration {
                version,
                copy: made,
                source,
            },
            other => other,
        }
    }
}

/// Copies the database of `conn` when `migrations` are about to change a
/// schema that holds data, and returns where the copy is.
pub(crate) fn copy_first(
    conn: &Connection,
    copies: &CopiesBefore<'_>,
    migrations: &[(u32, &str)],
) -> Result<Option<PathBuf>> {
    let current = migrate::version(conn, migrations)?;
    let latest = migrations.last().map_or(0, |(version, _)| *version);
    // Version 0 is a database nothing was written to yet.
    if current == 0 || current >= latest {
        return Ok(None);
    }
    fs::create_dir_all(copies.dir).map_err(|err| StoreError::CopyBefore(Box::new(err)))?;
    let copy = free_name(copies.dir, current, copies.stamp);
    if let Err(err) = copier::vacuum_into(conn, &copy) {
        // Half a copy must not pass for a whole one.
        let _ = fs::remove_file(&copy);
        return Err(StoreError::CopyBefore(Box::new(err)));
    }
    prune(copies.dir, &copy, current, copies.keep);
    Ok(Some(copy))
}

/// `botloft-v<schema>-<stamp>.db`, with a number after it when two copies
/// are made in the same moment.
fn free_name(dir: &Path, version: u32, stamp: &str) -> PathBuf {
    let named = |extra: &str| dir.join(format!("{PREFIX}{version}-{stamp}{extra}{SUFFIX}"));
    let first = named("");
    if !first.exists() {
        return first;
    }
    (2..1000)
        .map(|n| named(&format!("-{n}")))
        .find(|path| !path.exists())
        .unwrap_or(first)
}

/// The schema version and the stamp in a copy's name.
fn parse(path: &Path) -> Option<(u32, String)> {
    let name = path.file_name()?.to_str()?;
    let (version, stamp) = name
        .strip_prefix(PREFIX)?
        .strip_suffix(SUFFIX)?
        .split_once('-')?;
    Some((version.parse().ok()?, stamp.to_owned()))
}

/// Leaves the newest copy of each schema version, for the `keep` versions
/// copied last. `made`, of schema `version`, stays whatever its stamp says:
/// a clock set back must not delete the copy of the data about to change.
/// Files that are not copies are not touched.
fn prune(dir: &Path, made: &Path, version: u32, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut others: Vec<(String, u32, PathBuf)> = entries
        .filter_map(|entry| Some(entry.ok()?.path()))
        .filter(|path| path != made)
        .filter_map(|path| {
            let (version, stamp) = parse(&path)?;
            Some((stamp, version, path))
        })
        .collect();
    others.sort_by(|a, b| b.0.cmp(&a.0));
    let mut kept = vec![version];
    for (_, version, path) in others {
        if kept.len() < keep && !kept.contains(&version) {
            kept.push(version);
        } else {
            // One that stays now goes the next time.
            let _ = fs::remove_file(path);
        }
    }
}

#[cfg(test)]
#[path = "before_update_tests.rs"]
mod tests;
