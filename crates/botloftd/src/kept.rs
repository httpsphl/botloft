//! What Botloft remembers of a program between daemons, in a small JSON
//! file (spec 53.2, 53.8): the models it listed last, so a reading that
//! fails leaves them, and which build of the program listed them.

use std::io;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use serde::de::DeserializeOwned;
use tracing::warn;

/// A file read once and written whole on each change. Safe to use with the
/// store locked: nothing here locks it.
pub(crate) struct KeptFile<T>(Mutex<Option<T>>);

impl<T> Default for KeptFile<T> {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

impl<T: Clone + Default + Serialize + DeserializeOwned> KeptFile<T> {
    /// What `file` has, from this daemon or an earlier one.
    pub fn get(&self, file: &Path) -> T {
        lock(&self.0).get_or_insert_with(|| read(file)).clone()
    }

    pub fn change(&self, file: &Path, change: impl FnOnce(&mut T)) {
        let mut kept = lock(&self.0);
        let kept = kept.get_or_insert_with(|| read(file));
        change(kept);
        if let Err(err) = write(file, kept) {
            warn!(file = %file.display(), "could not keep what was read: {err}");
        }
    }
}

pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A file that is missing or cannot be read has nothing yet.
fn read<T: Default + DeserializeOwned>(file: &Path) -> T {
    std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn write<T: Serialize>(file: &Path, kept: &T) -> io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let staged = file.with_extension("json.new");
    std::fs::write(&staged, serde_json::to_vec(kept)?)?;
    std::fs::rename(&staged, file)
}

/// Tells one build of the program from another without running it.
pub(crate) fn stamp(program: &Path) -> String {
    let about = std::fs::metadata(program).ok();
    let changed = about
        .as_ref()
        .and_then(|about| about.modified().ok())
        .and_then(|at| at.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |at| at.as_millis());
    let size = about.map_or(0, |about| about.len());
    format!("{size}:{changed}:{}", program.display())
}

/// Whether what happened at `at` is `every` old, or never happened.
pub(crate) fn is_old(at: Option<i64>, now: i64, every: i64) -> bool {
    // A clock set back makes any age negative: it is time again.
    at.is_none_or(|at| !(0..every).contains(&(now - at)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_kept_survives_and_a_broken_file_has_nothing() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("models").join("known.json");
        let kept = KeptFile::<Vec<String>>::default();
        assert!(kept.get(&file).is_empty());
        kept.change(&file, |names| names.push("Opus 5.6".to_owned()));
        // The next daemon.
        let next = KeptFile::<Vec<String>>::default();
        assert_eq!(next.get(&file), ["Opus 5.6"]);
        std::fs::write(&file, "{ not json").expect("break");
        assert_eq!(next.get(&file), ["Opus 5.6"], "it was read already");
        let next = KeptFile::<Vec<String>>::default();
        assert!(next.get(&file).is_empty());
    }

    #[test]
    fn it_is_old_after_a_while_or_when_the_clock_moved_back() {
        assert!(is_old(None, 0, 10));
        assert!(!is_old(Some(100), 109, 10));
        assert!(is_old(Some(100), 110, 10));
        assert!(is_old(Some(100), 99, 10));
    }
}
