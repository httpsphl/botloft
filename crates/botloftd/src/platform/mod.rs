//! Everything that talks to the operating system directly. The rest of the
//! daemon calls these functions and never Win32.

pub mod desktop;
mod helper;
#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

use std::fs::{File, OpenOptions, TryLockError};
use std::io;
use std::path::{Path, PathBuf};

pub use helper::run_helper;

/// `(free, total)` bytes of the disk that holds `path`, or the nearest
/// folder above it that exists; `None` when the system cannot say.
pub fn disk_space(path: &Path) -> Option<(u64, u64)> {
    let existing = path.ancestors().find(|dir| dir.exists())?;
    #[cfg(unix)]
    {
        unix::disk::disk_space(existing)
    }
    #[cfg(windows)]
    {
        windows::disk::disk_space(existing)
    }
}

#[cfg(unix)]
pub use unix::make_own_home;
#[cfg(unix)]
pub use unix::{BoxSetup, agent_command, boxed, check_box, own_addresses, use_box};
#[cfg(unix)]
pub use unix::{
    KeepAwake, ProcessJob, TASK_KIND, agents_apart, agents_home, as_agent, as_browser,
    browser_profiles, computer_name, delete_task, find_task, leave_own_console, memory, owner_name,
    recycle, register_task, remove_profile, restrict_to_current_user, run_task, running_as_root,
    running_programs, secret_available, secret_delete, secret_load, secret_save, sign_in_id,
    stop_task, track_groups, use_agent_user, use_browser_user, user_environment,
};
#[cfg(unix)]
pub use unix::{hang_up, only_root_writes, owner_of};
#[cfg(windows)]
pub use windows::{
    KeepAwake, ProcessJob, TASK_KIND, agents_apart, agents_home, as_agent, as_browser,
    browser_profiles, computer_name, delete_task, find_task, leave_own_console, memory, owner_name,
    recycle, register_task, remove_profile, restrict_to_current_user, run_task, running_as_root,
    running_programs, secret_available, secret_delete, secret_load, secret_save, sign_in_id,
    stop_task, track_groups, use_agent_user, use_browser_user, user_environment,
};
#[cfg(windows)]
pub use windows::{agent_command, boxed, own_addresses};

/// Where an agent's box lets it be (spec 42.5). Without a box, only the
/// working folder counts: the agent sees what its user sees.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Place {
    /// The folders it writes in.
    pub writable: Vec<PathBuf>,
    /// Its own home, shown where the agents' home is; none for a box that
    /// needs no home.
    pub home: Option<PathBuf>,
    /// The engine's login in the agents' home, relative to it: the one part
    /// of that home every agent shares.
    pub logins: Vec<PathBuf>,
}

/// What the system lets Botloft and its agents take together (spec 42.4).
/// What it does not say is left out.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct GroupLimits {
    /// The machine's memory, in bytes.
    pub memory_total: Option<u64>,
    /// A cap below the machine's memory, in bytes.
    pub memory_limit: Option<u64>,
    /// What Botloft and its agents use now, in bytes.
    pub memory_used: Option<u64>,
    /// The machine's processors.
    pub cpus: u32,
    /// A cap on the processors, in hundredths.
    pub cpu_limit_percent: Option<u32>,
    /// Botloft runs as `botloft.service`, whose limits `botloftd limits`
    /// changes (Linux).
    pub service: bool,
}

/// Reads [`GroupLimits`] now.
pub fn group_limits() -> GroupLimits {
    #[cfg(unix)]
    {
        unix::group_limits()
    }
    #[cfg(windows)]
    {
        GroupLimits {
            memory_total: memory().map(|info| info.total),
            cpus: std::thread::available_parallelism()
                .map_or(1, |cpus| u32::try_from(cpus.get()).unwrap_or(u32::MAX)),
            ..GroupLimits::default()
        }
    }
}

/// What the owner should know so the service keeps running after they log
/// out, if anything (spec 42.3). Only a Linux user service stops then.
pub fn keep_after_logout() -> Option<String> {
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        unix::keep_after_logout()
    }
    #[cfg(any(windows, target_os = "macos"))]
    {
        None
    }
}

/// Whether the bots' environment has a non-empty `ANTHROPIC_API_KEY`, which
/// Claude Code uses instead of the owner's Claude account (spec 7.4). Only
/// whether it is there: the value is never read out.
pub fn api_key_in_env() -> bool {
    user_environment().is_ok_and(|vars| has_api_key(&vars))
}

fn has_api_key(vars: &[(std::ffi::OsString, std::ffi::OsString)]) -> bool {
    vars.iter().any(|(name, value)| {
        name.to_str()
            .is_some_and(|name| name.eq_ignore_ascii_case("ANTHROPIC_API_KEY"))
            && !value.is_empty()
    })
}

/// A program the system starts for the owner (spec 14).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskDefinition {
    pub description: String,
    pub program: PathBuf,
    pub arguments: Vec<String>,
    pub working_dir: PathBuf,
    /// On macOS, launchd keeps the program running while this file exists
    /// (spec 14.1). The program deletes it when it stops cleanly.
    pub keep_alive: PathBuf,
    pub triggers: Triggers,
}

/// When the system starts the task (spec 14).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Triggers {
    /// When the owner signs in.
    pub logon: bool,
    /// Brings the program back soon after it stops: a trigger every minute
    /// on Windows. On Linux and macOS the service manager restarts it while
    /// it runs, so this is always on there (14.1).
    pub watchdog: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskState {
    Running,
    /// Installed and waiting for its trigger.
    Ready,
    Disabled,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskInfo {
    pub state: TaskState,
    pub command: Option<String>,
    pub triggers: Triggers,
}

/// Exclusive lock on `<home>\botloftd.lock`, held for the daemon's lifetime.
/// The OS releases it when the process exits, even after a crash.
#[derive(Debug)]
pub struct InstanceLock {
    _file: File,
}

#[derive(Debug, thiserror::Error)]
pub enum LockError {
    #[error("another botloftd is already running with this data folder")]
    AlreadyRunning,
    #[error("cannot open the lock file: {0}")]
    Io(#[from] io::Error),
}

impl InstanceLock {
    pub fn acquire(path: &Path) -> Result<Self, LockError> {
        let file = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(path)?;
        match file.try_lock() {
            Ok(()) => Ok(Self { _file: file }),
            Err(TryLockError::WouldBlock) => Err(LockError::AlreadyRunning),
            Err(TryLockError::Error(err)) => Err(LockError::Io(err)),
        }
    }
}

/// Resolves when the daemon should stop: Ctrl+C, and on Windows also the
/// console closing, logoff and shutdown (spec 14).
pub async fn shutdown_signal() {
    #[cfg(windows)]
    windows::shutdown_signal().await;
    #[cfg(unix)]
    unix::shutdown_signal().await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_api_key_counts_only_when_set() {
        let var = |name: &str, value: &str| (name.into(), value.into());
        assert!(has_api_key(&[
            var("PATH", "x"),
            var("ANTHROPIC_API_KEY", "sk-test")
        ]));
        // Windows names ignore case.
        assert!(has_api_key(&[var("anthropic_api_key", "sk-test")]));
        assert!(!has_api_key(&[var("ANTHROPIC_API_KEY", "")]));
        assert!(!has_api_key(&[var("ANTHROPIC_BASE_URL", "https://x")]));
    }

    #[test]
    fn user_environment_has_the_basics_and_no_claude_session() {
        let vars = user_environment().expect("environment");
        let has = |name: &str| vars.iter().any(|(k, _)| k.eq_ignore_ascii_case(name));
        assert!(has("PATH"));
        assert!(!has("CLAUDECODE"));
        assert!(!has("CLAUDE_CODE_MESSAGING_SOCKET"));
    }

    #[test]
    fn the_owner_has_a_name() {
        assert!(!owner_name().trim().is_empty());
    }

    #[test]
    fn a_job_can_be_created_and_terminated_empty() {
        let job = ProcessJob::new().expect("job");
        job.terminate().expect("terminate");
    }

    #[test]
    fn a_second_lock_on_the_same_file_is_refused_until_released() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("botloftd.lock");
        let first = InstanceLock::acquire(&path).expect("first lock");
        assert!(matches!(
            InstanceLock::acquire(&path),
            Err(LockError::AlreadyRunning)
        ));
        drop(first);
        InstanceLock::acquire(&path).expect("lock after release");
    }
}
