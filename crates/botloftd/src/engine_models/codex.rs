//! Bringing Codex up to date once a day with its own `codex update` (spec
//! 53.8), as the owner decided: only the one OpenAI's own installer put
//! there. A Codex that came with OpenAI's desktop app, npm, Homebrew or
//! winget is updated by whoever installed it.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use botloft_core::protocol::AgentKind;
use tracing::{info, warn};

use super::{change, kept, locate};
use crate::claude_models::environment;
use crate::kept::stamp;
use crate::self_update::{self, Wait};
use crate::state::Daemon;

/// Whether Botloft can keep `program` up to date: the owner did not choose
/// it by its path nor turned off its updates, and it is where OpenAI's
/// installer puts it. Only seen to work on Windows (spec 19).
pub(crate) fn is_updatable(daemon: &Daemon, program: &Path) -> bool {
    if !cfg!(windows)
        || !daemon
            .supervisor
            .program_setting(AgentKind::Codex)
            .trim()
            .is_empty()
    {
        return false;
    }
    let Some(home) = environment().ok().and_then(|env| home(&env)) else {
        return false;
    };
    is_standalone(program, &home) && !is_off(&home)
}

fn home(env: &[(OsString, OsString)]) -> Option<PathBuf> {
    let set = env
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case("CODEX_HOME"))
        .map(|(_, value)| value.clone());
    crate::agent::codex_home(set, crate::platform::agents_home())
}

/// The installer keeps one folder per version in `CODEX_HOME`, and what is
/// on the `PATH` is a link to the one in use.
fn is_standalone(program: &Path, home: &Path) -> bool {
    let releases = home.join("packages").join("standalone").join("releases");
    match (program.canonicalize(), releases.canonicalize()) {
        (Ok(program), Ok(releases)) => program.starts_with(releases),
        _ => false,
    }
}

/// `check_for_update_on_startup = false` in the owner's `config.toml` is for
/// a Codex whose updates are managed by someone else.
fn is_off(home: &Path) -> bool {
    std::fs::read_to_string(home.join("config.toml"))
        .ok()
        .and_then(|text| text.parse::<toml_edit::DocumentMut>().ok())
        .and_then(|config| config.get("check_for_update_on_startup")?.as_bool())
        == Some(false)
}

/// Updates Codex when it is time and nobody is working. The list of models
/// is read again after it, because the program is another.
pub(super) fn update_when_due(daemon: &Daemon, wait: &mut Wait) {
    let mut program = None;
    let due = || {
        let last = kept(daemon, AgentKind::Codex);
        if !daemon.settings.get().update_codex
            || !self_update::is_due(
                last.updated_at,
                last.update_error.is_some(),
                daemon.clock.now_ms(),
            )
        {
            return false;
        }
        program = locate(daemon, AgentKind::Codex)
            .ok()
            .filter(|program| is_updatable(daemon, program));
        program.is_some()
    };
    if !wait.over(daemon, due) {
        return;
    }
    if let Some(program) = program {
        update(daemon, &program);
    }
}

fn update(daemon: &Daemon, program: &Path) {
    let before = stamp(program);
    let log = daemon.paths.home.join("models").join("codex-update.log");
    let updated = environment().and_then(|env| self_update::run(program, &env, &log));
    let error = match updated {
        Ok(()) => {
            if stamp(program) != before {
                info!("Codex was updated");
                crate::service::agents::forget_checks();
            }
            None
        }
        Err(err) => {
            warn!("Codex could not be updated: {err}");
            Some(err.to_string())
        }
    };
    let at = daemon.clock.now_ms();
    let told = kept(daemon, AgentKind::Codex).update_error != error;
    change(daemon, AgentKind::Codex, |kept| {
        kept.updated_at = Some(at);
        kept.update_error = error;
    });
    if told {
        crate::claude_models::tell(daemon);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_one_openais_installer_put_there_is_updated() {
        let dir = tempfile::tempdir().expect("dir");
        let home = dir.path().join(".codex");
        let ours = home.join("packages/standalone/releases/0.179.0/bin");
        let app = dir.path().join("OpenAI/Codex/bin/08d1");
        for folder in [&ours, &app] {
            std::fs::create_dir_all(folder).expect("folder");
            std::fs::write(folder.join("codex.exe"), "x").expect("program");
        }
        assert!(is_standalone(&ours.join("codex.exe"), &home));
        assert!(!is_standalone(&app.join("codex.exe"), &home));
        assert!(!is_standalone(&ours.join("gone.exe"), &home));
        assert!(!is_standalone(&ours.join("codex.exe"), &app), "no releases");
    }

    #[test]
    fn the_owners_codex_settings_turn_it_off() {
        let home = tempfile::tempdir().expect("home");
        let config = home.path().join("config.toml");
        assert!(!is_off(home.path()), "no file");
        for (text, off) in [
            ("model = \"gpt-6-sol\"\n", false),
            ("check_for_update_on_startup = true\n", false),
            ("check_for_update_on_startup = false\n", true),
            ("not toml = = \n", false),
        ] {
            std::fs::write(&config, text).expect("config");
            assert_eq!(is_off(home.path()), off, "{text}");
        }
    }

    #[test]
    fn the_folder_is_the_agents_own() {
        let env = [(OsString::from("Codex_Home"), OsString::from("X:/codex"))];
        assert_eq!(home(&env), Some(PathBuf::from("X:/codex")));
    }
}
