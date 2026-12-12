//! What the store's calls fail with.

use std::path::PathBuf;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("database error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("a row with the same {0} already exists")]
    Duplicate(&'static str),
    #[error("database schema version {found} is newer than this build supports ({supported})")]
    TooNew { found: u32, supported: u32 },
    /// A migration failed. Every migration of a run shares one transaction,
    /// so the database is as it was; `copy` is the copy made before, if one
    /// was asked for.
    #[error("migration {version} failed: {source}")]
    Migration {
        version: u32,
        copy: Option<PathBuf>,
        source: rusqlite::Error,
    },
    /// No copy could be kept of a database about to change, so it did not.
    #[error("could not copy the database before updating it: {0}")]
    CopyBefore(#[source] Box<dyn std::error::Error + Send + Sync>),
}

pub type Result<T, E = StoreError> = std::result::Result<T, E>;
