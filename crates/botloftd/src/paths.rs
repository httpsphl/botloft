//! Where the daemon keeps its state and the bots' workspaces (spec 5).

use std::io;
use std::path::{Path, PathBuf};

use botloft_core::ids::BotId;
use botloft_core::protocol::Crew;

use crate::config::Config;

/// Environment variable that moves the daemon's data directory, so a dev
/// daemon never touches a real installation.
pub const HOME_ENV: &str = "BOTLOFT_HOME";

/// Name of the folder inside a crew that every bot of the crew shares.
pub const SHARED_DIR: &str = "shared";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Paths {
    /// Daemon data: database, secrets, logs, config. Absolute.
    pub home: PathBuf,
    /// Parent of every crew folder. Absolute.
    pub workspaces_root: PathBuf,
}

impl Paths {
    pub fn new(home: PathBuf, workspaces_root: PathBuf) -> Self {
        Self {
            home,
            workspaces_root,
        }
    }

    pub fn db(&self) -> PathBuf {
        self.home.join("botloft.db")
    }

    pub fn secrets(&self) -> PathBuf {
        self.home.join("secrets")
    }

    pub fn logs(&self) -> PathBuf {
        self.home.join("logs")
    }

    pub fn default_config(&self) -> PathBuf {
        self.home.join("config.toml")
    }

    /// Held exclusively while a daemon runs for this home (spec 14).
    pub fn lock_file(&self) -> PathBuf {
        self.home.join("botloftd.lock")
    }

    /// Where Claude Code runs a task of the daemon's own (titles, the
    /// claude.ai tools): in the data folder, or under the workspaces when
    /// the agents run as a user of their own, which cannot enter the data
    /// folder (spec 42.5).
    pub fn agents_scratch(&self, name: &str) -> PathBuf {
        if crate::platform::agents_apart() {
            self.workspaces_root.join(".botloft").join(name)
        } else {
            self.home.join(name)
        }
    }

    /// An agent's own home in its box (spec 42.5).
    pub fn own_home(&self, bot: &BotId) -> PathBuf {
        self.agents_scratch("homes").join(bot.as_str())
    }

    pub fn crew_dir(&self, crew_slug: &str) -> PathBuf {
        self.workspaces_root.join(crew_slug)
    }

    pub fn shared_dir(&self, crew_slug: &str) -> PathBuf {
        self.crew_dir(crew_slug).join(SHARED_DIR)
    }

    /// A bot's own folder: its crew's folder for an assistant, which lives
    /// alone in its crew (spec 46.2), and a folder in it otherwise.
    pub fn bot_workspace(&self, crew: &Crew, bot_slug: &str) -> PathBuf {
        if crew.is_solo() {
            self.crew_dir(&crew.slug)
        } else {
            self.crew_dir(&crew.slug).join(bot_slug)
        }
    }

    /// The folder the crew works in: the one the owner chose, or `shared`;
    /// for an assistant, its own folder (spec 46.2).
    pub fn work_folder(&self, crew: &Crew) -> PathBuf {
        if crew.work_folder_chosen {
            PathBuf::from(&crew.work_folder)
        } else if crew.is_solo() {
            self.crew_dir(&crew.slug)
        } else {
            self.shared_dir(&crew.slug)
        }
    }
}

/// `--home` when given (the scheduled task passes it, spec 14), else
/// `BOTLOFT_HOME` when set, otherwise `%LOCALAPPDATA%\Botloft` (never the
/// roaming profile). Relative paths resolve against the current directory.
pub fn resolve_home(flag: Option<&Path>) -> io::Result<PathBuf> {
    let chosen = flag
        .map(|path| path.as_os_str().to_owned())
        .or_else(|| std::env::var_os(HOME_ENV))
        .filter(|value| !value.is_empty());
    match chosen {
        Some(home) => std::path::absolute(home),
        None => default_home()
            .ok_or_else(|| io::Error::other("cannot find the local application data folder")),
    }
}

/// Where `install.sh` keeps the daemon's data on a Linux server (spec 42.3).
pub const SERVER_HOME: &str = "/var/lib/botloft/home";

/// The data folder of the daemon a command run by hand talks to: as
/// [`resolve_home`], but when neither `--home` nor `BOTLOFT_HOME` says and
/// there is no Botloft in the usual place, the one `install.sh` set up, so
/// `sudo botloftd pair` needs nothing more on a server (spec 42.3).
pub fn resolve_home_by_hand(flag: Option<&Path>) -> io::Result<PathBuf> {
    let said = flag.is_some() || std::env::var_os(HOME_ENV).is_some_and(|home| !home.is_empty());
    let home = resolve_home(flag);
    if said
        || home
            .as_ref()
            .is_ok_and(|home| home.join("config.toml").exists())
    {
        return home;
    }
    let server = Path::new(SERVER_HOME);
    if server.join("config.toml").exists() {
        return Ok(server.to_owned());
    }
    home
}

/// `%LOCALAPPDATA%\Botloft`, the data folder of an installed daemon.
pub fn default_home() -> Option<PathBuf> {
    dirs::data_local_dir().map(|dir| dir.join("Botloft"))
}

/// `workspaces_root` from the config, otherwise `%USERPROFILE%\Botloft`.
pub fn resolve_workspaces_root(config: &Config) -> io::Result<PathBuf> {
    match config.workspaces_root() {
        Some(root) => std::path::absolute(root),
        None => dirs::home_dir()
            .map(|dir| dir.join("Botloft"))
            .ok_or_else(|| io::Error::other("cannot find the user profile folder")),
    }
}

/// Converts a path to the form Claude Code matches permission rules against:
/// POSIX separators, lowercase drive as the first segment and the `//` prefix
/// that anchors at the filesystem root (`C:\Users\ana` -> `//c/Users/ana`).
pub fn permission_rule_path(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text);
    let bytes = text.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        let drive = char::from(bytes[0]).to_ascii_lowercase();
        return format!("//{drive}{}", &text[2..]);
    }
    format!("//{}", text.trim_start_matches('/'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn crew(slug: &str, system: Option<&str>) -> Crew {
        Crew {
            id: botloft_core::ids::CrewId::generate(),
            name: slug.to_owned(),
            slug: slug.to_owned(),
            work_folder: String::new(),
            work_folder_chosen: false,
            lead_bot_id: None,
            paused: false,
            auto_mode: false,
            color: None,
            logo: None,
            logo_background: None,
            icon: None,
            wear: botloft_core::protocol::Wear::default(),
            system: system.map(str::to_owned),
            created_at: 0,
            archived_at: None,
        }
    }

    #[test]
    fn layout_follows_the_spec() {
        let paths = Paths::new(PathBuf::from("/data"), PathBuf::from("/ws"));
        assert_eq!(paths.db(), Path::new("/data/botloft.db"));
        assert_eq!(paths.secrets(), Path::new("/data/secrets"));
        assert_eq!(paths.shared_dir("docs"), Path::new("/ws/docs/shared"));
        let docs = crew("docs", None);
        assert_eq!(
            paths.bot_workspace(&docs, "writer"),
            Path::new("/ws/docs/writer")
        );
        assert_eq!(paths.work_folder(&docs), Path::new("/ws/docs/shared"));
    }

    #[test]
    fn an_assistant_works_in_its_hidden_crews_folder() {
        let paths = Paths::new(PathBuf::from("/data"), PathBuf::from("/ws"));
        let ana = crew("ana", Some(botloft_core::protocol::SOLO_CREW));
        assert_eq!(paths.bot_workspace(&ana, "ana"), Path::new("/ws/ana"));
        assert_eq!(paths.work_folder(&ana), Path::new("/ws/ana"));
        let chosen = Crew {
            work_folder: "/projects/site".to_owned(),
            work_folder_chosen: true,
            ..ana
        };
        assert_eq!(paths.work_folder(&chosen), Path::new("/projects/site"));
    }

    #[test]
    fn permission_paths_use_posix_form_with_double_slash() {
        let windows = Path::new(r"C:\Users\ana\AppData\Local\Botloft\secrets");
        assert_eq!(
            permission_rule_path(windows),
            "//c/Users/ana/AppData/Local/Botloft/secrets"
        );
        let verbatim = Path::new(r"\\?\D:\data\Botloft");
        assert_eq!(permission_rule_path(verbatim), "//d/data/Botloft");
        assert_eq!(
            permission_rule_path(Path::new("/home/ana/.botloft")),
            "//home/ana/.botloft"
        );
    }
}
