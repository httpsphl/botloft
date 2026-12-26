//! Installing an engine, signing in to it and updating it from the app
//! (spec 15.2, 30.6): its own command in a window of its own, where the owner
//! sees what happens and can paste a code if the browser asks for one. The
//! app launches it, not the daemon, because a window started by the
//! foreground app comes to the front.

use std::path::Path;
#[cfg(windows)]
use std::process::Command;

use serde::Deserialize;

/// The engines, by the names the daemon gives them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Engine {
    Claude,
    Agy,
    Codex,
}

impl Engine {
    const fn program(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Agy => "agy",
            Self::Codex => "codex",
        }
    }

    const fn sign_in(self) -> &'static [&'static str] {
        match self {
            Self::Claude => &["auth", "login"],
            Self::Agy | Self::Codex => &["login"],
        }
    }

    /// Each one's official installer, as its own page gives it:
    /// code.claude.com/docs/en/setup, antigravity.google/docs/getting-started
    /// and github.com/openai/codex. Botloft looks where each puts its program.
    #[cfg(windows)]
    const fn installer(self) -> &'static str {
        match self {
            Self::Claude => "irm https://claude.ai/install.ps1 | iex",
            Self::Agy => "irm https://antigravity.google/cli/install.ps1 | iex",
            Self::Codex => "irm https://chatgpt.com/codex/install.ps1 | iex",
        }
    }

    #[cfg(unix)]
    const fn installer(self) -> &'static str {
        match self {
            Self::Claude => "curl -fsSL https://claude.ai/install.sh | bash",
            Self::Agy => "curl -fsSL https://antigravity.google/cli/install.sh | bash",
            Self::Codex => "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
        }
    }
}

/// Whether `path` is the executable `program`, which the app may run: the
/// daemon found it, and the app still checks it is `claude.exe`, `agy.exe`
/// or `codex.exe` and nothing else.
fn is_program(path: &Path, program: &str) -> bool {
    let expected = format!("{program}{}", std::env::consts::EXE_SUFFIX);
    path.is_absolute()
        && path
            .file_name()
            .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case(&expected))
        && path.is_file()
}

/// Runs the engine's own sign-in in a new console window (a terminal window
/// off Windows) and waits for it. Returns whether it signed in (exit code 0).
/// It signs the owner in for their own use of the engine too.
pub fn sign_in(engine: Engine, path: &Path) -> Result<bool, String> {
    run(engine, path, engine.sign_in())
}

/// Runs the engine's own `update` the same way.
pub fn update(engine: Engine, path: &Path) -> Result<bool, String> {
    run(engine, path, &["update"])
}

fn run(engine: Engine, path: &Path, args: &[&str]) -> Result<bool, String> {
    if !is_program(path, engine.program()) {
        return Err(format!("{} is not `{}`", path.display(), engine.program()));
    }
    in_window(path, args)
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

/// Installs the engine with its official installer, in a window of its own
/// (a console on Windows, a terminal elsewhere) so the owner sees what
/// happens, and waits for it. Returns whether it finished (exit code 0).
pub fn install(engine: Engine) -> Result<bool, String> {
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
                engine.installer(),
            ])
            .creation_flags(CREATE_NEW_CONSOLE)
            .status()
            .map_err(|err| format!("cannot run PowerShell: {err}"))?;
        Ok(status.success())
    }
    #[cfg(unix)]
    {
        crate::terminal::run(Path::new("/bin/sh"), &["-c", engine.installer()], &[])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_program_itself_runs() {
        let dir = std::env::temp_dir().join(format!("botloft-engines-{}", std::process::id()));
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
        assert!(
            sign_in(Engine::Codex, &claude).is_err(),
            "another's program"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_engines_have_the_daemons_names() {
        for (name, engine) in [
            ("\"claude\"", Engine::Claude),
            ("\"agy\"", Engine::Agy),
            ("\"codex\"", Engine::Codex),
        ] {
            assert_eq!(serde_json::from_str::<Engine>(name).ok(), Some(engine));
        }
    }
}
