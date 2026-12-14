//! The server's own SQLite database: one connection behind a mutex, queries
//! short, migrations numbered in `migrations/`.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, TryLockError};
use std::time::Duration;

use rusqlite::Connection;

use crate::error::ApiError;

/// How long a query waits for another process's lock on the file.
const BUSY: Duration = Duration::from_secs(5);
/// How long the health check's read waits for it.
const QUICK: Duration = Duration::from_millis(250);
/// How often the health check looks again at a connection in use.
const RETRY: Duration = Duration::from_millis(10);

/// `(version, sql)`; versions are consecutive and match the file prefix.
const MIGRATIONS: &[(u32, &str)] = &[
    (1, include_str!("../migrations/0001_accounts.sql")),
    (2, include_str!("../migrations/0002_copies.sql")),
    (3, include_str!("../migrations/0003_mobile.sql")),
    (4, include_str!("../migrations/0004_push.sql")),
    (5, include_str!("../migrations/0005_phone_files.sql")),
    (6, include_str!("../migrations/0006_account_key.sql")),
    (7, include_str!("../migrations/0007_files_down.sql")),
];

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
    /// Whether the last health check failed, so a change is logged once.
    failing: Arc<AtomicBool>,
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.busy_timeout(BUSY)?;
        Self::ready(conn)
    }

    pub fn memory() -> rusqlite::Result<Self> {
        Self::ready(Connection::open_in_memory()?)
    }

    fn ready(mut conn: Connection) -> rusqlite::Result<Self> {
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrate(&mut conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            failing: Arc::new(AtomicBool::new(false)),
        })
    }

    /// A consistent copy of the database at `path`, which must not exist yet
    /// (`botloft-cloud backup`): safe while the server runs.
    pub fn snapshot_to(&self, path: &Path) -> rusqlite::Result<()> {
        let conn = self
            .conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        conn.execute("VACUUM INTO ?1", [path.to_string_lossy().as_ref()])?;
        Ok(())
    }

    /// Runs `work` with the connection. Keep it short: the lock is shared.
    pub(crate) fn run<T>(
        &self,
        work: impl FnOnce(&mut Connection) -> rusqlite::Result<T>,
    ) -> Result<T, ApiError> {
        let mut conn = self
            .conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        work(&mut conn).map_err(ApiError::from)
    }

    /// Whether the database answers a read within about `wait` (`GET
    /// /health`, spec 27.2). The connection is taken only when it is free,
    /// looked at again until `wait` runs out, so the check never queues
    /// behind a long write; the read itself waits at most `QUICK` for the
    /// file's lock. A change between usable and not is logged once.
    pub(crate) async fn usable(&self, wait: Duration) -> bool {
        let deadline = tokio::time::Instant::now() + wait;
        let failure = loop {
            // Plain values only: no guard is kept across the sleep.
            let read = self
                .try_read()
                .map(|read| read.map(|_| ()).map_err(|err| err.to_string()));
            match read {
                Some(Ok(())) => break None,
                Some(Err(why)) => break Some(why),
                None if tokio::time::Instant::now() >= deadline => {
                    break Some("still in use".to_owned());
                }
                None => tokio::time::sleep(RETRY).await,
            }
        };
        let was_failing = self.failing.swap(failure.is_some(), Ordering::Relaxed);
        match (&failure, was_failing) {
            // The schema version's read holds no value of anyone.
            (Some(why), false) => tracing::warn!("the database fails the health check: {why}"),
            (None, true) => tracing::info!("the database passes the health check again"),
            _ => {}
        }
        failure.is_none()
    }

    /// The schema version, if the connection is free right now.
    fn try_read(&self) -> Option<rusqlite::Result<u32>> {
        let conn = match self.conn.try_lock() {
            Ok(conn) => conn,
            Err(TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(TryLockError::WouldBlock) => return None,
        };
        if let Err(err) = conn.busy_timeout(QUICK) {
            return Some(Err(err));
        }
        let version = conn.pragma_query_value(None, "user_version", |row| row.get(0));
        // Back to the wait every other query has; a failure here shows up
        // as one in the next query.
        let _ = conn.busy_timeout(BUSY);
        Some(version)
    }
}

fn migrate(conn: &mut Connection) -> rusqlite::Result<()> {
    let current: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    for (version, sql) in MIGRATIONS.iter().filter(|(version, _)| *version > current) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    #[test]
    fn a_snapshot_is_a_database_of_its_own() {
        let dir = tempfile::tempdir().expect("dir");
        let db = Db::memory().expect("db");
        db.run(|conn| {
            conn.execute(
                "INSERT INTO accounts (email, created_at) VALUES ('a@b.c', 1)",
                [],
            )
        })
        .expect("row");
        let copy = dir.path().join("copy.db");
        db.snapshot_to(&copy).expect("snapshot");
        let back = Db::open(&copy).expect("open the copy");
        let email: String = back
            .run(|conn| conn.query_row("SELECT email FROM accounts", [], |row| row.get(0)))
            .expect("email");
        assert_eq!(email, "a@b.c");
        // It will not overwrite a copy that is there.
        assert!(db.snapshot_to(&copy).is_err());
    }

    /// Holds the connection on another thread, as a long write would, until
    /// the returned sender is used or dropped.
    pub(crate) fn hold(db: &Db) -> (std::sync::mpsc::Sender<()>, std::thread::JoinHandle<()>) {
        let (held, is_held) = std::sync::mpsc::channel();
        let (free, until_free) = std::sync::mpsc::channel::<()>();
        let holder = db.clone();
        let thread = std::thread::spawn(move || {
            holder
                .run(|_| {
                    let _ = held.send(());
                    let _ = until_free.recv();
                    Ok(())
                })
                .expect("held");
        });
        is_held.recv().expect("the connection is held");
        (free, thread)
    }

    #[tokio::test]
    async fn the_health_read_gives_up_on_a_held_connection_and_recovers() {
        let db = Db::memory().expect("db");
        assert!(db.usable(Duration::from_millis(100)).await);

        let (free, thread) = hold(&db);
        let started = std::time::Instant::now();
        assert!(!db.usable(Duration::from_millis(100)).await);
        // It gave up near its bound, not after the holder let go.
        assert!(started.elapsed() < Duration::from_secs(2));
        assert!(db.failing.load(Ordering::Relaxed));
        // Still failing: the state stays, nothing new to log.
        assert!(!db.usable(Duration::from_millis(20)).await);

        free.send(()).expect("free");
        thread.join().expect("thread");
        assert!(db.usable(Duration::from_millis(100)).await);
        assert!(!db.failing.load(Ordering::Relaxed));
        // The connection still works for everything else.
        let version: u32 = db
            .run(|conn| conn.pragma_query_value(None, "user_version", |row| row.get(0)))
            .expect("version");
        assert_eq!(version as usize, MIGRATIONS.len());
    }

    #[test]
    fn a_new_database_has_every_table() {
        let db = Db::memory().expect("db");
        let tables: Vec<String> = db
            .run(|conn| {
                let mut stmt = conn
                    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")?;
                stmt.query_map([], |row| row.get(0))?.collect()
            })
            .expect("tables");
        for name in [
            "accounts",
            "attempts",
            "copies",
            "deletions",
            "devices",
            "logins",
            "pairings",
            "push_subscriptions",
            "relay_queue",
        ] {
            assert!(tables.iter().any(|table| table == name), "{name}");
        }
    }
}
