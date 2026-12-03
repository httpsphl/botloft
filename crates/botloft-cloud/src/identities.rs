//! Queries for signing in with Google (spec 47.3): which account a Google
//! sign-in belongs to, and the device it becomes.

use rusqlite::{Connection, OptionalExtension, params};

use crate::google::GoogleUser;
use crate::profile::clean_name;

pub const GOOGLE: &str = "google";

/// The account a sign-in landed in.
pub struct Joined {
    pub email: String,
    pub created: bool,
}

/// The new device of a Google sign-in, in the account that sign-in used
/// before; else the account with its (confirmed) e-mail, which then also
/// takes Google; else a new account.
pub fn join(
    conn: &mut Connection,
    user: &GoogleUser,
    device: (&str, &str),
    token_hash: &str,
    now: i64,
) -> rusqlite::Result<Joined> {
    let (device_id, device_name) = device;
    let tx = conn.transaction()?;
    let known: Option<i64> = tx
        .query_row(
            "SELECT account_id FROM identities WHERE provider = ?1 AND subject = ?2",
            params![GOOGLE, user.subject],
            |row| row.get(0),
        )
        .optional()?;
    let (account_id, created) = match known {
        Some(id) => (id, false),
        None => {
            let existing: Option<i64> = tx
                .query_row(
                    "SELECT id FROM accounts WHERE email = ?1",
                    [&user.email],
                    |row| row.get(0),
                )
                .optional()?;
            let (id, created) = match existing {
                Some(id) => (id, false),
                None => {
                    tx.execute(
                        "INSERT INTO accounts (email, created_at) VALUES (?1, ?2)",
                        params![user.email, now],
                    )?;
                    (tx.last_insert_rowid(), true)
                }
            };
            tx.execute(
                "INSERT INTO identities (provider, subject, account_id, created_at) \
                 VALUES (?1, ?2, ?3, ?4)",
                params![GOOGLE, user.subject, id, now],
            )?;
            (id, created)
        }
    };
    if let Some(name) = user.name.as_deref().and_then(clean_name) {
        tx.execute(
            "UPDATE accounts SET name = ?1 WHERE id = ?2 AND name IS NULL",
            params![name, account_id],
        )?;
    }
    let email: String = tx.query_row(
        "SELECT email FROM accounts WHERE id = ?1",
        [account_id],
        |row| row.get(0),
    )?;
    tx.execute(
        "INSERT INTO devices (id, account_id, name, token_hash, created_at, last_used_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![device_id, account_id, device_name, token_hash, now],
    )?;
    tx.commit()?;
    Ok(Joined { email, created })
}

/// Whether the account can sign in with Google.
pub fn has_google(conn: &Connection, account_id: i64) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM identities WHERE account_id = ?1 AND provider = ?2)",
        params![account_id, GOOGLE],
        |row| row.get(0),
    )
}
