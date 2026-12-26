//! What the RPC methods do, independent of JSON-RPC. Each operation runs
//! under the store lock, so checks and writes cannot interleave.

pub mod agents;
pub mod archive;
pub(crate) mod assistants;
pub mod attachments;
pub mod autobackup;
pub mod backup;
pub mod bots;
pub mod builds;
pub mod cards;
pub mod catalog;
pub mod chat;
pub(crate) mod chief_summary;
pub mod cloud;
pub mod cloud_key;
pub mod cloud_profile;
pub mod cloud_support;
pub mod conversations;
pub mod costs;
pub mod crew_access;
pub mod crew_logo;
pub mod crew_order;
pub mod crews;
pub mod delete;
pub mod deliveries;
pub mod desktop;
pub mod devices;
pub mod documents;
pub mod drive;
pub mod engines;
pub mod files;
pub mod first_assistant;
pub mod home;
pub(crate) mod import_sources;
pub mod imports;
pub mod instructions;
pub mod interrupt;
pub mod key_requests;
pub mod key_scan;
pub mod keys;
pub mod lead;
mod lessons;
pub mod limits;
pub mod links;
pub mod main_assistant;
pub mod main_rules;
pub mod maker;
pub mod mascot;
pub mod mcp;
pub mod mcp_claude;
pub mod mcp_state;
pub mod messages;
pub mod mobile;
pub mod models;
pub mod modes;
pub mod moved;
pub mod moves;
pub mod permissions;
pub(crate) mod post_items;
pub mod posts;
pub mod questions;
pub mod reactions;
pub(crate) mod replies;
pub mod resume;
pub mod routine_runs;
pub mod routines;
pub mod rules;
pub mod screens;
pub mod settings;
pub mod storage;
pub mod tasks;
mod tracker_state;
pub(crate) mod tracker_view;
pub mod trackers;
pub mod uploads;
pub mod usage;
pub mod versions;
pub mod welcome;

use botloft_core::protocol::{AgentKind, OwnerAccount, PROTOCOL_VERSION, SystemStatus, error_code};
use botloft_core::slug;
use botloft_core::validate::ValidationError;
use botloft_store::StoreError;

use crate::state::Daemon;
use crate::{engine_checks, engines_on};

/// A failed operation, mapped to the error codes of spec 11.4.
#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    Conflict(String),
    #[error(transparent)]
    Validation(#[from] ValidationError),
    /// A validation the app words itself, by `reason` (spec 20.8).
    #[error("{message}")]
    Rule {
        reason: &'static str,
        message: String,
    },
    #[error("could not update the workspace: {0}")]
    Workspace(#[source] std::io::Error),
    #[error("could not save the settings: {0}")]
    Settings(String),
    #[error("internal error")]
    Internal(#[source] StoreError),
    /// A delete the database refused, with nothing changed (spec 7.6). It
    /// says why, unlike [`ApiError::Internal`]: the app shows it to the
    /// owner, and the database's reason names no message nor token.
    #[error("could not delete the {what}: {source}")]
    Delete {
        what: &'static str,
        source: StoreError,
    },
    /// Needs someone at the screen, and the daemon runs on a server (spec
    /// 42.2).
    #[error("{0} needs someone at this computer's screen, and Botloft runs on a server here")]
    OnAServer(&'static str),
    #[error("could not make a token: {0}")]
    Token(#[source] std::io::Error),
}

impl ApiError {
    pub fn code(&self) -> i32 {
        match self {
            Self::NotFound(_) => error_code::NOT_FOUND,
            Self::Conflict(_) => error_code::CONFLICT,
            Self::OnAServer(_) => error_code::ON_A_SERVER,
            Self::Validation(_) | Self::Rule { .. } => error_code::VALIDATION,
            Self::Workspace(_)
            | Self::Settings(_)
            | Self::Internal(_)
            | Self::Delete { .. }
            | Self::Token(_) => error_code::INTERNAL_ERROR,
        }
    }

    pub(crate) fn validation(message: impl Into<String>) -> Self {
        Self::Validation(ValidationError(message.into()))
    }
}

impl From<StoreError> for ApiError {
    fn from(err: StoreError) -> Self {
        match err {
            // Checks run before every insert, so this only happens on a race.
            StoreError::Duplicate(what) => Self::Conflict(format!("{what} is already in use")),
            other => Self::Internal(other),
        }
    }
}

pub type ApiResult<T> = Result<T, ApiError>;

/// The owner's name, asked of Windows once: it does not change while the
/// daemon runs.
fn owner_name() -> String {
    static NAME: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    NAME.get_or_init(crate::platform::owner_name).clone()
}

pub fn status(daemon: &Daemon) -> ApiResult<SystemStatus> {
    let deliveries = daemon.store().delivery_backlog()?;
    Ok(SystemStatus {
        daemon_version: env!("CARGO_PKG_VERSION").to_owned(),
        protocol: PROTOCOL_VERSION,
        uptime_ms: daemon.uptime_ms(),
        claude_version: daemon.supervisor.claude_version(),
        runtime_error: daemon.supervisor.runtime_error(),
        claude_path: daemon
            .supervisor
            .claude_path()
            .map(|path| path.display().to_string()),
        claude_signed_in: daemon.supervisor.claude_signed_in(),
        claude_sign_in_ends: daemon.supervisor.claude_sign_in_ends(),
        api_key_in_env: crate::platform::api_key_in_env(),
        account: OwnerAccount {
            name: cloud_profile::owner_name(daemon).unwrap_or_else(owner_name),
            claude: daemon.supervisor.claude_account(),
        },
        deliveries,
        usage: if engines_on::wanted(daemon, AgentKind::Claude) {
            // Someone looks: the plan is read again when it is time (spec 8.13).
            daemon.plan_reader.wanted();
            daemon.usage()
        } else {
            None
        },
        enabled_agents: daemon.supervisor.engines().kinds().collect(),
        agent_checks: engine_checks::all(daemon),
        agent_usage: daemon.agent_usage(),
        server: daemon.server,
    })
}

/// [`slug::unique`] for checks that can fail.
fn pick_slug(base: &str, mut taken: impl FnMut(&str) -> ApiResult<bool>) -> ApiResult<String> {
    let mut failure = None;
    let slug = slug::unique(base, |candidate| match taken(candidate) {
        Ok(taken) => taken,
        Err(err) => {
            failure.get_or_insert(err);
            false
        }
    });
    match failure {
        Some(err) => Err(err),
        None => Ok(slug),
    }
}
