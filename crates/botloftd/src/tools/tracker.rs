//! `track` and the tools around it (spec 49.4): the main assistant asks to
//! follow something for the owner, who sees the request in its chat, may
//! change it, and allows or declines it; the call waits for that, like
//! `schedule_routine`. A routine does each check, and the run says what it
//! found with `tracker_update`.

use botloft_core::chat::TRACK_TOOL;
use botloft_core::ids::{BotId, TrackerId};
use botloft_core::protocol::{
    PermissionMode, RoutinesCreateParams, Schedule, TRACKER_CHECK_MAX, Tracker, TrackerKind,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::calls::{explain, parse, tool_result};
use super::routine::{owner_zone, system_zone};
use crate::approvals::{self, Answer};
use crate::seat::Seat;
use crate::service::trackers::{self, NewTracker, Report};
use crate::service::{ApiError, ApiResult, bots, main_assistant, routines};
use crate::state::Daemon;

/// The tool's input, and what the owner sends back when they change it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Proposal {
    title: String,
    kind: TrackerKind,
    check: String,
    schedule: Schedule,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    category: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    timezone: Option<String>,
}

impl Proposal {
    fn new_tracker(&self, bot: BotId) -> ApiResult<NewTracker> {
        if self.check.chars().count() > TRACKER_CHECK_MAX {
            return Err(ApiError::validation(format!(
                "check must be at most {TRACKER_CHECK_MAX} characters"
            )));
        }
        Ok(NewTracker {
            kind: self.kind,
            category: self.category.clone(),
            routine: RoutinesCreateParams {
                bot_id: bot,
                name: self.title.clone(),
                prompt: self.check.clone(),
                schedule: self.schedule.clone(),
                timezone: self.timezone.clone().unwrap_or_else(system_zone),
                overlap: None,
                missed: None,
            },
        })
    }
}

/// Makes the tracker; its checks run in the conversation that asked.
fn create(daemon: &Daemon, seat: &Seat, new: NewTracker) -> ApiResult<Tracker> {
    let tracker = trackers::create(daemon, new)?;
    let routine = daemon.store().routine(&tracker.routine_id)?;
    if let Some(routine) = routine {
        crate::service::replies::keep_routine(daemon, seat, &routine);
    }
    Ok(tracker)
}

pub(super) async fn track(daemon: &Daemon, bot: &BotId, generation: u64, args: Value) -> Value {
    tool_result(run(daemon, bot, generation, args).await)
}

async fn run(
    daemon: &Daemon,
    bot: &BotId,
    generation: u64,
    arguments: Value,
) -> Result<Value, String> {
    let mut proposal: Proposal = parse(arguments)?;
    let seat = Seat::new(
        bot.clone(),
        daemon.supervisor.conversation_of(bot, generation),
    );
    // Only the daemon marks a reminder (spec 20.12).
    if let Schedule::Once { reminder, .. } = &mut proposal.schedule {
        *reminder = None;
    }
    let (main, mode) = {
        let store = daemon.store();
        let mode = bots::find(&store, bot).map_err(explain)?.permission_mode;
        let main = main_assistant::is_main(&store, bot).map_err(explain)?;
        (main, mode)
    };
    if !main {
        return Err(
            "only the owner's main assistant follows things for them; for work at set times, \
             use schedule_routine"
                .to_owned(),
        );
    }
    proposal.timezone = Some(proposal.timezone.unwrap_or_else(|| owner_zone(daemon)));
    // Nothing impossible goes to the owner.
    let new = proposal.new_tracker(bot.clone()).map_err(explain)?;
    trackers::check(daemon, &new).map_err(explain)?;

    if mode == PermissionMode::BypassPermissions {
        let tracker = create(daemon, &seat, new).map_err(explain)?;
        return Ok(created_note(
            &tracker,
            &proposal,
            "You bypass permissions, so you follow it without asking the owner.",
        ));
    }

    let input = serde_json::to_value(&proposal).map_err(|err| err.to_string())?;
    match approvals::ask(daemon, bot, generation, TRACK_TOOL, &input, "").await {
        Some(Answer::Allowed { input: None, .. }) => {
            let tracker = create(daemon, &seat, new).map_err(explain)?;
            Ok(created_note(&tracker, &proposal, "The owner approved it."))
        }
        Some(Answer::Allowed {
            input: Some(changed),
            ..
        }) => {
            let changed: Proposal = serde_json::from_str(&changed)
                .map_err(|err| format!("the owner's changes could not be read: {err}"))?;
            let new = changed.new_tracker(bot.clone()).map_err(explain)?;
            let tracker = create(daemon, &seat, new).map_err(explain)?;
            Ok(created_note(
                &tracker,
                &changed,
                "The owner changed it before approving it: read the title, check and schedule \
                 above.",
            ))
        }
        Some(Answer::Denied { note }) => {
            let why = note.map_or_else(String::new, |note| format!(" They said: {note}"));
            Ok(json!({
                "created": false,
                "note": format!(
                    "The owner declined this.{why} Nothing is followed: do not say it is."
                ),
            }))
        }
        Some(Answer::Expired) => Ok(json!({
            "created": false,
            "note": "The owner did not answer in time. Nothing is followed: tell the owner, and \
                ask again later if it still helps.",
        })),
        None => Err("Botloft could not ask the owner.".to_owned()),
    }
}

fn created_note(tracker: &Tracker, proposal: &Proposal, how: &str) -> Value {
    json!({
        "created": true,
        "tracker_id": tracker.id,
        "title": tracker.title,
        "check": proposal.check,
        "schedule": proposal.schedule,
        "timezone": proposal.timezone,
        "note": format!(
            "{how} The owner sees it among what you follow for them, and can pause it, change \
             how often it is checked or end it. Each check arrives as a message with the check \
             above: call tracker_update when something changed, nothing_new when nothing did."
        ),
    })
}

/// The owner's changes to a request (`approvals.answer`), checked before
/// the request is settled so the card can say what is wrong. The kind and
/// an unset zone stay as asked.
pub(crate) fn check_changed(daemon: &Daemon, asked: &str, changed: &str) -> ApiResult<String> {
    let asked: Proposal = serde_json::from_str(asked)
        .map_err(|_| ApiError::validation("the request could not be read"))?;
    let mut changed: Proposal = serde_json::from_str(changed)
        .map_err(|_| ApiError::validation("the changed request is not valid"))?;
    changed.kind = asked.kind;
    // Only the daemon marks a reminder (spec 20.12).
    if let Schedule::Once { reminder, .. } = &mut changed.schedule {
        *reminder = None;
    }
    if changed.timezone.is_none() {
        changed.timezone = asked.timezone;
    }
    // The bot is checked again when the tracker is made.
    let new = changed.new_tracker(BotId::generate())?;
    trackers::check(daemon, &new)?;
    serde_json::to_string(&changed).map_err(|err| ApiError::validation(err.to_string()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct UpdateArgs {
    status: String,
    #[serde(default)]
    note: Option<String>,
    #[serde(default)]
    attention: bool,
    /// Which one, when the turn checks more than one.
    #[serde(default)]
    tracker_id: Option<TrackerId>,
}

pub(super) fn update(daemon: &Daemon, seat: &Seat, args: UpdateArgs) -> Result<Value, String> {
    let runs = daemon.routines.runs_of_turn(seat);
    let run =
        trackers::checked_run(daemon, seat, &runs, args.tracker_id.as_ref()).map_err(explain)?;
    let report = Report {
        status: args.status,
        note: args.note,
        attention: args.attention,
    };
    let (tracker, told) = trackers::report(daemon, seat, &run, report).map_err(explain)?;
    daemon.routines.mark_reported(seat, &run);
    let told = match (tracker.attention, told) {
        (false, _) => "",
        (true, true) => " They were told to look now.",
        (true, false) => {
            " It is marked for their attention, but the notice could not be left (too many \
             notes this hour): say in your reply that it needs them now."
        }
    };
    Ok(json!({
        "saved": true,
        "note": format!(
            "The owner sees the new status beside \"{}\".{told} End your turn with a short \
             reply saying what changed.",
            tracker.title
        ),
    }))
}

pub(super) fn mine(daemon: &Daemon, bot: &BotId) -> Result<Value, String> {
    let list = trackers::of(daemon, bot).map_err(explain)?;
    let store = daemon.store();
    let shown: Vec<Value> = list
        .iter()
        .map(|tracker| {
            let routine = store.routine(&tracker.routine_id).ok().flatten();
            json!({
                "tracker_id": tracker.id,
                "title": tracker.title,
                "kind": tracker.kind,
                "category": tracker.category,
                "status": tracker.status,
                "state": tracker.state,
                "check": routine.as_ref().map(|routine| &routine.prompt),
                "schedule": routine.as_ref().map(|routine| &routine.schedule),
                "timezone": routine.as_ref().map(|routine| &routine.timezone),
                "next_check": routine.as_ref().and_then(routines::next_run_text),
            })
        })
        .collect();
    Ok(json!({ "trackers": shown }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct FinishArgs {
    tracker_id: TrackerId,
    #[serde(default)]
    reason: Option<String>,
}

pub(super) fn finish(daemon: &Daemon, bot: &BotId, args: FinishArgs) -> Result<Value, String> {
    let tracker =
        trackers::finish(daemon, &args.tracker_id, Some(bot), args.reason).map_err(explain)?;
    Ok(json!({
        "done": true,
        "note": format!(
            "You no longer follow \"{}\": its checks stopped. The owner still sees it, as done.",
            tracker.title
        ),
    }))
}
