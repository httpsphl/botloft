//! Linux and macOS (spec 14.1): what bots get on Windows, and the daemon
//! started for the owner by systemd or launchd.

mod account;
mod agent_box;
mod agent_user;
mod browser_user;
mod credentials;
pub(super) mod disk;
mod env;
mod job;
// Both build everywhere, so each one's tests run on either system.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
mod launchd;
mod limits;
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod memory;
mod net;
mod orphans;
mod power;
mod programs;
#[cfg_attr(target_os = "macos", allow(dead_code))]
mod systemd;

use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

pub use self::account::{computer_name, owner_name};
pub use self::agent_box::{BoxSetup, agent_command, boxed, check_box, make_own_home, use_box};
pub use self::agent_user::{agents_apart, agents_home, as_agent, use_agent_user};
pub use self::browser_user::{as_browser, browser_profiles, remove_profile, use_browser_user};
pub use self::credentials::{secret_available, secret_delete, secret_load, secret_save};
pub use self::env::user_environment;
pub use self::job::ProcessJob;
#[cfg(target_os = "macos")]
pub use self::launchd::{TASK_KIND, delete_task, find_task, register_task, run_task, stop_task};
pub use self::limits::group_limits;
pub use self::memory::memory;
pub use self::net::own_addresses;
pub use self::orphans::track_groups;
pub use self::power::KeepAwake;
pub use self::programs::running_programs;
#[cfg(not(target_os = "macos"))]
pub use self::systemd::{
    TASK_KIND, delete_task, find_task, keep_after_logout, register_task, run_task, stop_task,
};

/// Longest a `systemctl` or `launchctl` call may take.
const MANAGER_TIMEOUT: Duration = Duration::from_secs(30);

/// Runs a service manager command and collects what it said, giving up
/// after `MANAGER_TIMEOUT`: a stuck `launchctl` must not hang the app.
fn manager(program: &str, args: &[&str]) -> io::Result<Output> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let deadline = Instant::now() + MANAGER_TIMEOUT;
    while child.try_wait()?.is_none() {
        if Instant::now() > deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                format!(
                    "`{program} {}` did not finish in {} s",
                    args.join(" "),
                    MANAGER_TIMEOUT.as_secs()
                ),
            ));
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    child.wait_with_output()
}

/// Writes `path` whole or not at all, creating its folder.
fn write_atomically(path: &Path, contents: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut staged = path.as_os_str().to_owned();
    staged.push(".new");
    std::fs::write(&staged, contents)?;
    std::fs::rename(&staged, path)
}

/// `0700` for folders, `0600` for files.
pub fn restrict_to_current_user(path: &Path) -> io::Result<()> {
    let mode = if path.is_dir() { 0o700 } else { 0o600 };
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode))
}

pub async fn shutdown_signal() {
    use tokio::signal::unix::{SignalKind, signal};

    let terminate = async {
        match signal(SignalKind::terminate()) {
            Ok(mut sig) => {
                sig.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        () = terminate => {}
    }
}

/// Nothing to leave: Unix never opens a console for the daemon.
pub fn leave_own_console() {}

/// There is no Recycle Bin off Windows: the folder stays.
pub fn recycle(_path: &Path) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "the Recycle Bin is only supported on Windows",
    ))
}

/// Whether this process runs as root, as `botloftd update` must to replace
/// the daemon and restart its service (spec 42.11).
pub fn running_as_root() -> bool {
    // SAFETY: no arguments, never fails.
    unsafe { libc::geteuid() == 0 }
}

/// Asks process `pid` to read its settings again (`SIGHUP`), as sshd does
/// (spec 42.6).
pub fn hang_up(pid: i32) -> io::Result<()> {
    // SAFETY: plain integers; a wrong pid only makes the call fail.
    if unsafe { libc::kill(pid, libc::SIGHUP) } == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

/// Whether only root can change `path` and every folder above it, as sshd
/// wants of a program it runs to ask for keys (spec 42.6).
pub fn only_root_writes(path: &Path) -> io::Result<bool> {
    use std::os::unix::fs::MetadataExt;

    for part in path.ancestors().filter(|part| !part.as_os_str().is_empty()) {
        let meta = std::fs::metadata(part)?;
        if meta.uid() != 0 || meta.mode() & 0o022 != 0 {
            return Ok(false);
        }
    }
    Ok(true)
}

/// The user who owns `path`.
pub fn owner_of(path: &Path) -> io::Result<Option<String>> {
    use std::os::unix::fs::MetadataExt;

    Ok(account::user_name(std::fs::metadata(path)?.uid()))
}

/// No sign-in to tell apart: systemd and launchd start the daemon at
/// sign-in only when the owner wants it, so a new sign-in needs no check.
pub fn sign_in_id() -> Option<String> {
    None
}
