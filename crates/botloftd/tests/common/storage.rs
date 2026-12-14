//! The "Disk space" tests' seeding and reading of `storage.*` answers, and
//! the daemon whose store is a real file, which they need.

use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use botloft_store::Store;
use botloftd::autobackup::{MemorySecrets, SecretStore};
use botloftd::browser::BrowserSettings;
use botloftd::clock::ManualClock;
use botloftd::config::Config;
use botloftd::paths::Paths;
use botloftd::runtime::fake::FakeRuntime;
use botloftd::secrets::TokenHash;
use botloftd::service::tasks::TaskSettings;
use botloftd::settings::LiveSettings;
use botloftd::state::{Daemon, DaemonOptions};
use botloftd::supervisor::SupervisorSettings;
use botloftd::trash::FakeTrash;
use serde_json::{Value, json};

use super::{
    APPROVAL_WAIT, Client, Parts, TOKEN, TestDaemon, bot_settings, courier_settings, test_settings,
};

impl TestDaemon {
    /// No supervisor, with the store in a real file (`Paths::db`).
    pub async fn start_on_a_file() -> Self {
        let parts = new_daemon_stored(
            test_settings(),
            APPROVAL_WAIT,
            botloftd::cloud::CloudSettings::default(),
            Arc::new(MemorySecrets::new()),
            false,
            true,
        );
        Self::serve(parts, false).await
    }
}

/// With `on_file`, the store is a real file where the daemon keeps it
/// (`Paths::db`), not in memory.
pub(super) fn new_daemon_stored(
    settings: SupervisorSettings,
    approval_wait: Duration,
    cloud: botloftd::cloud::CloudSettings,
    secrets: Arc<dyn SecretStore>,
    server: bool,
    on_file: bool,
) -> Parts {
    let dir = tempfile::tempdir().expect("tempdir");
    let paths = Paths::new(dir.path().join("home"), dir.path().join("workspaces"));
    let store = if on_file {
        std::fs::create_dir_all(&paths.home).expect("home");
        Store::open(&paths.db()).expect("store on a file")
    } else {
        Store::open_in_memory().expect("store")
    };
    let runtime = FakeRuntime::new();
    let clock = Arc::new(ManualClock::new());
    let trash = FakeTrash::new(dir.path().join("bin"));
    let memory = botloftd::memory::FakeMemory::default();
    let daemon = Daemon::new(DaemonOptions {
        paths: paths.clone(),
        port: 45710,
        store,
        owner_token: TokenHash::of(TOKEN),
        runtime: Arc::new(runtime.clone()),
        supervisor: settings,
        clock: Arc::clone(&clock) as _,
        courier: courier_settings(),
        tasks: TaskSettings {
            max_hops: 3,
            default_deadline: Duration::from_secs(120 * 60),
        },
        bots: bot_settings(),
        browser: BrowserSettings::default(),
        // Bots never sleep unless a test says so (spec 7.7).
        settings: LiveSettings::new(None, &Config::default())
            .with_approval_wait(approval_wait)
            .with_sleep_after(None),
        trash: Arc::new(trash.clone()),
        // The owner is always right there, unless a test says otherwise.
        owner_idle: Arc::new(|| Some(Duration::ZERO)),
        cloud,
        secrets,
        server,
        memory: Arc::new(memory.clone()),
    });
    // Tests never read the plugins of whoever runs them (spec 41.1).
    daemon.plugins.use_root(dir.path().join("claude"));
    Parts {
        daemon,
        runtime,
        clock,
        paths,
        trash,
        memory,
        dir,
    }
}

pub fn file(path: &Path, bytes: usize) {
    fs::create_dir_all(path.parent().expect("parent")).expect("dirs");
    fs::write(path, vec![b'x'; bytes]).expect("write");
}

pub fn part<'a>(usage: &'a Value, kind: &str) -> &'a Value {
    usage["parts"]
        .as_array()
        .expect("parts")
        .iter()
        .find(|part| part["kind"] == kind)
        .unwrap_or_else(|| panic!("no part {kind}"))
}

pub fn bytes(value: &Value) -> u64 {
    value.as_u64().expect("bytes")
}

/// A crew with one agent, and files where each kind of data lives.
pub async fn seeded(t: &TestDaemon, app: &mut Client) -> Value {
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let bot = app
        .call(
            "bots.create",
            json!({ "crewId": crew["id"], "name": "Scout", "role": "", "instructions": "" }),
        )
        .await
        .expect("bot");
    let id = bot["id"].as_str().expect("id");

    let profile = t.paths.home.join("browsers").join(id);
    file(&profile.join("Default").join("Cache").join("data_1"), 3000);
    file(
        &profile.join("Default").join("Network").join("Cookies"),
        100,
    );
    let workspace = Path::new(bot["workspace"].as_str().expect("workspace"));
    file(&workspace.join("notes.bin"), 2000);

    let root = &t.paths.workspaces_root;
    file(&root.join("gone-crew").join("old.bin"), 500);
    let name = root.file_name().expect("name").to_string_lossy();
    let aside = root.with_file_name(format!("{name}-before-restore-20261201"));
    file(&aside.join("ops").join("a.bin"), 700);
    file(
        &t.paths
            .home
            .join("before-restore")
            .join("20261201")
            .join("botloft.db"),
        50,
    );
    file(&t.paths.home.join("exports").join("copy.botloft"), 40);
    file(&t.paths.home.join("logs").join("botloftd.log"), 30);
    bot
}

pub async fn clean(app: &mut Client, what: &str) -> Value {
    app.call("storage.clean", json!({ "what": what }))
        .await
        .expect("clean")
}
