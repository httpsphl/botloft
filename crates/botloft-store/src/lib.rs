//! SQLite storage for the Botloft daemon: connection setup, numbered
//! migrations (`migrations/NNNN_name.sql`) and repositories.
//!
//! One [`Store`] wraps one connection. The daemon keeps a single store behind
//! a mutex; queries are short, so there is no connection pool.

mod agent_keys;
mod allow_rules;
mod approvals;
mod before_update;
mod bot_chrome;
mod bot_connectors;
mod bot_plugins;
mod bot_skills;
mod bots;
mod browser_sites;
mod builds;
mod cards;
mod chat;
mod cloud_results;
mod cloud_routines;
mod cloud_tasks;
mod conversations;
mod copier;
mod costs;
mod crew_access;
mod crew_logos;
mod crew_order;
mod crews;
mod delete;
mod deliveries;
mod desktop_grants;
mod devices;
mod error;
mod fingerprint;
mod git_events;
mod history;
mod imports;
mod key_scan;
mod light;
mod main_assistant;
mod mascot;
mod mcp_servers;
mod memory_forgets;
mod messages;
mod migrate;
mod moves;
mod outside;
#[cfg(test)]
mod plans;
mod posts;
mod questions;
mod reactions;
mod routine_runs;
mod routines;
mod search;
mod settings;
mod signals;
mod site_logins;
mod space;
mod tasks;
mod today;
mod trackers;
mod usage;
mod versions;

use std::path::Path;
use std::str::FromStr;
use std::time::Duration;

use rusqlite::types::Type;
use rusqlite::{Connection, Row, ffi};

pub use approvals::ApprovalRecord;
pub use before_update::CopiesBefore;
pub use bots::BotRecord;
pub use cloud_results::CloudResult;
pub use cloud_routines::{CloudRoutine, cloud_task_url};
pub use cloud_tasks::{CloudCopy, CloudRepo};
pub use conversations::ConversationRecord;
pub use copier::Copier;
pub use costs::{Spent, TurnCost};
pub use crew_access::{AccessKinds, CrewAccessRecord};
pub use crew_logos::LogoPictures;
pub use deliveries::DeliveryOutcome;
pub use error::{Result, StoreError};
pub use history::Pruned;
pub use key_scan::{Pasted, pasted_id};
pub use memory_forgets::MemoryForget;
pub use messages::MessageFilter;
pub use migrate::LATEST_VERSION;
pub use posts::NewsFeedRecord;
pub use questions::{Answered, QuestionRecord};
pub use search::{Found, SearchFilter, fts_query};
pub use space::{Compacted, DbFiles, compact_needs};
pub use tasks::TaskFilter;
pub use trackers::TrackerRecord;

/// How long a connection waits for a lock before it answers busy.
const BUSY_WAIT: Duration = Duration::from_millis(5000);

pub struct Store {
    conn: Connection,
}

impl Store {
    /// Opens (or creates) the database file and brings its schema up to date.
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    /// Opens the database only to read, its schema untouched: for a command
    /// that runs beside the daemon, such as sshd asking for the devices' keys
    /// (spec 42.6). A schema newer than this build is refused.
    pub fn open_read_only(path: &Path) -> Result<Self> {
        let conn = Connection::open_with_flags(
            path,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        conn.busy_timeout(BUSY_WAIT)?;
        let found: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if found > LATEST_VERSION {
            return Err(StoreError::TooNew {
                found,
                supported: LATEST_VERSION,
            });
        }
        Ok(Self { conn })
    }

    /// A private in-memory database, for tests.
    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        Self::init_with(conn, None, migrate::MIGRATIONS)
    }

    /// With `copies`, a database that holds data is copied there before
    /// `migrations` change its schema (`before_update`).
    fn init_with(
        mut conn: Connection,
        copies: Option<&CopiesBefore<'_>>,
        migrations: &[(u32, &str)],
    ) -> Result<Self> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        // In WAL mode NORMAL still never corrupts the database; a power cut
        // can lose the last commits, but no commit waits for the disk.
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "temp_store", "MEMORY")?;
        conn.pragma_update(None, "cache_size", -16_000)?;
        conn.pragma_update(None, "journal_size_limit", 64 << 20)?;
        conn.busy_timeout(BUSY_WAIT)?;
        conn.set_prepared_statement_cache_capacity(128);
        let copy = match copies {
            Some(copies) => before_update::copy_first(&conn, copies, migrations)?,
            None => None,
        };
        migrate::apply(&mut conn, migrations).map_err(|err| err.with_copy(copy))?;
        // Statistics for the planner, bounded so opening stays fast.
        conn.execute_batch("PRAGMA optimize = 0x10002")?;
        Ok(Self { conn })
    }

    /// Schema version recorded in `PRAGMA user_version`.
    pub fn schema_version(&self) -> Result<u32> {
        Ok(self
            .conn
            .pragma_query_value(None, "user_version", |row| row.get(0))?)
    }
}

/// Reads a text column into a parsed type such as an ID.
fn parse_column<T>(row: &Row<'_>, idx: usize) -> rusqlite::Result<T>
where
    T: FromStr,
    T::Err: std::error::Error + Send + Sync + 'static,
{
    let raw: String = row.get(idx)?;
    raw.parse()
        .map_err(|err| rusqlite::Error::FromSqlConversionFailure(idx, Type::Text, Box::new(err)))
}

/// `query_row` through the statement cache, for statements that run on every
/// chat item, delivery or message.
fn cached_row<T, P, F>(conn: &Connection, sql: &str, params: P, f: F) -> rusqlite::Result<T>
where
    P: rusqlite::Params,
    F: FnOnce(&Row<'_>) -> rusqlite::Result<T>,
{
    conn.prepare_cached(sql)?.query_row(params, f)
}

/// `execute` through the statement cache; see [`cached_row`].
fn cached_execute<P: rusqlite::Params>(
    conn: &Connection,
    sql: &str,
    params: P,
) -> rusqlite::Result<usize> {
    conn.prepare_cached(sql)?.execute(params)
}

/// Generations and sizes are `u64` in the protocol; SQLite stores `i64`.
/// Neither comes near `i64::MAX`.
fn to_sql_int(value: u64) -> i64 {
    i64::try_from(value).unwrap_or(i64::MAX)
}

/// Turns a UNIQUE or PRIMARY KEY failure into [`StoreError::Duplicate`];
/// other constraint failures (a missing foreign key, say) stay as they are.
fn unique_as_duplicate(err: rusqlite::Error, what: &'static str) -> StoreError {
    match &err {
        rusqlite::Error::SqliteFailure(e, _)
            if e.extended_code == ffi::SQLITE_CONSTRAINT_UNIQUE
                || e.extended_code == ffi::SQLITE_CONSTRAINT_PRIMARYKEY =>
        {
            StoreError::Duplicate(what)
        }
        _ => StoreError::Sqlite(err),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use botloft_core::ids::{BotId, CrewId, DeliveryId, MessageId};
    use botloft_core::protocol::{Crew, Delivery, DeliveryState, Message, MessageKind, SenderKind};

    use super::*;

    /// A store with one crew and two bots.
    pub(crate) struct Fixture {
        pub store: Store,
        pub crew: Crew,
        pub bots: Vec<BotRecord>,
    }

    impl Fixture {
        pub fn new() -> Self {
            let store = Store::open_in_memory().expect("store");
            let crew = Crew {
                id: CrewId::generate(),
                name: "Ops".to_owned(),
                slug: "ops".to_owned(),
                work_folder: String::new(),
                work_folder_chosen: false,
                lead_bot_id: None,
                paused: false,
                color: None,
                logo: None,
                logo_background: None,
                icon: None,
                wear: botloft_core::protocol::Wear::default(),
                auto_mode: false,
                system: None,
                created_at: 0,
                archived_at: None,
            };
            store.insert_crew(&crew).expect("crew");
            let bots = ["scout", "writer"]
                .iter()
                .map(|handle| {
                    let bot = BotRecord {
                        id: BotId::generate(),
                        crew_id: crew.id.clone(),
                        name: (*handle).to_owned(),
                        handle: (*handle).to_owned(),
                        slug: (*handle).to_owned(),
                        role: String::new(),
                        instructions: String::new(),
                        color: "#FF7A59".to_owned(),
                        shape: None,
                        wear: None,
                        paused: false,
                        permission_mode: botloft_core::protocol::PermissionMode::Default,
                        agent: botloft_core::protocol::AgentKind::Claude,
                        agent_model: None,
                        allowed_commands: Vec::new(),
                        plan_first: false,
                        model: botloft_core::protocol::BotModel::Default,
                        model_version: None,
                        model_declined: None,
                        model_in_use: None,
                        effort: botloft_core::protocol::BotEffort::Default,
                        effort_default: None,
                        created_at: 0,
                        archived_at: None,
                    };
                    store.insert_bot(&bot).expect("bot");
                    bot
                })
                .collect();
            Self { store, crew, bots }
        }
    }

    /// An owner note to `bot` and its pending delivery, not yet saved.
    pub(crate) fn message_to(crew: &CrewId, bot: &BotId, body: &str) -> (Message, Delivery) {
        let message = Message {
            id: MessageId::generate(),
            crew_id: crew.clone(),
            from_kind: SenderKind::Owner,
            from_bot_id: None,
            to_bot_id: bot.clone(),
            kind: MessageKind::Note,
            body: body.to_owned(),
            task_id: None,
            routine_id: None,
            question_id: None,
            reply_to: None,
            attachments: Vec::new(),
            created_at: 0,
        };
        let delivery = Delivery {
            id: DeliveryId::generate(),
            message_id: message.id.clone(),
            bot_id: bot.clone(),
            conversation_id: botloft_core::ids::ConversationId::main_of(bot),
            state: DeliveryState::Pending,
            attempts: 0,
            next_attempt_at: 0,
            last_error: None,
            read_at: None,
            updated_at: 0,
        };
        (message, delivery)
    }

    #[test]
    fn file_database_uses_wal_and_foreign_keys() {
        let dir = tempfile::tempdir().expect("tempdir");
        let store = Store::open(&dir.path().join("botloft.db")).expect("open");
        let mode: String = store
            .conn
            .pragma_query_value(None, "journal_mode", |row| row.get(0))
            .expect("journal_mode");
        let fk: i64 = store
            .conn
            .pragma_query_value(None, "foreign_keys", |row| row.get(0))
            .expect("foreign_keys");
        let synchronous: i64 = store
            .conn
            .pragma_query_value(None, "synchronous", |row| row.get(0))
            .expect("synchronous");
        assert_eq!(mode, "wal");
        assert_eq!(fk, 1);
        assert_eq!(synchronous, 1, "NORMAL");
        assert_eq!(store.schema_version().expect("version"), LATEST_VERSION);
    }

    #[test]
    fn reopening_keeps_data_and_does_not_rerun_migrations() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("botloft.db");
        {
            let store = Store::open(&path).expect("open");
            store
                .conn
                .execute("INSERT INTO settings (key, value) VALUES ('k', 'v')", [])
                .expect("insert");
        }
        let store = Store::open(&path).expect("reopen");
        let value: String = store
            .conn
            .query_row("SELECT value FROM settings WHERE key = 'k'", [], |r| {
                r.get(0)
            })
            .expect("select");
        assert_eq!(value, "v");
    }
}
