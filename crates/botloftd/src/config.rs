//! `config.toml` (spec 6). Every key is optional; missing keys take the
//! defaults below. Unknown keys are rejected so typos do not go unnoticed.

use std::path::{Path, PathBuf};

use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Config {
    /// TCP port on 127.0.0.1.
    pub port: u16,
    /// Empty means `%USERPROFILE%\Botloft`.
    pub workspaces_root: String,
    /// Empty means resolve `claude` from PATH.
    pub claude_path: String,
    /// Bring Claude Code up to date once a day, with its own update (spec
    /// 53.6). Only for one found in the usual places.
    pub update_claude: bool,
    /// The same for a Codex that OpenAI's own installer put there (spec
    /// 53.8).
    pub update_codex: bool,
    /// Empty means look for `agy` in its installer's folder and on PATH.
    pub agy_path: String,
    /// Empty means look for `codex` in the desktop app's folder and on PATH.
    pub codex_path: String,
    /// The agent for new bots: `"claude"`, or an enabled experimental one
    /// (spec 30). Changed in the app's Settings.
    pub default_agent: String,
    /// The engines new bots may run on, by name (`"claude"`, `"agy"`,
    /// `"codex"`, spec 30.6). Empty is Claude Code and whatever
    /// `experimental_agents` lists. Changed in the app's Settings.
    pub engines: Vec<String>,
    /// Before `engines`: the ones on besides Claude Code. Only read.
    pub experimental_agents: Vec<String>,
    /// Start when the owner signs in to Windows (spec 14).
    pub start_with_windows: bool,
    /// Keep the computer awake while a bot works (spec 14).
    pub keep_awake: bool,
    /// The Maker builds without asking the owner first (spec 36.4).
    pub maker_builds_without_asking: bool,
    /// This computer is a server, with nobody at its screen (spec 42.2):
    /// what needs one is off, and the folders of deleted crews go to the
    /// data folder's own trash.
    pub server: bool,
    /// The system user the agents run as, apart from the daemon's (spec
    /// 42.5, Linux); empty runs them as the daemon's user.
    pub agents_user: String,
    /// The system user the agents' browser runs as, apart from the daemon's
    /// and the agents' (spec 42.5, Linux); empty runs it as the daemon's.
    pub browser_user: String,
    /// Each agent runs in a box of its own (spec 42.5, Linux): it sees its
    /// folders and the system's programs, and reaches only the public
    /// internet, through the gate.
    pub agents_box: bool,
    /// Addresses or ranges past the gate that the agents and their browser
    /// may reach all the same (`10.0.0.5`, `192.168.1.0/24`).
    pub reach: Vec<String>,
    pub log_level: String,
    pub supervisor: SupervisorConfig,
    pub courier: CourierConfig,
    pub bots: BotsConfig,
    pub browser: BrowserConfig,
    pub tasks: TasksConfig,
    pub cloud: CloudConfig,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            port: 45710,
            workspaces_root: String::new(),
            claude_path: String::new(),
            update_claude: true,
            update_codex: true,
            agy_path: String::new(),
            codex_path: String::new(),
            default_agent: "claude".to_owned(),
            engines: Vec::new(),
            experimental_agents: Vec::new(),
            start_with_windows: true,
            keep_awake: true,
            maker_builds_without_asking: false,
            server: false,
            agents_user: String::new(),
            browser_user: String::new(),
            agents_box: false,
            reach: Vec::new(),
            log_level: "info".to_owned(),
            supervisor: SupervisorConfig::default(),
            courier: CourierConfig::default(),
            bots: BotsConfig::default(),
            browser: BrowserConfig::default(),
            tasks: TasksConfig::default(),
            cloud: CloudConfig::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct SupervisorConfig {
    pub restart_backoff_initial_ms: u64,
    pub restart_backoff_max_ms: u64,
    pub fresh_start_if_dies_within_s: u64,
}

impl Default for SupervisorConfig {
    fn default() -> Self {
        Self {
            restart_backoff_initial_ms: 1_000,
            restart_backoff_max_ms: 300_000,
            fresh_start_if_dies_within_s: 15,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct CourierConfig {
    pub poll_interval_ms: u64,
    pub lease_ms: u64,
    pub max_attempts: u32,
    pub retry_backoff_initial_ms: u64,
    pub retry_backoff_max_ms: u64,
}

impl Default for CourierConfig {
    fn default() -> Self {
        Self {
            poll_interval_ms: 10_000,
            lease_ms: 15_000,
            max_attempts: 8,
            retry_backoff_initial_ms: 2_000,
            retry_backoff_max_ms: 120_000,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct BotsConfig {
    /// How long a permission request waits for the owner (spec 10.1).
    pub approval_timeout_minutes: u64,
    /// Minutes idle before a bot sleeps (spec 7.7); 0 never.
    pub sleep_after_minutes: u64,
    /// Most agents whose process runs at once (spec 7.8); 0 no limit.
    pub max_running: usize,
    /// Largest attachment, per file (spec 9.5).
    pub attachment_max_mb: u64,
    /// Most bots a chief's suggestions can bring a crew to (spec 10.2).
    pub max_per_crew: usize,
    /// Days the chats, messages and routine runs are kept (spec 12.1); 0
    /// keeps them for good.
    pub history_days: u64,
}

impl Default for BotsConfig {
    fn default() -> Self {
        Self {
            approval_timeout_minutes: 60,
            sleep_after_minutes: 30,
            max_running: 0,
            attachment_max_mb: 20,
            max_per_crew: 12,
            history_days: 0,
        }
    }
}

/// The server of the account unless `[cloud] url` says another one (spec 27).
pub const DEFAULT_CLOUD_URL: &str = "https://botloft.comitium.com.br";
/// The Botloft app's Google client ("Desktop app" in the `botloft` Google
/// Cloud project, spec 47.3). Public: it is in every sign-in address.
pub const DEFAULT_GOOGLE_CLIENT_ID: &str =
    "602143526579-oge1nqqsoi3i0t5tmnrv1cfqqcu7k332.apps.googleusercontent.com";
/// The "secret" of that client: Google hands one to every desktop client, and
/// it goes in every installed app, so it guards nothing; PKCE does. It comes
/// in when Botloft is built (`BOTLOFT_GOOGLE_CLIENT_SECRET`, a secret of the
/// release workflow) instead of living in the code, where secret scanners
/// would flag it; a build without it leaves Google sign-in off.
pub const DEFAULT_GOOGLE_CLIENT_SECRET: &str = match option_env!("BOTLOFT_GOOGLE_CLIENT_SECRET") {
    Some(secret) => secret,
    None => "",
};

/// The account and the copies in the cloud (spec 27).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct CloudConfig {
    /// The server; set it to an empty string to turn the account off.
    pub url: String,
    /// How often a sign-in waiting for its link asks whether it was opened.
    pub poll_ms: u64,
    /// The Google client to sign in with (spec 47.3); empty turns it off.
    pub google_client_id: String,
    pub google_client_secret: String,
}

impl Default for CloudConfig {
    fn default() -> Self {
        Self {
            url: DEFAULT_CLOUD_URL.to_owned(),
            poll_ms: 2_000,
            google_client_id: DEFAULT_GOOGLE_CLIENT_ID.to_owned(),
            google_client_secret: DEFAULT_GOOGLE_CLIENT_SECRET.to_owned(),
        }
    }
}

/// The bots' browser (spec 21.9).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct BrowserConfig {
    /// Empty means the Edge that comes with Windows, then Chrome or Brave.
    pub path: String,
    /// Closes a browser nobody used or watched for this long.
    pub idle_minutes: u64,
    /// Browsers open at the same time.
    pub max_open: usize,
}

impl Default for BrowserConfig {
    fn default() -> Self {
        Self {
            path: String::new(),
            idle_minutes: 10,
            max_open: 4,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct TasksConfig {
    pub max_hops: u32,
    pub default_deadline_minutes: u32,
}

impl Default for TasksConfig {
    fn default() -> Self {
        Self {
            max_hops: 4,
            default_deadline_minutes: 120,
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("cannot read {path}: {source}")]
    Read {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("invalid config {path}: {message}")]
    Invalid { path: PathBuf, message: String },
}

const LOG_LEVELS: &[&str] = &["trace", "debug", "info", "warn", "error"];

impl Config {
    /// Reads the file at `path`. A missing file yields the defaults unless
    /// the path was given explicitly (`required`).
    pub fn load(path: &Path, required: bool) -> Result<Self, ConfigError> {
        let text = match std::fs::read_to_string(path) {
            Ok(text) => text,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound && !required => {
                return Ok(Self::default());
            }
            Err(source) => {
                return Err(ConfigError::Read {
                    path: path.to_owned(),
                    source,
                });
            }
        };
        Self::parse(&text).map_err(|message| ConfigError::Invalid {
            path: path.to_owned(),
            message,
        })
    }

    pub fn parse(text: &str) -> Result<Self, String> {
        let config: Self = toml::from_str(text).map_err(|err| err.message().to_owned())?;
        if config.port == 0 {
            return Err("port must be between 1 and 65535".to_owned());
        }
        if config.browser.max_open == 0 || config.browser.idle_minutes == 0 {
            return Err("browser.max_open and browser.idle_minutes must be at least 1".to_owned());
        }
        if !LOG_LEVELS.contains(&config.log_level.as_str()) {
            return Err(format!(
                "log_level must be one of {}",
                LOG_LEVELS.join(", ")
            ));
        }
        Ok(config)
    }

    /// The configured workspaces root, if one was set.
    pub fn workspaces_root(&self) -> Option<PathBuf> {
        let root = self.workspaces_root.trim();
        (!root.is_empty()).then(|| PathBuf::from(root))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_file_gives_spec_defaults() {
        let config = Config::parse("").expect("parse");
        assert_eq!(config, Config::default());
        assert_eq!(config.port, 45710);
        assert_eq!(config.courier.max_attempts, 8);
        assert_eq!(config.workspaces_root(), None);
    }

    #[test]
    fn keys_override_defaults() {
        let config = Config::parse(
            "port = 45999\nworkspaces_root = 'D:\\bots'\n[courier]\nmax_attempts = 3\n",
        )
        .expect("parse");
        assert_eq!(config.port, 45999);
        assert_eq!(config.courier.max_attempts, 3);
        assert_eq!(config.courier.lease_ms, 15_000);
        assert_eq!(config.workspaces_root(), Some(PathBuf::from("D:\\bots")));
    }

    #[test]
    fn the_account_server_defaults_to_ours_and_can_be_changed_or_turned_off() {
        let url = |text: &str| Config::parse(text).expect("parse").cloud.url;
        assert_eq!(url(""), "https://botloft.comitium.com.br");
        assert_eq!(url("[cloud]\npoll_ms = 500"), DEFAULT_CLOUD_URL);
        assert_eq!(
            url("[cloud]\nurl = 'https://nuvem.exemplo.org'"),
            "https://nuvem.exemplo.org"
        );
        assert_eq!(url("[cloud]\nurl = ''"), "");
    }

    #[test]
    fn a_server_says_so_in_one_key() {
        assert!(!Config::parse("").expect("parse").server);
        assert!(Config::parse("server = true").expect("parse").server);
        let apart = Config::parse("agents_user = 'botloft-agents'").expect("parse");
        assert_eq!(apart.agents_user, "botloft-agents");
        assert_eq!(Config::default().agents_user, "");
        let boxed = Config::parse("agents_box = true\nreach = ['10.0.0.5']").expect("parse");
        assert!(boxed.agents_box);
        assert_eq!(boxed.reach, ["10.0.0.5"]);
        assert!(!Config::default().agents_box);
    }

    #[test]
    fn rejects_unknown_keys_and_bad_values() {
        assert!(Config::parse("prot = 1").is_err());
        assert!(Config::parse("[courier]\nmax_attempt = 1").is_err());
        assert!(Config::parse("port = 0").is_err());
        assert!(Config::parse("log_level = 'loud'").is_err());
        assert!(Config::parse("[browser]\nmax_open = 0").is_err());
    }

    #[test]
    fn missing_file_is_fine_unless_required() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("config.toml");
        assert_eq!(
            Config::load(&path, false).expect("defaults"),
            Config::default()
        );
        assert!(matches!(
            Config::load(&path, true),
            Err(ConfigError::Read { .. })
        ));
    }
}
