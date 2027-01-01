//! Routines in Claude's own cloud (spec 54). Here, the private GitHub
//! repository a crew's tasks work in and the copy of an agent that goes
//! there (54.5): nothing is sent without the owner's OK to exactly that
//! copy, nor to a repository anyone can see. Beside it, the tasks
//! themselves (`place`, `keeper`) and what comes back (`results`).

mod branches;
mod check;
mod claude;
mod copy;
pub mod gate;
mod git;
mod github;
pub mod keeper;
pub mod place;
mod request;
pub(crate) mod results;
mod words;

use std::collections::HashSet;
use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, BotIdParams, Crew, SetTaskFolderParams, TaskCopyParams, TaskCopyPreview, TaskFile,
    TaskFileKind, TaskFolder, TaskFolderState, TaskSendParams, TaskSent,
};
use botloft_store::{BotRecord, CloudCopy, CloudRepo, StoreError};
use tokio::sync::Notify;
use tracing::info;

pub use check::check;
pub use claude::Runner;
pub use github::Github;

use crate::service::{ApiError, ApiResult, bots};
use crate::state::Daemon;
use copy::TaskCopy;
use git::{Bare, Fail, Head};
use github::{Address, Seen};

/// What a repository may have before Botloft uses it, as GitHub makes them.
const HARMLESS: [&str; 5] = ["readme", "readme.md", "license", "license.md", ".gitignore"];

#[derive(Default)]
pub struct CloudTasks {
    pub github: Github,
    /// Who answers for the owner while a task is made or changed.
    pub gate: gate::Gate,
    /// One at a time talks to a repository.
    busy: Mutex<()>,
    /// One at a time changes a task; taken before `busy`, never after.
    turn: Mutex<()>,
    /// Another Claude Code, for tests.
    runner: Mutex<Option<Arc<dyn Runner>>>,
    wake: Notify,
    looks: Mutex<Looks>,
}

/// What the looks for results remember.
#[derive(Default)]
struct Looks {
    last: Option<i64>,
    /// Commits read already, with or without a result.
    seen: HashSet<String>,
}

impl CloudTasks {
    /// Tests: `runner` stands in for the owner's Claude Code.
    pub fn stand_in(&self, runner: Arc<dyn Runner>) {
        *lock(&self.runner) = Some(runner);
    }

    fn runner(&self) -> Arc<dyn Runner> {
        lock(&self.runner)
            .clone()
            .unwrap_or_else(|| Arc::new(claude::ClaudeCode))
    }

    /// Something that decides whether a task is on may have changed.
    pub fn wake(&self) {
        self.wake.notify_one();
    }

    async fn woken(&self) {
        self.wake.notified().await;
    }

    /// Whether it is time to look for results again, which it then counts
    /// from now.
    fn look_due(&self, now: i64, every: i64) -> bool {
        let mut looks = lock(&self.looks);
        let due = looks
            .last
            .is_none_or(|last| !(0..every).contains(&(now - last)));
        if due {
            looks.last = Some(now);
        }
        due
    }

    fn looked_at(&self, commit: &str) -> bool {
        lock(&self.looks).seen.contains(commit)
    }

    fn mark_looked(&self, commit: String) {
        lock(&self.looks).seen.insert(commit);
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn turn(daemon: &Daemon) -> MutexGuard<'_, ()> {
    lock(&daemon.cloud_tasks.turn)
}

/// `cloudTasks.folder`: the crew's repository, if it has one.
pub fn folder(daemon: &Daemon, params: BotIdParams) -> ApiResult<TaskFolderState> {
    let store = daemon.store();
    let (crew, _) = bots::active(&store, &params.bot_id)?;
    let repo = store.cloud_repo(&crew.id)?;
    Ok(TaskFolderState {
        folder: repo.as_ref().map(shown),
    })
}

/// `cloudTasks.setFolder`: takes a repository for the crew, once it is
/// private, reached, and empty or the crew's own already.
pub fn set_folder(daemon: &Daemon, params: SetTaskFolderParams) -> ApiResult<TaskFolderState> {
    let (crew, _) = agent(daemon, &params.bot_id)?;
    let address = github::parse(&params.address).ok_or_else(|| {
        rule(
            "cloud_address",
            "that is not the address of a GitHub folder",
        )
    })?;
    let _one = busy(daemon);
    private(daemon, &address.name)?;
    let (bare, head) = reach(daemon, &crew, &address)?;
    ours(&bare, &head, &crew)?;
    let repo = CloudRepo {
        crew_id: crew.id.clone(),
        name: address.name,
        ssh: address.ssh,
        created_at: daemon.clock.now_ms(),
    };
    daemon
        .store()
        .set_cloud_repo(&repo)
        .map_err(|err| match err {
            StoreError::Duplicate(_) => other_crew(),
            other => other.into(),
        })?;
    info!(crew = %crew.id, "a crew has a repository for its cloud tasks");
    daemon.cloud_tasks.wake();
    Ok(TaskFolderState {
        folder: Some(shown(&repo)),
    })
}

/// `cloudTasks.preview`: everything that would be sent now, and why it could
/// not be. Sends nothing and asks GitHub nothing.
pub fn preview(daemon: &Daemon, params: TaskCopyParams) -> ApiResult<TaskCopyPreview> {
    let (crew, bot) = agent(daemon, &params.bot_id)?;
    let (repo, last) = {
        let store = daemon.store();
        (store.cloud_repo(&crew.id)?, store.cloud_copy(&bot.id)?)
    };
    let name = repo.as_ref().map(|repo| repo.name.as_str());
    let (last_memory, last_files) = last
        .as_ref()
        .map(|last| (last.memory.clone(), last.files.clone()))
        .unwrap_or_default();
    let memory = params.memory.unwrap_or(last_memory);
    let files = params.files.unwrap_or(last_files);
    let copy = make(daemon, &crew, &bot, &memory, &files)?;
    let fingerprint = copy.fingerprint(name.unwrap_or_default());
    // One sent to a repository the agent no longer uses is no copy.
    let last = last.filter(|last| Some(last.repo.as_str()) == name);
    Ok(TaskCopyPreview {
        folder: repo.as_ref().map(shown),
        up_to_date: last
            .as_ref()
            .is_some_and(|last| last.fingerprint == fingerprint),
        sent_at: last.map(|last| last.sent_at),
        files: copy.pieces.iter().map(described).collect(),
        problems: copy.problems,
        memory: copy.memory,
        fingerprint,
    })
}

/// `cloudTasks.send`: sends the copy the owner saw. Anything different by
/// now, or a repository that became public, stops it.
pub fn send(daemon: &Daemon, params: TaskSendParams) -> ApiResult<TaskSent> {
    let (crew, bot) = agent(daemon, &params.bot_id)?;
    let _one = busy(daemon);
    let (repo, agents) = {
        let store = daemon.store();
        let repo = store
            .cloud_repo(&crew.id)?
            .ok_or_else(|| rule("cloud_no_folder", "the crew has no GitHub folder yet"))?;
        let agents = store.bots(Some(&crew.id), false)?;
        (repo, agents)
    };
    let copy = make(daemon, &crew, &bot, &params.memory, &params.files)?;
    if !copy.problems.is_empty() {
        return Err(rule("cloud_blocked", "something chosen cannot be sent"));
    }
    let fingerprint = copy.fingerprint(&repo.name);
    if fingerprint != params.fingerprint {
        return Err(rule(
            "cloud_changed",
            "what would be sent changed since the owner saw it",
        ));
    }
    private(daemon, &repo.name)?;
    let address = Address {
        name: repo.name.clone(),
        ssh: repo.ssh,
    };
    let (bare, head) = reach(daemon, &crew, &address)?;
    ours(&bare, &head, &crew)?;
    let slugs: Vec<String> = agents.into_iter().map(|bot| bot.slug).collect();
    let commit = bare
        .send(&head, &bot.slug, &slugs, &copy.pieces)
        .map_err(failed)?;
    let sent_at = daemon.clock.now_ms();
    let files = copy.pieces.iter().filter_map(|piece| piece.source.clone());
    daemon.store().set_cloud_copy(&CloudCopy {
        bot_id: bot.id.clone(),
        repo: repo.name.clone(),
        files: files.collect(),
        memory: copy.memory,
        fingerprint,
        commit: commit.clone(),
        sent_at,
    })?;
    // How much, never what nor where.
    info!(bot = %bot.id, files = copy.pieces.len(), "an agent's copy was sent for its cloud tasks");
    Ok(TaskSent {
        folder: shown(&repo),
        commit,
        sent_at,
    })
}

/// An agent whose routines can run there: on Claude Code, on a computer. On
/// a server the routines run with the computer off already (spec 42).
fn agent(daemon: &Daemon, bot: &BotId) -> ApiResult<(Crew, BotRecord)> {
    let (crew, bot) = bots::active(&daemon.store(), bot)?;
    if daemon.server {
        return Err(rule("cloud_on_server", "Botloft runs on a server already"));
    }
    if bot.agent != AgentKind::Claude {
        return Err(rule("cloud_engine", "only an agent on Claude Code can"));
    }
    Ok((crew, bot))
}

fn make(
    daemon: &Daemon,
    crew: &Crew,
    bot: &BotRecord,
    memory: &[String],
    files: &[String],
) -> ApiResult<TaskCopy> {
    let known: Vec<String> = if memory.is_empty() {
        Vec::new()
    } else {
        let bot_id = bot.id.clone();
        let notes = crate::memory_notes::notes(daemon, BotIdParams { bot_id })?;
        notes.notes.into_iter().map(|note| note.line).collect()
    };
    Ok(copy::make(daemon, &crew.id, bot, &known, memory, files))
}

/// Refuses a repository anyone can see, and one GitHub says nothing of.
fn private(daemon: &Daemon, name: &str) -> ApiResult<()> {
    match wait(daemon.cloud_tasks.github.seen(name)) {
        Seen::WithAccount => Ok(()),
        Seen::ByAnyone => Err(rule("cloud_public", "anyone can see that GitHub folder")),
        Seen::Unknown => Err(failed(Fail::Other)),
    }
}

/// Git's own store of the crew's repository.
fn bare_dir(daemon: &Daemon, crew: &Crew) -> PathBuf {
    daemon.paths.home.join("cloud-tasks").join(crew.id.as_str())
}

fn reach(daemon: &Daemon, crew: &Crew, address: &Address) -> ApiResult<(Bare, Head)> {
    let dir = bare_dir(daemon, crew);
    let remote = daemon.cloud_tasks.github.remote(address);
    let bare = Bare::open(dir, remote).map_err(failed)?;
    let head = bare.fetch().map_err(failed)?;
    Ok((bare, head))
}

/// Checks that the repository is this crew's, or has nothing to lose.
fn ours(bare: &Bare, head: &Head, crew: &Crew) -> ApiResult<()> {
    let Some(commit) = &head.commit else {
        return Ok(());
    };
    match bare.rules(commit).as_deref().and_then(words::crew_of) {
        Some(owner) if owner == crew.id.as_str() => return Ok(()),
        Some(_) => return Err(other_crew()),
        None => {}
    }
    let top = bare.top(commit).map_err(failed)?;
    if top
        .iter()
        .all(|name| HARMLESS.contains(&name.to_lowercase().as_str()))
    {
        return Ok(());
    }
    Err(rule(
        "cloud_not_empty",
        "that GitHub folder has other things in it",
    ))
}

fn other_crew() -> ApiError {
    rule("cloud_other_crew", "another crew uses that GitHub folder")
}

fn failed(fail: Fail) -> ApiError {
    match fail {
        Fail::NoGit => rule("cloud_no_git", "git is not on this computer"),
        Fail::SignIn => rule("cloud_sign_in", "git is not signed in to GitHub"),
        Fail::NotFound => rule("cloud_not_found", "GitHub does not show that folder"),
        Fail::ReadOnly => rule(
            "cloud_read_only",
            "GitHub does not let the owner write there",
        ),
        Fail::Moved => rule("cloud_moved", "the GitHub folder changed meanwhile"),
        Fail::Other => rule("cloud_unreachable", "GitHub could not be reached"),
    }
}

fn rule(reason: &'static str, message: &str) -> ApiError {
    ApiError::Rule {
        reason,
        message: message.to_owned(),
    }
}

fn shown(repo: &CloudRepo) -> TaskFolder {
    TaskFolder {
        name: repo.name.clone(),
        url: github::page(&repo.name),
    }
}

fn described(piece: &copy::Piece) -> TaskFile {
    TaskFile {
        path: piece.path.clone(),
        kind: piece.kind,
        size: piece.bytes.len() as u64,
        text: (piece.kind != TaskFileKind::File)
            .then(|| String::from_utf8_lossy(&piece.bytes).into_owned()),
        source: piece.source.clone(),
    }
}

fn busy(daemon: &Daemon) -> MutexGuard<'_, ()> {
    lock(&daemon.cloud_tasks.busy)
}

fn wait<T>(work: impl Future<Output = T>) -> T {
    tokio::runtime::Handle::current().block_on(work)
}
