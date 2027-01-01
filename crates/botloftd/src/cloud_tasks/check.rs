//! What keeps a routine from going to Claude's cloud (spec 54.4).

use botloft_core::protocol::{
    AgentKind, CLOUD_PROMPT_MAX_CHARS, CloudBlock, CloudCheck, CloudCheckParams, Routine, Schedule,
};

use super::{copy, request, rule};
use crate::routines::schedule::Plan;
use crate::service::{ApiResult, bots, chief_summary};
use crate::state::Daemon;

/// Closest two runs may be there, as the server wants it.
const SPACING_MS: i64 = 60 * 60 * 1000;

/// `routines.cloudCheck`: for a routine still being written too.
pub fn check(daemon: &Daemon, params: CloudCheckParams) -> ApiResult<CloudCheck> {
    let now = daemon.clock.now_ms();
    let clock = request::cron_of(&params.schedule, &params.timezone, now)
        .map_or_else(|| params.schedule.clone(), |expr| Schedule::Cron { expr });
    Ok(CloudCheck {
        blocks: blocks(daemon, &params)?,
        next_run_at: Plan::new(&clock, &params.timezone)
            .ok()
            .and_then(|plan| plan.next_after(now, now)),
    })
}

/// Refuses a routine that cannot go, by the first thing in its way.
pub(super) fn allowed(daemon: &Daemon, routine: &Routine) -> ApiResult<()> {
    let params = CloudCheckParams {
        bot_id: routine.bot_id.clone(),
        schedule: routine.schedule.clone(),
        timezone: routine.timezone.clone(),
        prompt: routine.prompt.clone(),
        routine_id: Some(routine.id.clone()),
    };
    match blocks(daemon, &params)?.first() {
        None => Ok(()),
        Some(block) => Err(rule(reason(*block), "this routine cannot run in the cloud")),
    }
}

fn reason(block: CloudBlock) -> &'static str {
    match block {
        CloudBlock::Server => "cloud_on_server",
        CloudBlock::Engine => "cloud_engine",
        CloudBlock::Version => "cloud_version",
        CloudBlock::SignIn => "cloud_claude_sign_in",
        CloudBlock::ScheduleKind => "cloud_schedule_kind",
        CloudBlock::Tools => "cloud_tools",
        CloudBlock::TooOften => "cloud_too_often",
        CloudBlock::IntervalUneven => "cloud_interval_uneven",
        CloudBlock::TooLong => "cloud_too_long",
        CloudBlock::Environment => "cloud_environment",
        CloudBlock::Github => "cloud_no_folder",
    }
}

fn blocks(daemon: &Daemon, params: &CloudCheckParams) -> ApiResult<Vec<CloudBlock>> {
    let (folder, engine, tools) = {
        let store = daemon.store();
        let (crew, bot) = bots::active(&store, &params.bot_id)?;
        let tools = match &params.routine_id {
            Some(id) => {
                store.tracker_of_routine(id)?.is_some() || store.news_feed_of_routine(id)?.is_some()
            }
            None => false,
        };
        (store.cloud_repo(&crew.id)?.is_some(), bot.agent, tools)
    };
    if daemon.server {
        return Ok(vec![CloudBlock::Server]);
    }
    if engine != AgentKind::Claude {
        return Ok(vec![CloudBlock::Engine]);
    }
    let mut found = Vec::new();
    found.extend(schedule(daemon, params));
    if tools || chief_summary::asks_for_it(&params.prompt) {
        found.push(CloudBlock::Tools);
    }
    if params.prompt.chars().count() > CLOUD_PROMPT_MAX_CHARS {
        found.push(CloudBlock::TooLong);
    }
    let runner = daemon.cloud_tasks.runner();
    found.extend(runner.missing(daemon));
    if runner.environment(daemon).is_none() {
        found.push(CloudBlock::Environment);
    }
    if !folder {
        found.push(CloudBlock::Github);
    }
    Ok(found)
}

fn schedule(daemon: &Daemon, params: &CloudCheckParams) -> Option<CloudBlock> {
    match &params.schedule {
        Schedule::Signal { .. } | Schedule::Manual | Schedule::Wait { .. } => {
            return Some(CloudBlock::ScheduleKind);
        }
        // An agent's own way back to work it has open here.
        Schedule::Once { reminder, .. } => {
            return (*reminder == Some(true)).then_some(CloudBlock::ScheduleKind);
        }
        Schedule::Interval { minutes } if *minutes < 60 => return Some(CloudBlock::TooOften),
        Schedule::Interval { minutes } if !request::divides_the_day(*minutes) => {
            return Some(CloudBlock::IntervalUneven);
        }
        Schedule::Interval { .. } => return None,
        Schedule::Weekly { .. } | Schedule::Cron { .. } => {}
    }
    // One that does not work is for `routines.create` to refuse.
    let plan = Plan::new(&params.schedule, &params.timezone).ok()?;
    let gap = plan.shortest_gap(daemon.clock.now_ms())?;
    (gap < SPACING_MS).then_some(CloudBlock::TooOften)
}

/// The cloud environment the owner chose in Claude Code.
pub(super) fn environment(daemon: &Daemon) -> Option<String> {
    daemon.cloud_tasks.runner().environment(daemon)
}

/// The request leaves the computer too: no key may be in it (spec 54.5).
pub(super) fn no_key(daemon: &Daemon, prompt: &str) -> ApiResult<()> {
    if copy::text_holds_key(daemon, prompt) {
        return Err(rule("cloud_key", "the routine's request has a key in it"));
    }
    Ok(())
}
