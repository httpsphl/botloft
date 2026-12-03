//! Queries for the key requests (spec 47.4).

use rusqlite::{Connection, OptionalExtension, params};

/// How long a computer waits for another to answer.
pub const REQUEST_TTL_MS: i64 = 600_000;

pub struct Open {
    pub id: String,
    pub device: String,
    pub device_name: String,
    pub public_key: String,
    pub created_at: i64,
}

/// One request per computer: a new one takes the place of the last.
pub fn insert(
    conn: &mut Connection,
    id: &str,
    account_id: i64,
    device_id: &str,
    public_key: &str,
    now: i64,
) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM key_requests WHERE device_id = ?1", [device_id])?;
    tx.execute(
        "INSERT INTO key_requests (id, account_id, device_id, public_key, created_at, expires_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            id,
            account_id,
            device_id,
            public_key,
            now,
            now + REQUEST_TTL_MS
        ],
    )?;
    tx.commit()
}

/// The account's requests still waiting, from computers other than `except`.
pub fn open(
    conn: &Connection,
    account_id: i64,
    except: &str,
    now: i64,
) -> rusqlite::Result<Vec<Open>> {
    let mut stmt = conn.prepare(
        "SELECT key_requests.id, key_requests.device_id, devices.name, key_requests.public_key, \
         key_requests.created_at FROM key_requests JOIN devices ON devices.id = key_requests.device_id \
         WHERE key_requests.account_id = ?1 AND key_requests.device_id <> ?2 \
         AND key_requests.state = 'pending' AND key_requests.expires_at > ?3 \
         ORDER BY key_requests.created_at",
    )?;
    stmt.query_map(params![account_id, except, now], |row| {
        Ok(Open {
            id: row.get(0)?,
            device: row.get(1)?,
            device_name: row.get(2)?,
            public_key: row.get(3)?,
            created_at: row.get(4)?,
        })
    })?
    .collect()
}

/// What the asking computer finds.
pub enum Status {
    Gone,
    Pending,
    Refused,
    Answered(String),
}

/// The state of the asker's own request; an answer is handed out once.
pub fn take(
    conn: &mut Connection,
    account_id: i64,
    device_id: &str,
    id: &str,
    now: i64,
) -> rusqlite::Result<Status> {
    let tx = conn.transaction()?;
    let row: Option<(String, Option<String>, i64)> = tx
        .query_row(
            "SELECT state, sealed, expires_at FROM key_requests \
             WHERE id = ?1 AND account_id = ?2 AND device_id = ?3",
            params![id, account_id, device_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    let status = match row {
        None => Status::Gone,
        Some((state, Some(sealed), _)) if state == "answered" => {
            tx.execute("DELETE FROM key_requests WHERE id = ?1", [id])?;
            Status::Answered(sealed)
        }
        Some((state, _, _)) if state == "refused" => {
            tx.execute("DELETE FROM key_requests WHERE id = ?1", [id])?;
            Status::Refused
        }
        Some((_, _, expires)) if expires <= now => Status::Gone,
        Some(_) => Status::Pending,
    };
    tx.commit()?;
    Ok(status)
}

/// Another computer answers or refuses a request still waiting; the asker,
/// or `None` when there is no such request.
pub fn settle(
    conn: &Connection,
    account_id: i64,
    answerer: &str,
    id: &str,
    sealed: Option<&str>,
    now: i64,
) -> rusqlite::Result<Option<String>> {
    let asker: Option<String> = conn
        .query_row(
            "SELECT device_id FROM key_requests WHERE id = ?1 AND account_id = ?2 \
             AND device_id <> ?3 AND state = 'pending' AND expires_at > ?4",
            params![id, account_id, answerer, now],
            |row| row.get(0),
        )
        .optional()?;
    if asker.is_some() {
        let state = if sealed.is_some() {
            "answered"
        } else {
            "refused"
        };
        conn.execute(
            "UPDATE key_requests SET state = ?1, sealed = ?2 WHERE id = ?3",
            params![state, sealed, id],
        )?;
    }
    Ok(asker)
}

/// The asker gives up on its own request.
pub fn cancel(
    conn: &Connection,
    account_id: i64,
    device_id: &str,
    id: &str,
) -> rusqlite::Result<bool> {
    let removed = conn.execute(
        "DELETE FROM key_requests WHERE id = ?1 AND account_id = ?2 AND device_id = ?3",
        params![id, account_id, device_id],
    )?;
    Ok(removed > 0)
}

/// The account's other computers, which hear of a new request.
pub fn other_computers(
    conn: &Connection,
    account_id: i64,
    except: &str,
) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare(
        "SELECT id FROM devices WHERE account_id = ?1 AND kind = 'computer' AND id <> ?2",
    )?;
    stmt.query_map(params![account_id, except], |row| row.get(0))?
        .collect()
}
