use super::*;

fn setup() -> BoxSetup {
    BoxSetup {
        bwrap: "/usr/bin/bwrap".into(),
        exe: "/usr/local/bin/botloftd".into(),
        home: "/var/lib/botloft-agents".into(),
        mcp_socket: "/var/lib/botloft/workspaces/.botloft/box/mcp.sock".into(),
        gate_socket: "/var/lib/botloft/workspaces/.botloft/box/gate.sock".into(),
        port: 45710,
    }
}

fn texts(plan: &[OsString]) -> Vec<String> {
    plan.iter()
        .map(|part| part.to_string_lossy().into_owned())
        .collect()
}

/// The argument after each `flag`, in order.
fn after(plan: &[String], flag: &str) -> Vec<String> {
    plan.windows(2)
        .filter(|pair| pair[0] == flag)
        .map(|pair| pair[1].clone())
        .collect()
}

fn made() -> Vec<String> {
    let system = vec![
        Mount::ReadOnly("/usr".into()),
        Mount::Link {
            target: "usr/bin".into(),
            link: "/bin".into(),
        },
    ];
    texts(&plan(
        &setup(),
        &system,
        Path::new("/opt/claude/claude"),
        &["-p".into(), "--verbose".into()],
        Path::new("/var/lib/botloft/workspaces/ops/scout"),
        &place(),
    ))
}

fn place() -> Place {
    Place {
        writable: vec![
            PathBuf::from("/var/lib/botloft/workspaces/ops"),
            PathBuf::from("/srv/site"),
        ],
        home: Some(PathBuf::from(
            "/var/lib/botloft/workspaces/.botloft/homes/bot_1",
        )),
        logins: vec![PathBuf::from(".claude/.credentials.json")],
    }
}

#[test]
fn the_box_writes_only_its_own_folders() {
    let plan = made();
    assert_eq!(
        after(&plan, "--bind"),
        [
            "/var/lib/botloft/workspaces/.botloft/homes/bot_1",
            "/var/lib/botloft/workspaces/ops",
            "/srv/site",
            "/var/lib/botloft/workspaces/.botloft/box/mcp.sock",
            "/var/lib/botloft/workspaces/.botloft/box/gate.sock",
        ]
    );
    // The system is read-only, a link where it is a link.
    assert!(after(&plan, "--ro-bind").contains(&"/usr".to_owned()));
    assert_eq!(after(&plan, "--symlink"), ["usr/bin"]);
    // Only what programs need of /etc; never the data folder.
    let etc = after(&plan, "--ro-bind-try");
    assert!(etc.contains(&"/etc/passwd".to_owned()));
    assert!(etc.contains(&"/etc/ssl".to_owned()));
    assert!(
        !etc.iter()
            .any(|path| path == "/etc" || path.starts_with("/etc/systemd"))
    );
    assert!(
        !plan
            .iter()
            .any(|part| part.contains("/var/lib/botloft/home"))
    );
}

#[test]
fn the_box_has_its_own_processes_network_and_temporary_files() {
    let plan = made();
    assert_eq!(plan[..2], ["--unshare-all", "--die-with-parent"]);
    assert_eq!(after(&plan, "--proc"), ["/proc"]);
    assert_eq!(after(&plan, "--tmpfs"), ["/tmp", "/var/tmp", "/run"]);
    assert_eq!(
        after(&plan, "--chdir"),
        ["/var/lib/botloft/workspaces/ops/scout"]
    );
}

#[test]
fn the_box_reaches_botloft_and_the_internet_through_its_bridges() {
    let plan = made();
    let start = plan.iter().position(|part| part == "--").expect("command");
    assert_eq!(
        plan[start + 1..],
        [
            "/run/botloft/botloftd",
            "box-bridge",
            "127.0.0.1:45710=/run/botloft/mcp.sock",
            "127.0.0.1:3128=/run/botloft/gate.sock",
            "--",
            "/opt/claude/claude",
            "-p",
            "--verbose",
        ]
    );
    let set = after(&plan, "--setenv");
    assert!(set.contains(&"HTTPS_PROXY".to_owned()));
    assert!(plan.contains(&"http://127.0.0.1:3128".to_owned()));
    assert!(plan.contains(&"127.0.0.1,localhost,::1".to_owned()));
    assert_eq!(gate_port(3128), 3129);
}

#[test]
fn each_agent_has_its_own_home_and_shares_only_the_login() {
    let plan = made();
    let at = |flag: &str, source: &str| {
        plan.windows(3)
            .find(|three| three[0] == flag && three[1] == source)
            .map(|three| three[2].clone())
    };
    // Its own folder, where the agents' home is: HOME stays the same.
    assert_eq!(
        at("--bind", "/var/lib/botloft/workspaces/.botloft/homes/bot_1").as_deref(),
        Some("/var/lib/botloft-agents")
    );
    // Of the agents' home, only the login, after the home it lies in.
    let login = "/var/lib/botloft-agents/.claude/.credentials.json";
    assert_eq!(at("--bind-try", login).as_deref(), Some(login));
    let home_at = plan
        .iter()
        .position(|part| part == "/var/lib/botloft-agents");
    let login_at = plan.iter().position(|part| part == login);
    assert!(home_at < login_at);
    assert!(
        !after(&plan, "--bind")
            .iter()
            .any(|path| path == "/var/lib/botloft-agents")
    );
    // A box that needs no home has none.
    let bare = texts(&super::plan(
        &setup(),
        &[],
        Path::new("/usr/bin/true"),
        &[],
        Path::new("/"),
        &Place::default(),
    ));
    assert!(
        !bare
            .iter()
            .any(|part| part.starts_with("/var/lib/botloft-agents"))
    );
}

#[test]
fn a_program_in_sight_is_not_mounted_again_and_one_elsewhere_is() {
    // Claude Code's, in the agents' home, which the box no longer shows:
    // its real file, read-only (agent_command resolves the link).
    let in_home = texts(&plan_for(Path::new(
        "/var/lib/botloft-agents/.local/share/claude/versions/2.1.333",
    )));
    assert!(
        after(&in_home, "--ro-bind-try")
            .contains(&"/var/lib/botloft-agents/.local/share/claude/versions/2.1.333".to_owned())
    );
    let elsewhere = texts(&plan_for(Path::new("/opt/tools/claude")));
    assert!(after(&elsewhere, "--ro-bind-try").contains(&"/opt/tools/claude".to_owned()));
    let in_usr = texts(&plan_for(Path::new("/usr/local/bin/claude")));
    assert!(
        !after(&in_usr, "--ro-bind-try")
            .iter()
            .any(|path| path.contains("claude"))
    );
}

fn plan_for(program: &Path) -> Vec<OsString> {
    plan(
        &setup(),
        &[Mount::ReadOnly("/usr".into())],
        program,
        &[],
        Path::new("/var/lib/botloft/workspaces/ops/scout"),
        &Place {
            writable: vec![PathBuf::from("/var/lib/botloft/workspaces/ops")],
            ..place()
        },
    )
}

#[test]
fn without_a_box_the_command_is_the_program_itself() {
    // No box was set in this process's tests.
    let command = agent_command(
        Path::new("/bin/echo"),
        &["hi".into()],
        Path::new("/"),
        &Place::default(),
    );
    assert_eq!(command.get_program(), "/bin/echo");
}
