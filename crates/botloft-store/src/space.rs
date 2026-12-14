//! How much room the database takes on disk, and its compaction (the "Disk
//! space" page): the database file, its write-ahead file and its
//! shared-memory file, and the pages SQLite keeps free inside the file.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use crate::{BUSY_WAIT, Result, Store};

/// How long each checkpoint of a compaction waits for readers, and for how
/// long the last one is tried again, while every other caller of the store
/// waits. That limit is read off the clock: a count of tries takes several
/// times longer where short sleeps are stretched, and each wait is many.
const READERS_WAIT: Duration = Duration::from_millis(300);
const LAST_WITHIN: Duration = Duration::from_secs(3);
const BETWEEN_TRIES: Duration = Duration::from_millis(200);

/// Room a compaction needs on the disk beyond the rewritten database.
const COMPACT_MARGIN: u64 = 32 * 1024 * 1024;

/// The free room on the database's disk a [`Store::compact`] needs: the
/// rewritten database goes through the write-ahead file first, so about the
/// size it will have (`main` minus its `free_pages`), plus 5 percent and
/// [`COMPACT_MARGIN`].
pub fn compact_needs(main: u64, free_pages: u64) -> u64 {
    let rewritten = main.saturating_sub(free_pages);
    rewritten
        .saturating_add(rewritten / 20)
        .saturating_add(COMPACT_MARGIN)
}

/// What a [`Store::compact`] did.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Compacted {
    /// Bytes freed across the three files; 0 when they grew.
    pub freed: u64,
    /// The write-ahead file was moved into the database and emptied. When
    /// false, a reader kept an older moment open (a copy being made, the
    /// tunnel) through every try: the rewritten database waits in the
    /// write-ahead file, which a later checkpoint moves and empties.
    pub settled: bool,
}

/// The sizes of the database's three files, in bytes; a missing file is 0.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct DbFiles {
    pub main: u64,
    /// The write-ahead file (`-wal`).
    pub wal: u64,
    /// The shared-memory file (`-shm`).
    pub shm: u64,
}

impl DbFiles {
    /// The sizes of the files of the database at `db`.
    pub fn of(db: &Path) -> Self {
        Self {
            main: size(db),
            wal: size(&with_suffix(db, "-wal")),
            shm: size(&with_suffix(db, "-shm")),
        }
    }

    pub fn total(&self) -> u64 {
        self.main.saturating_add(self.wal).saturating_add(self.shm)
    }
}

fn with_suffix(db: &Path, suffix: &str) -> PathBuf {
    let mut name = db.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn size(path: &Path) -> u64 {
    std::fs::metadata(path).map_or(0, |meta| meta.len())
}

impl Store {
    /// The bytes of the pages SQLite keeps free inside the database file,
    /// which a [`Store::compact`] gives back; 0 for a database in memory.
    pub fn free_page_bytes(&self) -> Result<u64> {
        if self.file().is_none() {
            return Ok(0);
        }
        let pages: i64 = self
            .conn
            .query_row("PRAGMA freelist_count", [], |row| row.get(0))?;
        let page_size: i64 = self
            .conn
            .query_row("PRAGMA page_size", [], |row| row.get(0))?;
        let pages = u64::try_from(pages).unwrap_or(0);
        let page_size = u64::try_from(page_size).unwrap_or(0);
        Ok(pages.saturating_mul(page_size))
    }

    /// Gives the free pages and the write-ahead file back to the disk:
    /// checkpoints the write-ahead file, rewrites the database without its
    /// free pages, and checkpoints again, a few times if a reader keeps it
    /// from finishing. A database in memory does nothing and frees 0.
    ///
    /// It runs on the store's own connection, so every other caller waits
    /// for it: a few seconds on a big database.
    pub fn compact(&self) -> Result<Compacted> {
        let Some(db) = self.file() else {
            return Ok(Compacted {
                freed: 0,
                settled: true,
            });
        };
        let before = DbFiles::of(&db).total();
        self.conn.busy_timeout(READERS_WAIT)?;
        let settled = self.rewrite();
        self.conn.busy_timeout(BUSY_WAIT)?;
        let settled = settled?;
        let after = DbFiles::of(&db).total();
        Ok(Compacted {
            freed: before.saturating_sub(after),
            settled,
        })
    }

    /// The checkpoint, the `VACUUM` and the last checkpoint, tried again
    /// while a reader is in the way. Whether that one finished.
    fn rewrite(&self) -> Result<bool> {
        // A reader in the way here only leaves more for the last one.
        self.checkpoint()?;
        if let Err(failed) = self.conn.execute("VACUUM", []) {
            // What it wrote went through the write-ahead file (a full disk
            // fills it): give that room back now, as far as one can.
            let _ = self.checkpoint();
            return Err(failed.into());
        }
        let give_up = Instant::now() + LAST_WITHIN;
        while !self.checkpoint()? {
            if Instant::now() + BETWEEN_TRIES >= give_up {
                return Ok(false);
            }
            std::thread::sleep(BETWEEN_TRIES);
        }
        Ok(true)
    }

    /// Moves the write-ahead file into the database and empties it. Whether
    /// it did: a reader that still holds an older moment (a copy being
    /// made) leaves part of it behind.
    fn checkpoint(&self) -> Result<bool> {
        let (busy, log, moved): (i64, i64, i64) =
            self.conn
                .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| {
                    Ok((row.get(0)?, row.get(1)?, row.get(2)?))
                })?;
        Ok(busy == 0 && log == moved)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compaction_shrinks_the_file_and_keeps_the_data() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("botloft.db");
        let store = Store::open(&path).expect("open");
        let filler = "x".repeat(4096);
        for i in 0..1500 {
            store
                .conn
                .execute(
                    "INSERT INTO settings (key, value) VALUES (?1, ?2)",
                    (format!("filler-{i}"), &filler),
                )
                .expect("insert");
        }
        store
            .conn
            .execute(
                "INSERT INTO settings (key, value) VALUES ('kept', 'yes')",
                [],
            )
            .expect("insert kept");
        store
            .conn
            .execute("DELETE FROM settings WHERE key LIKE 'filler-%'", [])
            .expect("delete");
        store.checkpoint().expect("checkpoint");
        assert!(store.free_page_bytes().expect("free") > 1_000_000);
        let before = DbFiles::of(&path);

        let compacted = store.compact().expect("compact");

        let after = DbFiles::of(&path);
        assert!(compacted.settled);
        let freed = compacted.freed;
        assert!(after.main < before.main, "{before:?} -> {after:?}");
        assert_eq!(after.wal, 0);
        assert_eq!(freed, before.total() - after.total());
        assert!(freed > 1_000_000, "freed {freed}");
        assert_eq!(store.free_page_bytes().expect("free"), 0);
        let kept: String = store
            .conn
            .query_row("SELECT value FROM settings WHERE key = 'kept'", [], |row| {
                row.get(0)
            })
            .expect("kept");
        assert_eq!(kept, "yes");
        drop(store);
        // Still a sound database after it was rewritten.
        let reopened = Store::open(&path).expect("reopen");
        let ok: String = reopened
            .conn
            .query_row("PRAGMA integrity_check", [], |row| row.get(0))
            .expect("check");
        assert_eq!(ok, "ok");
    }

    #[test]
    fn a_reader_holding_an_older_moment_leaves_it_unsettled() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("botloft.db");
        let store = Store::open(&path).expect("open");
        let filler = "x".repeat(4096);
        for i in 0..300 {
            store
                .conn
                .execute(
                    "INSERT INTO settings (key, value) VALUES (?1, ?2)",
                    (format!("filler-{i}"), &filler),
                )
                .expect("insert");
        }
        store
            .conn
            .execute("DELETE FROM settings WHERE key LIKE 'filler-%'", [])
            .expect("delete");
        store.checkpoint().expect("checkpoint");
        let before = DbFiles::of(&path);

        // A copy being made: a read that started before the compaction.
        let reader = rusqlite::Connection::open_with_flags(
            &path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )
        .expect("reader");
        reader.execute_batch("BEGIN").expect("begin");
        let _: i64 = reader
            .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
            .expect("read");
        let started = Instant::now();
        let unsettled = store.compact().expect("compact");
        let waited = started.elapsed();
        let during = DbFiles::of(&path);
        assert!(!unsettled.settled, "{before:?} -> {during:?}");
        // The limit, with wide room for what runs before it and for the try
        // under way when it passes, on a machine that stretches short sleeps.
        assert!(waited < LAST_WITHIN + Duration::from_secs(5), "{waited:?}");
        // The rewritten database waits in the write-ahead file.
        assert!(during.wal > 0, "{before:?} -> {during:?}");
        assert_eq!(during.main, before.main, "{before:?} -> {during:?}");

        reader.execute_batch("COMMIT").expect("end the read");
        drop(reader);
        let settled = store.compact().expect("compact again");
        let after = DbFiles::of(&path);
        assert!(settled.settled);
        assert_eq!(after.wal, 0);
        assert!(after.main < before.main, "{before:?} -> {after:?}");
        // The store waits for locks as long as before.
        let wait: i64 = store
            .conn
            .query_row("PRAGMA busy_timeout", [], |row| row.get(0))
            .expect("busy timeout");
        assert_eq!(u128::try_from(wait).expect("wait"), BUSY_WAIT.as_millis());
    }

    #[test]
    fn a_database_in_memory_is_left_alone() {
        let store = Store::open_in_memory().expect("store");
        assert_eq!(store.free_page_bytes().expect("free"), 0);
        let compacted = store.compact().expect("compact");
        assert_eq!(compacted.freed, 0);
        assert!(compacted.settled);
    }

    #[test]
    fn compacting_needs_the_rewritten_size_and_a_margin() {
        const MIB: u64 = 1024 * 1024;
        // 100 MiB of which 20 are free pages: 80 + 4 + 32.
        assert_eq!(compact_needs(100 * MIB, 20 * MIB), 116 * MIB);
        assert_eq!(compact_needs(0, 0), 32 * MIB);
        // Free pages never count for more than the file.
        assert_eq!(compact_needs(10 * MIB, 50 * MIB), 32 * MIB);
        assert_eq!(compact_needs(u64::MAX, 0), u64::MAX);
    }

    #[test]
    fn missing_files_count_nothing() {
        let dir = tempfile::tempdir().expect("tempdir");
        let files = DbFiles::of(&dir.path().join("none.db"));
        assert_eq!(files, DbFiles::default());
        assert_eq!(files.total(), 0);
    }
}
