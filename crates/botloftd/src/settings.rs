//! The settings the owner changes in the app (spec 6, 11.2). They live in
//! `config.toml` and are written back in place, so the owner's own lines
//! and comments stay, and they take effect at once.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use botloft_core::protocol::{AgentKind, Settings, SettingsUpdateParams};
use tokio::sync::watch;

use crate::config::Config;

pub struct LiveSettings {
    /// Where they are saved; `None` keeps them in memory (tests).
    file: Option<PathBuf>,
    current: Mutex<Current>,
    keep_awake: watch::Sender<bool>,
}

struct Current {
    settings: Settings,
    /// `settings.approval_wait_minutes`, or shorter in tests.
    approval_wait: Duration,
    /// `settings.sleep_after_minutes`, or shorter in tests; `None` never.
    sleep_after: Option<Duration>,
    /// `[bots] max_running`; 0 no limit (spec 7.8).
    max_running: usize,
}

impl LiveSettings {
    pub fn new(file: Option<PathBuf>, config: &Config) -> Self {
        let minutes = u32::try_from(config.bots.approval_timeout_minutes).unwrap_or(u32::MAX);
        let sleep = u32::try_from(config.bots.sleep_after_minutes).unwrap_or(u32::MAX);
        let history = u32::try_from(config.bots.history_days).unwrap_or(u32::MAX);
        let max_running = u32::try_from(config.bots.max_running).unwrap_or(u32::MAX);
        let settings = Settings {
            start_with_windows: config.start_with_windows,
            keep_awake: config.keep_awake,
            approval_wait_minutes: minutes,
            sleep_after_minutes: sleep,
            // A name this build does not know is Claude Code.
            default_agent: config.default_agent.parse().unwrap_or(AgentKind::Claude),
            engines: crate::engines_on::from_config(config),
            maker_builds_without_asking: config.maker_builds_without_asking,
            update_claude: config.update_claude,
            update_codex: config.update_codex,
            history_days: history,
            max_running,
        };
        Self {
            file,
            current: Mutex::new(Current {
                settings,
                approval_wait: minutes_to_wait(minutes),
                sleep_after: minutes_to_sleep(sleep),
                max_running: config.bots.max_running,
            }),
            keep_awake: watch::Sender::new(settings.keep_awake),
        }
    }

    /// Requests wait `wait` for the owner, even under a minute (tests).
    #[must_use]
    pub fn with_approval_wait(self, wait: Duration) -> Self {
        {
            let mut current = self.lock();
            current.approval_wait = wait;
            current.settings.approval_wait_minutes =
                u32::try_from(wait.as_secs() / 60).unwrap_or(u32::MAX);
        }
        self
    }

    /// Bots sleep after `after` idle, even under a minute, or never
    /// (tests).
    #[must_use]
    pub fn with_sleep_after(self, after: Option<Duration>) -> Self {
        {
            let mut current = self.lock();
            current.sleep_after = after;
            current.settings.sleep_after_minutes = after.map_or(0, |after| {
                u32::try_from(after.as_secs() / 60).unwrap_or(u32::MAX)
            });
        }
        self
    }

    /// Changes the sleep time at once, even under a minute (tests).
    pub fn set_sleep_after(&self, after: Option<Duration>) {
        let mut current = self.lock();
        current.sleep_after = after;
        current.settings.sleep_after_minutes = after.map_or(0, |after| {
            u32::try_from(after.as_secs() / 60).unwrap_or(u32::MAX)
        });
    }

    pub fn get(&self) -> Settings {
        self.lock().settings
    }

    /// How long a permission request waits for the owner (spec 10.1).
    pub fn approval_wait(&self) -> Duration {
        self.lock().approval_wait
    }

    /// Most agents whose process runs at once; `None` no limit (spec 7.8).
    pub fn max_running(&self) -> Option<usize> {
        Some(self.lock().max_running).filter(|max| *max > 0)
    }

    /// Changes the limit while running (tests); 0 no limit.
    pub fn set_max_running(&self, max: usize) {
        let mut current = self.lock();
        current.max_running = max;
        current.settings.max_running = u32::try_from(max).unwrap_or(u32::MAX);
    }

    /// How long a bot stays idle before it sleeps (spec 7.7); `None` never.
    pub fn sleep_after(&self) -> Option<Duration> {
        self.lock().sleep_after
    }

    /// Follows `keep_awake` (spec 14).
    /// How long the history is kept (spec 12.1); `None` for good.
    pub fn history_days(&self) -> Option<u32> {
        Some(self.lock().settings.history_days).filter(|days| *days > 0)
    }

    pub fn keep_awake(&self) -> watch::Receiver<bool> {
        self.keep_awake.subscribe()
    }

    /// Saves the settings in `update` and applies them.
    pub fn save(&self, update: SettingsUpdateParams) -> io::Result<Settings> {
        let mut current = self.lock();
        if let Some(file) = &self.file {
            write(file, update)?;
        }
        if let Some(start) = update.start_with_windows {
            current.settings.start_with_windows = start;
        }
        if let Some(keep_awake) = update.keep_awake {
            current.settings.keep_awake = keep_awake;
            self.keep_awake.send_replace(keep_awake);
        }
        if let Some(minutes) = update.approval_wait_minutes {
            current.settings.approval_wait_minutes = minutes;
            current.approval_wait = minutes_to_wait(minutes);
        }
        if let Some(minutes) = update.sleep_after_minutes {
            current.settings.sleep_after_minutes = minutes;
            current.sleep_after = minutes_to_sleep(minutes);
        }
        if let Some(agent) = update.default_agent {
            current.settings.default_agent = agent;
        }
        if let Some(engines) = update.engines {
            current.settings.engines = engines;
        }
        if let Some(without_asking) = update.maker_builds_without_asking {
            current.settings.maker_builds_without_asking = without_asking;
        }
        if let Some(update_claude) = update.update_claude {
            current.settings.update_claude = update_claude;
        }
        if let Some(update_codex) = update.update_codex {
            current.settings.update_codex = update_codex;
        }
        if let Some(days) = update.history_days {
            current.settings.history_days = days;
        }
        if let Some(max) = update.max_running {
            current.settings.max_running = max;
            current.max_running = usize::try_from(max).unwrap_or(usize::MAX);
        }
        Ok(current.settings)
    }

    /// Saves the program of `kind` in `config.toml` (`claude_path`,
    /// `agy_path` or `codex_path`); empty goes back to looking for it.
    pub fn save_program(&self, kind: AgentKind, path: &str) -> io::Result<()> {
        let key = match kind {
            AgentKind::Agy => "agy_path",
            AgentKind::Codex => "codex_path",
            AgentKind::Claude => "claude_path",
        };
        let _guard = self.lock();
        match &self.file {
            Some(file) => write_text(file, key, path),
            None => Ok(()),
        }
    }

    fn lock(&self) -> MutexGuard<'_, Current> {
        self.current
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

fn minutes_to_wait(minutes: u32) -> Duration {
    Duration::from_secs(u64::from(minutes) * 60)
}

/// 0 is never.
fn minutes_to_sleep(minutes: u32) -> Option<Duration> {
    (minutes > 0).then(|| minutes_to_wait(minutes))
}

/// Sets the changed keys in `config.toml` and leaves the rest as it was.
/// The new file replaces the old one whole, so a crash never leaves half.
fn write(file: &Path, update: SettingsUpdateParams) -> io::Result<()> {
    let text = match std::fs::read_to_string(file) {
        Ok(text) => text,
        Err(err) if err.kind() == io::ErrorKind::NotFound => String::new(),
        Err(err) => return Err(err),
    };
    let mut config: toml_edit::DocumentMut = text
        .parse()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    if let Some(start) = update.start_with_windows {
        set(config.as_table_mut(), "start_with_windows", start);
    }
    if let Some(keep_awake) = update.keep_awake {
        set(config.as_table_mut(), "keep_awake", keep_awake);
    }
    if let Some(agent) = update.default_agent {
        set(config.as_table_mut(), "default_agent", agent.as_str());
    }
    if let Some(without_asking) = update.maker_builds_without_asking {
        set(
            config.as_table_mut(),
            "maker_builds_without_asking",
            without_asking,
        );
    }
    if let Some(update_claude) = update.update_claude {
        set(config.as_table_mut(), "update_claude", update_claude);
    }
    if let Some(update_codex) = update.update_codex {
        set(config.as_table_mut(), "update_codex", update_codex);
    }
    if let Some(engines) = update.engines {
        let names: toml_edit::Array = engines.kinds().map(AgentKind::as_str).collect();
        set(config.as_table_mut(), "engines", names);
        // The key from before says the same in another way.
        config.as_table_mut().remove("experimental_agents");
    }
    if let Some(minutes) = update.approval_wait_minutes {
        let bots = config["bots"]
            .or_insert(toml_edit::table())
            .as_table_like_mut()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bots is not a table"))?;
        set(bots, "approval_timeout_minutes", i64::from(minutes));
    }
    if let Some(minutes) = update.sleep_after_minutes {
        let bots = config["bots"]
            .or_insert(toml_edit::table())
            .as_table_like_mut()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bots is not a table"))?;
        set(bots, "sleep_after_minutes", i64::from(minutes));
    }
    if let Some(days) = update.history_days {
        let bots = config["bots"]
            .or_insert(toml_edit::table())
            .as_table_like_mut()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bots is not a table"))?;
        set(bots, "history_days", i64::from(days));
    }
    if let Some(max) = update.max_running {
        let bots = config["bots"]
            .or_insert(toml_edit::table())
            .as_table_like_mut()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "bots is not a table"))?;
        set(bots, "max_running", i64::from(max));
    }
    let staged = file.with_extension("toml.new");
    std::fs::write(&staged, config.to_string())?;
    std::fs::rename(&staged, file)
}

/// Sets one text key of `config.toml` and leaves the rest as it was.
fn write_text(file: &Path, key: &str, value: &str) -> io::Result<()> {
    let text = match std::fs::read_to_string(file) {
        Ok(text) => text,
        Err(err) if err.kind() == io::ErrorKind::NotFound => String::new(),
        Err(err) => return Err(err),
    };
    let mut config: toml_edit::DocumentMut = text
        .parse()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    set(config.as_table_mut(), key, value);
    let staged = file.with_extension("toml.new");
    std::fs::write(&staged, config.to_string())?;
    std::fs::rename(&staged, file)
}

/// Sets `key` in `table`, keeping a comment after the old value.
fn set(table: &mut dyn toml_edit::TableLike, key: &str, value: impl Into<toml_edit::Value>) {
    let mut value = value.into();
    if let Some(old) = table.get(key).and_then(toml_edit::Item::as_value) {
        *value.decor_mut() = old.decor().clone();
    }
    table.insert(key, toml_edit::Item::Value(value));
}

#[cfg(test)]
mod tests {
    use botloft_core::protocol::EnginesOn;

    use super::*;

    #[test]
    fn saving_keeps_the_owners_lines_and_comments() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("config.toml");
        let mine =
            "# my port\nport = 45999\n\n[bots]\napproval_timeout_minutes = 30 # half an hour\n";
        std::fs::write(&file, mine).expect("write");
        let settings = LiveSettings::new(Some(file.clone()), &Config::parse(mine).expect("parse"));
        let mut awake = settings.keep_awake();

        let saved = settings
            .save(SettingsUpdateParams {
                keep_awake: Some(false),
                ..SettingsUpdateParams::default()
            })
            .expect("save");
        assert_eq!(
            saved,
            Settings {
                start_with_windows: true,
                keep_awake: false,
                approval_wait_minutes: 30,
                sleep_after_minutes: 30,
                default_agent: AgentKind::Claude,
                engines: EnginesOn::default(),
                maker_builds_without_asking: false,
                update_claude: true,
                update_codex: true,
                history_days: 0,
                max_running: 0,
            }
        );
        assert!(awake.has_changed().expect("sender") && !*awake.borrow_and_update());

        let text = std::fs::read_to_string(&file).expect("read");
        assert!(text.starts_with("# my port\nport = 45999\nkeep_awake = false\n"));
        assert!(text.contains("approval_timeout_minutes = 30 # half an hour"));
        assert!(!text.contains("start_with_windows"), "only what changed");
        let config = Config::parse(&text).expect("still valid");
        assert!(!config.keep_awake && config.start_with_windows && config.port == 45999);

        settings
            .save(SettingsUpdateParams {
                start_with_windows: Some(false),
                keep_awake: Some(true),
                approval_wait_minutes: Some(240),
                sleep_after_minutes: Some(0),
                default_agent: None,
                engines: None,
                maker_builds_without_asking: Some(true),
                update_claude: Some(false),
                update_codex: Some(false),
                history_days: Some(90),
                max_running: Some(6),
            })
            .expect("save");
        let text = std::fs::read_to_string(&file).expect("read");
        assert!(text.contains(
            "keep_awake = true
"
        ));
        assert!(text.contains("approval_timeout_minutes = 240 # half an hour"));
        let config = Config::parse(&text).expect("parse");
        assert!(config.keep_awake && !config.start_with_windows);
        assert!(config.maker_builds_without_asking);
        assert!(!config.update_claude && !config.update_codex);
        assert_eq!(config.bots.approval_timeout_minutes, 240);
        // 0 is never: agents stay up (spec 7.7).
        assert_eq!(config.bots.sleep_after_minutes, 0);
        assert_eq!(settings.sleep_after(), None);
        // The history kept goes in `[bots]` too (spec 12.1).
        assert_eq!(config.bots.history_days, 90);
        assert_eq!(settings.history_days(), Some(90));
        assert_eq!(
            settings.get(),
            Settings {
                start_with_windows: false,
                keep_awake: true,
                approval_wait_minutes: 240,
                sleep_after_minutes: 0,
                default_agent: AgentKind::Claude,
                engines: EnginesOn::default(),
                maker_builds_without_asking: true,
                update_claude: false,
                update_codex: false,
                history_days: 90,
                max_running: 6,
            }
        );
        assert_eq!(settings.approval_wait(), Duration::from_secs(4 * 3600));
        // The most agents awake at once, at once and for the next start
        // (spec 7.8, 42.4).
        assert_eq!(config.bots.max_running, 6);
        assert_eq!(settings.max_running(), Some(6));
    }

    #[test]
    fn the_engines_are_listed_in_the_file_in_place_of_the_older_key() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("config.toml");
        let old = "# mine\nexperimental_agents = [\"agy\", \"codex\"]\nport = 45999\n";
        std::fs::write(&file, old).expect("write");
        let read = || Config::parse(&std::fs::read_to_string(&file).expect("read")).expect("valid");
        let settings = LiveSettings::new(Some(file.clone()), &read());
        let every = EnginesOn {
            claude: true,
            agy: true,
            codex: true,
        };
        assert_eq!(settings.get().engines, every, "as before");

        let without_claude = EnginesOn {
            claude: false,
            ..every
        };
        let saved = settings.save(SettingsUpdateParams {
            engines: Some(without_claude),
            ..SettingsUpdateParams::default()
        });
        assert_eq!(saved.expect("save").engines, without_claude);
        let config = read();
        assert_eq!(config.engines, ["agy", "codex"]);
        assert!(config.experimental_agents.is_empty());
        assert_eq!(config.port, 45999);
        // A daemon started now has the same.
        assert_eq!(
            LiveSettings::new(None, &config).get().engines,
            without_claude
        );
    }

    #[test]
    fn an_agents_program_is_saved_as_its_own_key_and_cleared() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("config.toml");
        std::fs::write(
            &file,
            "# mine
port = 45999
",
        )
        .expect("write");
        let settings = LiveSettings::new(Some(file.clone()), &Config::default());
        settings
            .save_program(AgentKind::Codex, "C:/tools/codex.exe")
            .expect("save");
        let text = std::fs::read_to_string(&file).expect("read");
        assert!(text.starts_with(
            "# mine
port = 45999
"
        ));
        let config = Config::parse(&text).expect("valid");
        assert_eq!(config.codex_path, "C:/tools/codex.exe");
        assert_eq!(config.agy_path, "");
        settings
            .save_program(AgentKind::Claude, "C:/tools/claude.exe")
            .expect("save");
        settings.save_program(AgentKind::Codex, "").expect("clear");
        let config = Config::parse(&std::fs::read_to_string(&file).expect("read")).expect("valid");
        assert_eq!(config.codex_path, "");
        assert_eq!(config.claude_path, "C:/tools/claude.exe");
    }

    #[test]
    fn a_new_wait_goes_in_the_bots_table() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("config.toml");
        let settings = LiveSettings::new(Some(file.clone()), &Config::default());
        settings
            .save(SettingsUpdateParams {
                approval_wait_minutes: Some(15),
                ..SettingsUpdateParams::default()
            })
            .expect("save");
        assert_eq!(
            std::fs::read_to_string(&file).expect("read"),
            "[bots]\napproval_timeout_minutes = 15\n"
        );
    }

    #[test]
    fn a_missing_file_is_created_with_just_the_change() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("config.toml");
        let settings = LiveSettings::new(Some(file.clone()), &Config::default());
        settings
            .save(SettingsUpdateParams {
                start_with_windows: Some(false),
                ..SettingsUpdateParams::default()
            })
            .expect("save");
        assert_eq!(
            std::fs::read_to_string(&file).expect("read"),
            "start_with_windows = false\n"
        );
    }
}
