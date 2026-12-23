//! Signing in to Claude Code from the app (spec 15.2): `claude auth login`
//! in a window of its own, where the owner sees what happens and can paste
//! a code if the browser asks for one. The app launches it, not the daemon,
//! because a window started by the foreground app comes to the front.
//! Antigravity's own sign-in (`agy login`, spec 30.3) opens the same way.
//! Installing Claude Code runs its official installer the same way.

use std::path::Path;
#[cfg(windows)]
use std::process::Command;

/// Whether `path` is the executable `program`, which the app may run: the
/// daemon found it, and the app still checks it is `claude.exe` (or
/// `agy.exe`) and nothing else.
fn is_program(path: &Path, program: &str) -> bool {
    let expected = format!("{program}{}", std::env::consts::EXE_SUFFIX);
    path.is_absolute()
        && path
            .file_name()
            .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case(&expected))
        && path.is_file()
}

/// Runs `claude auth login` in a new console window (a terminal window off
/// Windows) and waits for it. Returns whether it signed in (exit code 0).
pub fn sign_in(path: &Path) -> Result<bool, String> {
    if !is_program(path, "claude") {
        return Err(format!("{} is not Claude Code", path.display()));
    }
    in_window(path, &["auth", "login"])
}

/// Runs `agy login` the same way. It signs the owner in to Antigravity, for
/// their own use of it too.
pub fn sign_in_to_agy(path: &Path) -> Result<bool, String> {
    if !is_program(path, "agy") {
        return Err(format!("{} is not Antigravity", path.display()));
    }
    in_window(path, &["login"])
}

fn in_window(path: &Path, args: &[&str]) -> Result<bool, String> {
    // An app started from inside a Claude Code session would pass its
    // session variables on, and the login would think it runs inside it.
    let session: Vec<String> = std::env::vars_os()
        .map(|(name, _)| name.to_string_lossy().into_owned())
        .filter(|name| name == "CLAUDECODE" || name.starts_with("CLAUDE_CODE_"))
        .collect();
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        let mut command = Command::new(path);
        command.args(args).creation_flags(CREATE_NEW_CONSOLE);
        for name in &session {
            command.env_remove(name);
        }
        let status = command
            .status()
            .map_err(|err| format!("cannot run {}: {err}", path.display()))?;
        Ok(status.success())
    }
    #[cfg(unix)]
    {
        crate::terminal::run(path, args, &session)
    }
}

/// Claude Code's own installers, from its setup page (code.claude.com/docs/en/setup).
#[cfg(windows)]
const INSTALL_WINDOWS: &str = "irm https://claude.ai/install.ps1 | iex";
#[cfg(unix)]
const INSTALL_UNIX: &str = "curl -fsSL https://claude.ai/install.sh | bash";

/// Installs Claude Code with its official installer, in a window of its
/// own (a console on Windows, a terminal elsewhere) so the owner sees what
/// happens, and waits for it. Returns whether it finished (exit code 0).
/// It puts `claude` in `~/.local/bin`, where the daemon looks for it.
pub fn install() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        let status = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                INSTALL_WINDOWS,
            ])
            .creation_flags(CREATE_NEW_CONSOLE)
            .status()
            .map_err(|err| format!("cannot run PowerShell: {err}"))?;
        Ok(status.success())
    }
    #[cfg(unix)]
    {
        crate::terminal::run(Path::new("/bin/sh"), &["-c", INSTALL_UNIX], &[])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_program_itself_runs() {
        let dir = std::env::temp_dir().join(format!("botloft-claude-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("dir");
        let name = if cfg!(windows) {
            "claude.exe"
        } else {
            "claude"
        };
        let claude = dir.join(name);
        std::fs::write(&claude, b"").expect("write");
        let other = dir.join("calc.exe");
        std::fs::write(&other, b"").expect("write");
        let is_claude = |path: &Path| is_program(path, "claude");
        assert!(is_claude(&claude));
        assert!(!is_program(&claude, "agy"));
        assert!(!is_claude(&other));
        assert!(!is_claude(Path::new(name)), "relative paths are refused");
        assert!(!is_claude(&dir.join("missing").join(name)));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
