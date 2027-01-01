//! Where a routine runs (spec 54.6): going to Claude's cloud, coming back,
//! and the owner's changes while it is there. A change counts in the app
//! only once the server at claude.ai has it.

use botloft_core::ids::RoutineId;
use botloft_core::protocol::{
    CloudProblem, Routine, RoutineIdParams, RoutinePlace, RoutinesSetEnabledParams,
    RoutinesSetPlaceParams, RoutinesUpdateParams, Schedule,
};
use botloft_store::CloudRoutine;
use serde_json::Value;

use super::check::{self, allowed};
use super::claude::{Outcome, ask};
use super::request::{self, Task, When};
use super::{github, rule, turn};
use crate::routines::schedule::Plan;
use crate::service::{ApiError, ApiResult, bots, routines};
use crate::state::Daemon;

/// The routine's task, while it runs in the cloud.
pub fn task_of(daemon: &Daemon, id: &RoutineId) -> Option<CloudRoutine> {
    let task = daemon.store().cloud_routine(id).ok().flatten()?;
    (!task.away).then_some(task)
}

/// `routines.setPlace`.
pub fn set_place(daemon: &Daemon, params: RoutinesSetPlaceParams) -> ApiResult<Routine> {
    let _turn = turn(daemon);
    match params.place {
        RoutinePlace::ClaudeCloud => go(daemon, &params.routine_id),
        RoutinePlace::Computer => come_back(daemon, &params.routine_id),
    }
}

fn go(daemon: &Daemon, id: &RoutineId) -> ApiResult<Routine> {
    let routine = routines::active_one(daemon, id)?;
    let before = daemon.store().cloud_routine(id)?;
    let redo = |task: &CloudRoutine| {
        matches!(
            task.problem,
            Some(CloudProblem::Gone | CloudProblem::Folder)
        )
    };
    if before
        .as_ref()
        .is_some_and(|task| !task.away && !redo(task))
    {
        return Ok(routine);
    }
    allowed(daemon, &routine)?;
    let (task, made) = whole(daemon, &routine, None, wanted_on(daemon, &routine))?;
    let known = before
        .as_ref()
        .filter(|task| task.problem != Some(CloudProblem::Gone));
    let mut outcome = match known {
        Some(known) => ask(daemon, &request::change(&known.task_id, &task)),
        None => ask(daemon, &request::create(&task)),
    };
    // The one of before was deleted on the site: another takes its place.
    if outcome == Outcome::Gone {
        outcome = ask(daemon, &request::create(&task));
    }
    let row = |trigger: &Value, away: bool, live: bool| CloudRoutine {
        routine_id: id.clone(),
        task_id: trigger["id"].as_str().unwrap_or_default().to_owned(),
        repo: made.repo.clone(),
        cron: made.cron.clone(),
        away,
        live,
        problem: None,
        tried_at: 0,
        created_at: daemon.clock.now_ms(),
    };
    match &outcome {
        Outcome::Done(trigger) => {
            daemon
                .store()
                .set_cloud_routine(&row(trigger, false, task.enabled))?;
            retimed(daemon, id)
        }
        Outcome::Other(trigger) => {
            // Not what was asked: it must not run. The keeper goes on when
            // this try fails.
            let strayed = request::switch(trigger["id"].as_str().unwrap_or_default(), false);
            let off = matches!(ask(daemon, &strayed), Outcome::Done(_) | Outcome::Gone);
            daemon
                .store()
                .set_cloud_routine(&row(trigger, true, !off))?;
            Err(refused(&outcome))
        }
        Outcome::Unsure => {
            if let Some(mut known) = before {
                known.live = true;
                known.tried_at = 0;
                daemon.store().set_cloud_routine(&known)?;
            }
            Err(refused(&outcome))
        }
        _ => Err(refused(&outcome)),
    }
}

/// Switches the task off there first: two clocks would run it twice.
fn come_back(daemon: &Daemon, id: &RoutineId) -> ApiResult<Routine> {
    let routine = routines::active_one(daemon, id)?;
    let Some(mut task) = task_of(daemon, id) else {
        return Ok(routine);
    };
    switched_off(daemon, &mut task)?;
    task.away = true;
    task.problem = None;
    daemon.store().set_cloud_routine(&task)?;
    retimed(daemon, id)
}

/// `routines.update` by the owner.
pub fn update(daemon: &Daemon, params: RoutinesUpdateParams) -> ApiResult<Routine> {
    let _turn = turn(daemon);
    let id = params.routine_id.clone();
    let Some(mut task) = task_of(daemon, &id) else {
        return routines::update(daemon, params);
    };
    let before = routines::active_one(daemon, &id)?;
    let (edited, timing) = routines::edited(daemon, params)?;
    let same = before.name == edited.name && before.prompt == edited.prompt && !timing;
    // Nothing there to change: going again makes another (spec 54.6).
    if same || task.problem == Some(CloudProblem::Gone) {
        return routines::save(daemon, &edited);
    }
    allowed(daemon, &edited)?;
    let kept = if timing { None } else { task.cron.clone() };
    let (asked, made) = whole(daemon, &edited, kept, wanted_on(daemon, &edited))?;
    let outcome = ask(daemon, &request::change(&task.task_id, &asked));
    if !matches!(outcome, Outcome::Done(_)) {
        return Err(failed(daemon, task, &outcome)?);
    }
    task.cron = made.cron;
    task.repo = made.repo;
    task.live = asked.enabled;
    task.problem = None;
    daemon.store().set_cloud_routine(&task)?;
    routines::save(daemon, &edited)?;
    retimed(daemon, &id)
}

/// `routines.setEnabled` by the owner.
pub fn set_enabled(daemon: &Daemon, params: RoutinesSetEnabledParams) -> ApiResult<Routine> {
    let _turn = turn(daemon);
    let id = params.routine_id.clone();
    let Some(mut task) = task_of(daemon, &id) else {
        return routines::set_enabled(daemon, params);
    };
    let mut routine = routines::active_one(daemon, &id)?;
    if params.enabled {
        routine.enabled = true;
        allowed(daemon, &routine)?;
        // With its agent paused, it goes on when the agent does.
        if wanted_on(daemon, &routine) {
            let (asked, made) = whole(daemon, &routine, task.cron.clone(), true)?;
            let outcome = ask(daemon, &request::change(&task.task_id, &asked));
            if !matches!(outcome, Outcome::Done(_)) {
                return Err(failed(daemon, task, &outcome)?);
            }
            task.live = true;
            task.cron = made.cron;
            task.repo = made.repo;
            task.problem = None;
            daemon.store().set_cloud_routine(&task)?;
        }
    } else {
        switched_off(daemon, &mut task)?;
        daemon.store().set_cloud_routine(&task)?;
    }
    routines::set_enabled(daemon, params)?;
    retimed(daemon, &id)
}

/// `routines.archive` by the owner. The task stays on the account, off:
/// nothing but the site deletes it.
pub fn archive(daemon: &Daemon, params: RoutineIdParams) -> ApiResult<Routine> {
    let _turn = turn(daemon);
    if let Some(mut task) = task_of(daemon, &params.routine_id) {
        switched_off(daemon, &mut task)?;
        daemon.store().set_cloud_routine(&task)?;
    }
    routines::archive(daemon, params)
}

/// Switches `task` off at the server, unless it is off for sure. The caller
/// saves it.
fn switched_off(daemon: &Daemon, task: &mut CloudRoutine) -> ApiResult<()> {
    if task.live || task.problem == Some(CloudProblem::Switch) {
        let outcome = ask(daemon, &request::switch(&task.task_id, false));
        if !matches!(outcome, Outcome::Done(_) | Outcome::Gone) {
            return Err(failed(daemon, task.clone(), &outcome)?);
        }
        if outcome == Outcome::Gone {
            task.problem = Some(CloudProblem::Gone);
        }
    }
    task.live = false;
    if task.problem == Some(CloudProblem::Switch) {
        task.problem = None;
    }
    Ok(())
}

/// A change did not take. What may have been half done is put right by the
/// keeper, from the routine as it is saved.
fn failed(daemon: &Daemon, mut task: CloudRoutine, outcome: &Outcome) -> ApiResult<ApiError> {
    match outcome {
        Outcome::Unsure | Outcome::Other(_) => {
            task.problem = Some(CloudProblem::Switch);
            task.tried_at = 0;
        }
        Outcome::Gone => {
            task.problem = Some(CloudProblem::Gone);
            task.live = false;
        }
        _ => return Ok(refused(outcome)),
    }
    daemon.store().set_cloud_routine(&task)?;
    routines::tell(daemon, &task.routine_id);
    daemon.cloud_tasks.wake();
    Ok(refused(outcome))
}

fn refused(outcome: &Outcome) -> ApiError {
    match outcome {
        Outcome::Refused => rule("cloud_refused", "Claude did not accept the routine"),
        Outcome::NoTool => rule("cloud_no_tool", "this Claude Code cannot make cloud tasks"),
        Outcome::NotSent => rule("cloud_not_sent", "Claude Code did not send the request"),
        Outcome::Unsure => rule(
            "cloud_unsure",
            "the request went and no answer came back: look at the tasks at claude.ai",
        ),
        Outcome::Gone => rule("cloud_gone", "the task is gone from the account"),
        Outcome::Done(_) | Outcome::Other(_) => {
            rule("cloud_mismatch", "Claude made something else than asked")
        }
    }
}

/// What a task was made from, besides the routine.
pub(super) struct Made {
    pub repo: String,
    pub cron: Option<String>,
}

/// The whole task of `routine` as it is now. An interval keeps the cron it
/// counts by when `kept` has it.
pub(super) fn whole(
    daemon: &Daemon,
    routine: &Routine,
    kept: Option<String>,
    enabled: bool,
) -> ApiResult<(Task, Made)> {
    let (repo, bot) = {
        let store = daemon.store();
        let (crew, bot) = bots::active(&store, &routine.bot_id)?;
        let repo = store
            .cloud_repo(&crew.id)?
            .ok_or_else(|| rule("cloud_no_folder", "the crew has no GitHub folder yet"))?;
        // The owner saw what goes, and it went.
        if store
            .cloud_copy(&bot.id)?
            .is_none_or(|copy| copy.repo != repo.name)
        {
            return Err(rule("cloud_no_copy", "nothing of the agent was sent yet"));
        }
        (repo, bot)
    };
    let environment = check::environment(daemon).ok_or_else(|| {
        rule(
            "cloud_environment",
            "no cloud environment was chosen in Claude Code",
        )
    })?;
    check::no_key(daemon, &routine.prompt)?;
    let now = daemon.clock.now_ms();
    let (when, cron) = if let Schedule::Once { .. } = routine.schedule {
        let at = Plan::new(&routine.schedule, &routine.timezone)
            .ok()
            .and_then(|plan| plan.next_after(now, now))
            .ok_or_else(|| rule("once_past", "that time has already passed"))?;
        (When::Once(at), None)
    } else {
        let cron = kept
            .or_else(|| request::cron_of(&routine.schedule, &routine.timezone, now))
            .ok_or_else(|| rule("cloud_schedule", "the cloud has no such schedule"))?;
        (When::Cron(cron.clone()), Some(cron))
    };
    let task = Task {
        name: routine.name.clone(),
        when,
        timezone: routine.timezone.clone(),
        text: request::text(&routine.id, &bot, &routine.prompt),
        repo: github::page(&repo.name),
        environment,
        model: crate::claude_models::launch_model(&bot)
            .filter(|model| model.starts_with("claude-"))
            .map(str::to_owned),
        enabled,
    };
    Ok((
        task,
        Made {
            repo: repo.name,
            cron,
        },
    ))
}

/// Whether the routine should run now: on, its agent here and not paused.
pub(super) fn wanted_on(daemon: &Daemon, routine: &Routine) -> bool {
    routine.enabled
        && routine.archived_at.is_none()
        && bots::active(&daemon.store(), &routine.bot_id).is_ok_and(|(crew, bot)| {
            !crew.paused && !bot.paused && bot.agent == botloft_core::protocol::AgentKind::Claude
        })
}

/// The routine's next time, by the clock that runs it now.
pub(super) fn retimed(daemon: &Daemon, id: &RoutineId) -> ApiResult<Routine> {
    let mut routine = routines::active_one(daemon, id)?;
    if routine.enabled {
        let now = daemon.clock.now_ms();
        let clock = crate::routines::clock_of(daemon, &routine);
        routine.next_run_at = Plan::new(&clock, &routine.timezone)
            .ok()
            .and_then(|plan| plan.next_after(now, now));
    }
    routines::save(daemon, &routine)
}
