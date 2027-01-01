//! A folder of bare repositories and a small web server that stand in for
//! GitHub (spec 54.5).

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::sync::atomic::{AtomicU16, Ordering};

use axum::Router;
use axum::http::StatusCode;

use super::bots::Crew;

pub struct Hub {
    pub dir: tempfile::TempDir,
    /// What the web answers to someone with no account.
    pub answer: Arc<AtomicU16>,
}

impl Hub {
    pub async fn new(c: &Crew) -> Self {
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

    pub fn repo(&self, name: &str) -> PathBuf {
        let path = self.dir.path().join(format!("{name}.git"));
        std::fs::create_dir_all(&path).expect("folder");
        git(&path, &["init", "-q", "--bare", "-b", "main"]);
        path
    }

    /// A commit someone else made in the repository.
    pub fn commit(&self, repo: &Path, file: &str, text: &str) {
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

pub fn git(dir: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .args(["-c", "user.name=Test", "-c", "user.email=test@example.com"])
        .args(args)
        .current_dir(dir)
        .output()
        .expect("git runs");
    assert!(output.status.success(), "git {args:?}");
    String::from_utf8_lossy(&output.stdout).into_owned()
}
