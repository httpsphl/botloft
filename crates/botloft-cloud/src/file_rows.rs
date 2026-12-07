//! Queries for the files between a phone and its computer (spec 28.14).
//! The server never opens one: what it keeps was sealed on the side that
//! sent it.

use rusqlite::{Connection, OptionalExtension, params};

/// How long a file from a phone waits for its computer.
pub const KEEP_MS: i64 = 2 * 3_600_000;
/// How long a file from the computer waits for the phone.
pub const KEEP_DOWN_MS: i64 = 30 * 60_000;
/// How many files one phone may have waiting for its computer.
pub const WAITING_MAX: i64 = 20;
/// How many files may wait for one phone.
pub const WAITING_DOWN_MAX: i64 = 30;

/// Which way a file goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Dir {
    /// From a phone to its computer.
    Up,
    /// From the computer to one of its phones.
    Down,
}

impl Dir {
    fn as_str(self) -> &'static str {
        match self {
            Self::Up => "up",
            Self::Down => "down",
        }
    }

    fn keep_ms(self) -> i64 {
        match self {
            Self::Up => KEEP_MS,
            Self::Down => KEEP_DOWN_MS,
        }
    }

    fn waiting_max(self) -> i64 {
        match self {
            Self::Up => WAITING_MAX,
            Self::Down => WAITING_DOWN_MAX,
        }
    }
}

/// The side a file waits for: only it reads the file and removes it.
#[derive(Debug, Clone, Copy)]
pub enum Taker<'a> {
    /// A computer, for the files its phones sent.
    Computer(&'a str),
    /// A phone, for the files its computer sent it.
    Phone(&'a str),
}

impl<'a> Taker<'a> {
    /// The rows this side may take, with its device as `?2`.
    fn filter(self) -> (&'static str, &'a str) {
        match self {
            Self::Computer(device) => ("dir = 'up' AND computer = ?2", device),
            Self::Phone(device) => ("dir = 'down' AND phone = ?2", device),
        }
    }
}

pub struct NewFile<'a> {
    pub id: &'a str,
    pub account_id: i64,
    pub phone: &'a str,
    pub computer: &'a str,
    pub size: i64,
    pub sha256: &'a str,
    pub dir: Dir,
    pub now: i64,
}

pub struct Waiting {
    pub account_id: i64,
    pub size: i64,
    pub sha256: String,
}

/// Where the sealed bytes of a file are kept, apart from the copies.
pub fn blob_key(account_id: i64, id: &str) -> String {
    format!("{account_id}/files/{id}")
}

/// Whether one more file may wait on `phone`'s side of `dir`: sent by it
/// (`Up`) or sent to it (`Down`).
pub fn has_room(conn: &Connection, phone: &str, dir: Dir, now: i64) -> rusqlite::Result<bool> {
    let waiting: i64 = conn.query_row(
        "SELECT COUNT(*) FROM phone_files WHERE phone = ?1 AND dir = ?2 AND expires_at > ?3",
        params![phone, dir.as_str(), now],
        |row| row.get(0),
    )?;
    Ok(waiting < dir.waiting_max())
}

/// Gives back when the file runs out.
pub fn add(conn: &Connection, file: &NewFile<'_>) -> rusqlite::Result<i64> {
    let expires_at = file.now + file.dir.keep_ms();
    conn.execute(
        "INSERT INTO phone_files \
         (id, account_id, phone, computer, size, sha256, created_at, expires_at, dir) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            file.id,
            file.account_id,
            file.phone,
            file.computer,
            file.size,
            file.sha256,
            file.now,
            expires_at,
            file.dir.as_str()
        ],
    )?;
    Ok(expires_at)
}

/// A file that waits for `taker` and has not run out.
pub fn find(
    conn: &Connection,
    taker: Taker<'_>,
    id: &str,
    now: i64,
) -> rusqlite::Result<Option<Waiting>> {
    let (filter, device) = taker.filter();
    conn.query_row(
        &format!(
            "SELECT account_id, size, sha256 FROM phone_files \
             WHERE id = ?1 AND {filter} AND expires_at > ?3"
        ),
        params![id, device, now],
        |row| {
            Ok(Waiting {
                account_id: row.get(0)?,
                size: row.get(1)?,
                sha256: row.get(2)?,
            })
        },
    )
    .optional()
}

/// The side a file waited for took it: its row goes, and its key comes
/// back for the bytes.
pub fn take(conn: &Connection, taker: Taker<'_>, id: &str) -> rusqlite::Result<Option<String>> {
    let (filter, device) = taker.filter();
    let account: Option<i64> = conn
        .query_row(
            &format!("DELETE FROM phone_files WHERE id = ?1 AND {filter} RETURNING account_id"),
            params![id, device],
            |row| row.get(0),
        )
        .optional()?;
    Ok(account.map(|account| blob_key(account, id)))
}

/// The files that ran out leave; their keys come back for the bytes.
pub fn take_expired(conn: &mut Connection, now: i64) -> rusqlite::Result<Vec<String>> {
    let tx = conn.transaction()?;
    let keys = {
        let mut stmt =
            tx.prepare("DELETE FROM phone_files WHERE expires_at <= ?1 RETURNING account_id, id")?;
        let rows = stmt.query_map([now], |row| {
            Ok(blob_key(row.get(0)?, &row.get::<_, String>(1)?))
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    tx.commit()?;
    Ok(keys)
}

/// The keys of the files a device sent or was sent: they go with it (a
/// computer's phones go with the computer, and so do their files).
pub fn keys_of_device(
    conn: &Connection,
    account_id: i64,
    device: &str,
) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare(
        "SELECT id FROM phone_files WHERE account_id = ?1 AND (phone = ?2 OR computer = ?2)",
    )?;
    stmt.query_map(params![account_id, device], |row| {
        Ok(blob_key(account_id, &row.get::<_, String>(0)?))
    })?
    .collect()
}

/// The keys of every file of an account, for when it goes.
pub fn keys_of_account(conn: &Connection, account_id: i64) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT id FROM phone_files WHERE account_id = ?1")?;
    stmt.query_map([account_id], |row| {
        Ok(blob_key(account_id, &row.get::<_, String>(0)?))
    })?
    .collect()
}
