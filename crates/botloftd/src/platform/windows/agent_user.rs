//! The agents run as another user only on a Linux server (spec 42.5): on
//! Windows they always run as the owner.

use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

pub fn use_agent_user(_name: &str) -> Result<(), String> {
    Err("the agents run as another user only on Linux".to_owned())
}

/// Never another user here.
pub fn agents_apart() -> bool {
    false
}

/// The owner's home, where their Claude Code keeps its login.
pub fn agents_home() -> Option<PathBuf> {
    dirs::home_dir()
}

pub fn as_agent(_command: &mut Command) {}

pub fn use_browser_user(_name: &str) -> Result<(), String> {
    Err("the browsers run as another user only on Linux".to_owned())
}

/// Never apart here: the profiles stay in Botloft's folder.
pub fn browser_profiles() -> Option<PathBuf> {
    None
}

pub fn as_browser(_command: &mut Command) {}

pub fn remove_profile(profile: &Path) -> io::Result<()> {
    std::fs::remove_dir_all(profile)
}

/// The agents' box is Linux's (spec 42.5): here a command is the program
/// itself.
pub fn agent_command(
    program: &Path,
    args: &[std::ffi::OsString],
    cwd: &Path,
    _place: &crate::platform::Place,
) -> Command {
    let mut command = Command::new(program);
    command.args(args).current_dir(cwd);
    command
}

pub fn boxed() -> bool {
    false
}

/// The gate runs only beside the box.
pub fn own_addresses() -> Vec<std::net::IpAddr> {
    Vec::new()
}
