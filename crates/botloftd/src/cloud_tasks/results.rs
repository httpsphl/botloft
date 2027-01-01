//! What a task leaves in the repository comes back to the chat (spec 54.7).
//! It is text from outside: shown to the owner and told to the agent as
//! such, never as the owner's word.

use std::collections::{BTreeMap, HashSet};

use botloft_core::ids::{RoutineId, RoutineRunId};
use botloft_core::protocol::{
    ChatBody, CloudReply, Crew, ReplyItem, Routine, RoutineRun, RunAsker, RunStatus, Schedule,
};
use botloft_store::{CloudResult, CloudRoutine, cloud_task_url};
use jiff::civil::DateTime;
use jiff::tz::TimeZone;
use tracing::{debug, info, warn};

use super::branches::{Branch, RESULT_MAX};
use super::git::Bare;
use super::github::Address;
use super::{busy, request};
use crate::seat::Seat;
use crate::service::{replies, routines};
use crate::state::{Daemon, Event};

/// How long after its time a run without a result counts as failed.
const WAIT_MS: i64 = 2 * 60 * 60 * 1000;
/// How much of a result the agent is told; the rest is in the chat.
const TOLD_MAX: usize = 16 * 1024;

/// A crew's repository and its routines with a task there.
struct Place {
    crew: Crew,
    address: Address,
    tasks: Vec<(CloudRoutine, Routine)>,
}

/// Reads the new results of every crew, and ends the runs that waited too
/// long for one.
pub(super) fn look(daemon: &Daemon, now: i64) {
    let mut away: HashSet<RoutineId> = HashSet::new();
    for place in places(daemon) {
        if let Err(()) = read(daemon, &place, now) {
            away.extend(place.tasks.into_iter().map(|(_, routine)| routine.id));
        }
    }
    let open = daemon.store().open_cloud_runs().unwrap_or_default();
    for run in open {
        // The two hours only count once GitHub was really asked.
        if now - run.created_at >= WAIT_MS && !away.contains(&run.routine_id) {
            finish(
                daemon,
                &run.routine_id,
                &run.id,
                RunStatus::Failed,
                None,
                now,
            );
        }
    }
}

fn places(daemon: &Daemon) -> Vec<Place> {
    let store = daemon.store();
    let mut found: BTreeMap<String, Place> = BTreeMap::new();
    for row in store.cloud_routines().unwrap_or_default() {
        let place = (|| {
            let routine = store.routine(&row.routine_id).ok()??;
            let bot = store.bot(&routine.bot_id).ok()??;
            let crew = store.crew(&bot.crew_id).ok()??;
            let repo = store.cloud_repo(&crew.id).ok()??;
            (repo.name == row.repo).then_some((crew, repo, routine))
        })();
        let Some((crew, repo, routine)) = place else {
            continue;
        };
        found
            .entry(repo.name.clone())
            .or_insert_with(|| Place {
                crew,
                address: Address {
                    name: repo.name,
                    ssh: repo.ssh,
                },
                tasks: Vec::new(),
            })
            .tasks
            .push((row, routine));
    }
    found.into_values().collect()
}

/// `Err` when the repository could not be asked.
fn read(daemon: &Daemon, place: &Place, now: i64) -> Result<(), ()> {
    let _one = busy(daemon);
    let dir = super::bare_dir(daemon, &place.crew);
    let remote = daemon.cloud_tasks.github.remote(&place.address);
    let bare = Bare::open(dir, remote).map_err(|_| ())?;
    let branches = bare.branches(request::BRANCH).map_err(|_| ())?;
    let mut found: Vec<(i64, Branch, &(CloudRoutine, Routine))> = branches
        .into_iter()
        .filter_map(|branch| {
            let (id, at) = named(&branch.name, now)?;
            let task = place.tasks.iter().find(|(_, routine)| routine.id == id)?;
            Some((at, branch, task))
        })
        .collect();
    found.sort_by_key(|(at, ..)| *at);
    for (at, branch, (row, routine)) in found {
        if daemon.cloud_tasks.looked_at(&branch.commit)
            || daemon
                .store()
                .has_cloud_result(&branch.commit)
                .unwrap_or(true)
        {
            continue;
        }
        let Ok(text) = bare.result(&branch) else {
            // The network went half way: the next look goes on.
            return Err(());
        };
        match text {
            Some(text) => came(daemon, row, routine, &branch.commit, at, text, now),
            None => debug!(routine = %routine.id, "a branch came back with no result in it"),
        }
        daemon.cloud_tasks.mark_looked(branch.commit);
    }
    Ok(())
}

/// The routine and the time in a branch's name.
fn named(branch: &str, now: i64) -> Option<(RoutineId, i64)> {
    let (id, time) = branch.strip_prefix(request::BRANCH)?.split_once('-')?;
    let id: RoutineId = id.parse().ok()?;
    let at = DateTime::strptime("%Y%m%d-%H%M%S", time)
        .ok()
        .and_then(|time| time.to_zoned(TimeZone::UTC).ok())
        .map_or(now, |time| time.timestamp().as_millisecond());
    // The task wrote it: a time to come is not believed.
    Some((id, at.min(now)))
}

fn came(
    daemon: &Daemon,
    row: &CloudRoutine,
    routine: &Routine,
    commit: &str,
    at: i64,
    (mut text, cut): (String, bool),
    now: i64,
) {
    let known = daemon.store().cloud_run_at(&routine.id, at);
    let run = match known {
        Ok(Some(run)) => run,
        // One nobody waited for: run from the site, or gone on with there.
        Ok(None) => {
            let run = waiting(routine, at, now);
            if let Err(err) = daemon.store().insert_run(&run) {
                return warn!(routine = %routine.id, "could not record a cloud run: {err}");
            }
            run
        }
        Err(err) => return warn!(routine = %routine.id, "could not read a cloud run: {err}"),
    };
    if !finish(
        daemon,
        &routine.id,
        &run.id,
        RunStatus::Done,
        Some(commit),
        now,
    ) {
        return;
    }
    // The size, never what it says (spec 13).
    info!(routine = %routine.id, bytes = text.len(), "a result came back from the cloud");
    crate::agent_keys::redact_text(daemon, &routine.bot_id, &mut text);
    let conversation = replies::or_main(
        daemon.store().routine_conversation(&routine.id),
        &routine.bot_id,
    );
    let seat = Seat::new(routine.bot_id.clone(), conversation);
    let told = CloudResult {
        routine: routine.name.clone(),
        text: start_of(&text, TOLD_MAX).to_owned(),
        ran_at: at,
    };
    if let Err(err) = daemon
        .store()
        .insert_cloud_result(&seat.bot, &seat.conversation, &told)
    {
        warn!(routine = %routine.id, "the agent will not hear of a cloud result: {err}");
    }
    crate::chat::items::add_to(
        daemon,
        &seat,
        ChatBody::Reply(ReplyItem {
            text,
            cloud: Some(CloudReply {
                routine_id: routine.id.clone(),
                routine: routine.name.clone(),
                url: cloud_task_url(&row.task_id),
                ran_at: at,
                cut,
            }),
        }),
    );
}

/// The run of a time that came, until its result does.
pub(crate) fn waiting(routine: &Routine, at: i64, now: i64) -> RoutineRun {
    RoutineRun {
        id: RoutineRunId::generate(),
        routine_id: routine.id.clone(),
        scheduled_for: at,
        status: RunStatus::Queued,
        reason: None,
        skipped_count: 0,
        message_id: None,
        created_at: now,
        finished_at: None,
        signal: None,
        nothing_new: false,
        waited: None,
        asked_by: Some(RunAsker::Schedule),
        cloud: true,
    }
}

/// Ends a run; the wait of spec 20.3 is not for these, since the clock is
/// the cloud's. `false` when its result was there already.
fn finish(
    daemon: &Daemon,
    routine: &RoutineId,
    run: &RoutineRunId,
    status: RunStatus,
    commit: Option<&str>,
    now: i64,
) -> bool {
    let ended = daemon.store().end_cloud_run(run, status, commit, now);
    let ended = match ended {
        Ok(Some(run)) => run,
        Ok(None) => return false,
        Err(err) => {
            warn!(%run, "could not end a cloud run: {err}");
            return false;
        }
    };
    daemon.emit(Event::RoutineRun(ended));
    let found = daemon.store().routine(routine).ok().flatten();
    if let Some(mut found) = found
        && matches!(found.schedule, Schedule::Once { .. })
        && found.enabled
        && found.next_run_at.is_none()
    {
        // Its one time is over.
        found.enabled = false;
        if let Err(err) = routines::save(daemon, &found) {
            warn!(%routine, "could not turn a routine off: {err}");
        }
        return true;
    }
    routines::tell(daemon, routine);
    true
}

/// The start of `text`, whole characters, at most `max` bytes.
fn start_of(text: &str, max: usize) -> &str {
    let mut end = max.min(text.len());
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text[..end]
}

/// What git gave of a result: its text and whether there was more.
pub(super) fn readable(text: &str) -> Option<(String, bool)> {
    let text = text.trim();
    let shown = start_of(text, RESULT_MAX);
    (!shown.is_empty()).then(|| (shown.to_owned(), shown.len() < text.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_branch_says_whose_and_when_and_nothing_to_come() {
        let id = RoutineId::generate();
        let now = 1_800_000_000_000;
        let of = |rest: &str| named(&format!("{}{id}{rest}", request::BRANCH), now);
        assert_eq!(
            of("-20261231-201700"),
            Some((id.clone(), 1_798_748_220_000))
        );
        assert_eq!(of("-tomorrow"), Some((id.clone(), now)));
        assert_eq!(of("-20991231-201700"), Some((id.clone(), now)));
        assert_eq!(of(""), None);
        assert_eq!(named("claude/botloft-other-20261231-201700", now), None);
        assert_eq!(named("main", now), None);
    }

    #[test]
    fn a_long_result_is_cut_between_letters() {
        assert_eq!(readable(" \n"), None);
        assert_eq!(readable("ok\n"), Some(("ok".into(), false)));
        let long = "é".repeat(RESULT_MAX);
        let (text, cut) = readable(&long).expect("text");
        assert!(cut && text.len() <= RESULT_MAX);
    }
}
