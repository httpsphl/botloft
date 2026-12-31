//! The folder of a crew's cloud tasks and what goes there (spec 54.5). A
//! folder of bare repositories and a small web server stand in for GitHub.

mod common;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicU16, Ordering};

use axum::Router;
use axum::http::StatusCode;
use common::bots::{Crew, two_bots};
use serde_json::{Value, json};

/// Not a key of anyone: made to look like one.
fn planted_key() -> String {
    format!("ghp_{}", "a1B2".repeat(9))
}

struct Hub {
    dir: tempfile::TempDir,
    /// What the web answers to someone with no account.
    answer: Arc<AtomicU16>,
}

impl Hub {
    async fn new(c: &Crew) -> Self {
        let dir = tempfile::tempdir().expect("dir");
        let answer = Arc::new(AtomicU16::new(401));
        let says = Arc::clone(&answer);
        let app = Router::new().fallback(move || {
            let code = says.load(Ordering::SeqCst);
            async move { StatusCode::from_u16(code).expect("status") }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind");
        let web = format!("http://{}", listener.local_addr().expect("address"));
        tokio::spawn(async move { axum::serve(listener, app).await });
        let hub = Self { dir, answer };
        let github = &c.t.daemon.cloud_tasks.github;
        github.stand_in(web, hub.dir.path().to_owned());
        hub
    }

    fn repo(&self, name: &str) -> PathBuf {
        let path = self.dir.path().join(format!("{name}.git"));
        std::fs::create_dir_all(&path).expect("folder");
        git(&path, &["init", "-q", "--bare", "-b", "main"]);
        path
    }

    /// A commit someone else made in the repository.
    fn commit(&self, repo: &Path, file: &str, text: &str) {
        let work = tempfile::tempdir().expect("dir");
        let remote = repo.to_str().expect("path");
        git(work.path(), &["clone", "-q", remote, "."]);
        git(work.path(), &["checkout", "-q", "-B", "main"]);
        std::fs::write(work.path().join(file), text).expect("write");
        git(work.path(), &["add", "."]);
        git(work.path(), &["commit", "-q", "-m", "theirs"]);
        git(work.path(), &["push", "-q", "origin", "main"]);
    }
}

fn git(dir: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .args(["-c", "user.name=Test", "-c", "user.email=test@example.com"])
        .args(args)
        .current_dir(dir)
        .output()
        .expect("git runs");
    assert!(output.status.success(), "git {args:?}");
    String::from_utf8_lossy(&output.stdout).into_owned()
}

/// Every file of the repository's main branch.
fn listed(repo: &Path) -> Vec<String> {
    git(repo, &["ls-tree", "-r", "--name-only", "main"])
        .lines()
        .map(str::to_owned)
        .collect()
}

async fn agents(c: &mut Crew) -> Vec<Value> {
    let bots = c.app.call("bots.list", json!({})).await.expect("bots");
    bots.as_array().expect("list").clone()
}

fn workspace(bot: &Value) -> PathBuf {
    PathBuf::from(bot["workspace"].as_str().expect("workspace"))
}

/// The reason a call was refused.
async fn refused(c: &mut Crew, method: &str, params: Value) -> String {
    let err = c.app.call(method, params).await.expect_err("refused");
    err.reason
}

async fn use_repo(c: &mut Crew, bot: &Value, address: &str) -> Value {
    let params = json!({ "botId": bot["id"], "address": address });
    c.app
        .call("cloudTasks.setFolder", params)
        .await
        .expect("folder")
}

/// What `cloudTasks.send` takes after the owner said yes to `preview`.
fn yes_to(bot: &Value, preview: &Value) -> Value {
    let files: Vec<&Value> = preview["files"]
        .as_array()
        .expect("files")
        .iter()
        .filter(|file| file["kind"] == "file")
        .map(|file| &file["source"])
        .collect();
    json!({ "botId": bot["id"], "memory": preview["memory"], "files": files,
            "fingerprint": preview["fingerprint"] })
}

#[tokio::test(flavor = "multi_thread")]
async fn what_goes_is_exactly_what_the_owner_saw() {
    let mut c = two_bots().await;
    let hub = Hub::new(&c).await;
    let repo = hub.repo("ana/tasks");
    let bot = agents(&mut c).await[0].clone();
    let folder = workspace(&bot);
    std::fs::write(
        folder.join("CLAUDE.md"),
        "# Memory\n- 2026-12-01 (owner) Likes short texts.\n- 2026-12-02 (me) A private thing.\n",
    )
    .expect("memory");
    // Line ends and all: nothing may change a byte.
    std::fs::write(folder.join("prices.csv"), b"a,1\r\nb,2\n\xff").expect("file");

    let none = c
        .app
        .call("cloudTasks.preview", json!({ "botId": bot["id"] }));
    let none = none.await.expect("preview");
    assert_eq!(none["folder"], Value::Null);
    let kinds: Vec<&Value> = none["files"]
        .as_array()
        .expect("files")
        .iter()
        .map(|file| &file["kind"])
        .collect();
    assert_eq!(kinds, ["rules", "instructions"], "nothing else by itself");

    let set = use_repo(&mut c, &bot, "https://github.com/ana/tasks").await;
    assert_eq!(set["folder"]["name"], "ana/tasks");
    let asked = json!({ "botId": bot["id"],
        "memory": ["- 2026-12-01 (owner) Likes short texts.", "- not a note there"],
        "files": [folder.join("prices.csv")] });
    let preview = c.app.call("cloudTasks.preview", asked.clone()).await;
    let preview = preview.expect("preview");
    assert_eq!(preview["problems"], json!([]));
    assert_eq!(preview["upToDate"], false);
    assert_eq!(preview["memory"].as_array().expect("notes").len(), 1);
    let sent = c
        .app
        .call("cloudTasks.send", yes_to(&bot, &preview))
        .await
        .expect("sent");
    assert_eq!(
        git(&repo, &["rev-parse", "main"]).trim(),
        sent["commit"].as_str().expect("commit")
    );

    // The repository has the files of the preview, and not one more.
    let mut shown: Vec<String> = Vec::new();
    for file in preview["files"].as_array().expect("files") {
        let path = file["path"].as_str().expect("path");
        shown.push(path.to_owned());
        if let Some(text) = file["text"].as_str() {
            let there = git(&repo, &["cat-file", "blob", &format!("main:{path}")]);
            assert_eq!(there, text, "{path}");
        }
    }
    shown.sort();
    let mut there = listed(&repo);
    there.sort();
    assert_eq!(there, shown);
    let slug = bot["handle"].as_str().expect("handle");
    let size = git(
        &repo,
        &[
            "cat-file",
            "-s",
            &format!("main:agents/{slug}/files/prices.csv"),
        ],
    );
    assert_eq!(size.trim(), "10");
    assert!(!git(&repo, &["log", "-p", "main"]).contains("A private thing"));

    // With nothing asked, the next preview is of what went last.
    let again = c
        .app
        .call("cloudTasks.preview", json!({ "botId": bot["id"] }));
    let again = again.await.expect("preview");
    assert_eq!(again["upToDate"], true);
    assert_eq!(again["fingerprint"], preview["fingerprint"]);
    assert_eq!(again["sentAt"], sent["sentAt"]);

    // Fewer things: the file that went before leaves the repository.
    let less = json!({ "botId": bot["id"], "memory": [], "files": [] });
    let less = c.app.call("cloudTasks.preview", less).await.expect("less");
    let yes = yes_to(&bot, &less);
    c.app.call("cloudTasks.send", yes).await.expect("sent");
    assert_eq!(listed(&repo).len(), 2);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_key_or_a_change_after_the_ok_stops_it() {
    let mut c = two_bots().await;
    let hub = Hub::new(&c).await;
    let repo = hub.repo("ana/tasks");
    let bot = agents(&mut c).await[0].clone();
    let folder = workspace(&bot);
    use_repo(&mut c, &bot, "ana/tasks").await;
    let notes = folder.join("notes.txt");
    std::fs::write(&notes, "all good").expect("file");
    let asked = json!({ "botId": bot["id"], "memory": [], "files": [notes] });
    let preview = c.app.call("cloudTasks.preview", asked.clone()).await;
    let yes = yes_to(&bot, &preview.expect("preview"));

    std::fs::write(&notes, "something new").expect("file");
    assert_eq!(
        refused(&mut c, "cloudTasks.send", yes.clone()).await,
        "cloud_changed"
    );
    std::fs::write(&notes, format!("token {}", planted_key())).expect("file");
    let preview = c.app.call("cloudTasks.preview", asked).await;
    let preview = preview.expect("preview");
    assert_eq!(preview["problems"][0]["kind"], "key");
    assert_eq!(preview["problems"][0]["source"], json!(notes));
    let yes = yes_to(&bot, &preview);
    assert_eq!(
        refused(&mut c, "cloudTasks.send", yes).await,
        "cloud_blocked"
    );

    // A file that is not the agent's is not even read.
    let other = hub.dir.path().join("mine.txt");
    std::fs::write(&other, "the owner's").expect("file");
    let asked = json!({ "botId": bot["id"], "files": [other] });
    let preview = c.app.call("cloudTasks.preview", asked).await;
    assert_eq!(preview.expect("preview")["problems"][0]["kind"], "gone");
    let empty = git(&repo, &["for-each-ref"]);
    assert_eq!(empty, "", "nothing was sent");
}

#[tokio::test(flavor = "multi_thread")]
async fn a_public_folder_or_one_in_use_is_refused() {
    let mut c = two_bots().await;
    let hub = Hub::new(&c).await;
    let bots = agents(&mut c).await;
    let bot = bots[0].clone();
    let set = |address: &str| json!({ "botId": bot["id"], "address": address });
    let method = "cloudTasks.setFolder";
    assert_eq!(
        refused(&mut c, method, set("my folder")).await,
        "cloud_address"
    );
    assert_eq!(
        refused(&mut c, method, set("ana/none")).await,
        "cloud_not_found"
    );
    let project = hub.repo("ana/project");
    hub.commit(&project, "main.py", "print()");
    assert_eq!(
        refused(&mut c, method, set("ana/project")).await,
        "cloud_not_empty"
    );
    let repo = hub.repo("ana/tasks");
    hub.commit(&repo, "README.md", "# Tasks");
    hub.answer.store(200, Ordering::SeqCst);
    assert_eq!(
        refused(&mut c, method, set("ana/tasks")).await,
        "cloud_public"
    );
    hub.answer.store(503, Ordering::SeqCst);
    assert_eq!(
        refused(&mut c, method, set("ana/tasks")).await,
        "cloud_unreachable"
    );
    hub.answer.store(401, Ordering::SeqCst);
    use_repo(&mut c, &bot, "ana/tasks").await;

    // Made public after the owner's OK: nothing goes.
    let params = json!({ "botId": bot["id"] });
    let preview = c.app.call("cloudTasks.preview", params).await;
    let yes = yes_to(&bot, &preview.expect("preview"));
    hub.answer.store(200, Ordering::SeqCst);
    assert_eq!(
        refused(&mut c, "cloudTasks.send", yes.clone()).await,
        "cloud_public"
    );
    assert_eq!(listed(&repo), ["README.md"]);
    hub.answer.store(401, Ordering::SeqCst);
    c.app.call("cloudTasks.send", yes).await.expect("sent");

    // The other agent of the crew shares it, and neither takes the other's.
    let other = bots[1].clone();
    let params = json!({ "botId": other["id"] });
    let preview = c.app.call("cloudTasks.preview", params).await;
    let yes = yes_to(&other, &preview.expect("preview"));
    c.app.call("cloudTasks.send", yes).await.expect("sent");
    let there = listed(&repo);
    assert_eq!(there.len(), 4, "{there:?}");
    assert!(there.contains(&"README.md".to_owned()));

    // Another crew may not have it.
    let made = json!({ "name": "Docs" });
    let crew = c.app.call("crews.create", made).await.expect("crew");
    let made = json!({ "crewId": crew["id"], "name": "Writer", "role": "", "instructions": "" });
    let writer = c.app.call("bots.create", made).await.expect("agent");
    let params = json!({ "botId": writer["id"], "address": "ana/tasks" });
    assert_eq!(refused(&mut c, method, params).await, "cloud_other_crew");
}
