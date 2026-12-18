//! One run of a routine (spec 20.3, 20.8): what made it happen, running it
//! again and where its conversation is.

mod common;

use botloft_core::ids::RoutineRunId;
use botloft_core::protocol::{
    BotsSetPausedParams, ChatBody, Missed, Overlap, RoutineIdParams, RoutineRun,
    RoutineRunIdParams, RunAsker, RunPlace, RunStatus, Schedule, SkipReason,
};
use botloftd::routines::signal;
use botloftd::service::{ApiError, bots, routine_runs as service, routines};
use common::bots::text_of;
use common::routines::*;
use common::supervised::Setup;

fn again(s: &Setup, run: &RoutineRun) -> Result<RoutineRun, ApiError> {
    let params = RoutineRunIdParams {
        run_id: run.id.clone(),
    };
    service::run_again(&s.daemon, params)
}

fn find(s: &Setup, run: &RoutineRun) -> Result<RunPlace, ApiError> {
    let params = RoutineRunIdParams {
        run_id: run.id.clone(),
    };
    service::find(&s.daemon, params)
}

fn askers(runs: &[RoutineRun]) -> Vec<Option<RunAsker>> {
    runs.iter().map(|run| run.asked_by).collect()
}

#[tokio::test(start_paused = true)]
async fn a_run_keeps_what_made_it_happen() {
    let s = routines_setup().await;
    let routine = create(&s, every(60), Overlap::Skip, Missed::RunOnce);
    // The computer was off: one skip for what passed, one late run.
    tick_after(&s, 310 * MINUTE);
    let now = routines::run_now(
        &s.daemon,
        RoutineIdParams {
            routine_id: routine.id.clone(),
        },
    )
    .expect("run now");
    assert_eq!(now.reason, Some(SkipReason::Overlap), "one is open");
    let seen = runs(&s, &routine.id);
    assert_eq!(
        askers(&seen),
        [
            Some(RunAsker::Schedule),
            Some(RunAsker::Schedule),
            Some(RunAsker::Owner)
        ]
    );
    assert_eq!(seen[1].status, RunStatus::Queued);
}

#[tokio::test(start_paused = true)]
async fn run_again_runs_now_and_leaves_the_schedule_alone() {
    let s = routines_setup().await;
    let routine = create(&s, every(60), Overlap::Skip, Missed::RunOnce);
    tick_after(&s, 60 * MINUTE);
    let lines = written(&s, 1).await;
    finish_turn(&s, &lines[0], true).await;
    let failed = runs(&s, &routine.id)[0].clone();
    assert_eq!(failed.status, RunStatus::Failed);
    let next = self::routine(&s, &routine.id).next_run_at;

    // A pause only delays what the owner asks.
    bots::set_paused(
        &s.daemon,
        BotsSetPausedParams {
            bot_id: s.bot.clone(),
            paused: true,
        },
    )
    .expect("pause");
    let run = again(&s, &failed).expect("again");
    assert_ne!(run.id, failed.id);
    assert_eq!(run.routine_id, routine.id);
    assert_eq!(run.status, RunStatus::Queued);
    assert_eq!(run.asked_by, Some(RunAsker::Owner));
    assert_eq!(self::routine(&s, &routine.id).next_run_at, next);

    let gone = RoutineRun {
        id: RoutineRunId::generate(),
        ..run
    };
    assert!(matches!(again(&s, &gone), Err(ApiError::NotFound(_))));
}

#[tokio::test(start_paused = true)]
async fn a_signals_run_goes_again_with_its_note_and_does_not_hold_the_next_signal() {
    let s = routines_setup().await;
    let ready = Schedule::Signal {
        name: "report-ready".into(),
    };
    let routine = create(&s, ready, Overlap::Skip, Missed::RunOnce);
    let note = Some("see shared/report.md");
    signal::send(&s.daemon, &s.bot, "report-ready", note).expect("signal");
    let lines = written(&s, 1).await;
    finish_turn(&s, &lines[0], true).await;

    // Five minutes later the owner runs it again.
    s.clock.advance(5 * MINUTE);
    let failed = runs(&s, &routine.id)[0].clone();
    assert_eq!(failed.asked_by, Some(RunAsker::Signal));
    let run = again(&s, &failed).expect("again");
    assert_eq!(run.asked_by, Some(RunAsker::Owner));
    assert_eq!(run.signal, failed.signal);
    let lines = written(&s, 2).await;
    assert!(
        text_of(&lines[1]).contains("see shared/report.md"),
        "{}",
        text_of(&lines[1])
    );
    finish_turn(&s, &lines[1], false).await;

    // The owner's run is not a signal: the next one is not "too soon".
    signal::send(&s.daemon, &s.bot, "report-ready", None).expect("signal");
    let seen = runs(&s, &routine.id);
    assert_eq!(seen[2].status, RunStatus::Queued);
    assert_eq!(seen[2].asked_by, Some(RunAsker::Signal));
    // Two signals in a row still are.
    signal::send(&s.daemon, &s.bot, "report-ready", None).expect("signal");
    let seen = runs(&s, &routine.id);
    assert_eq!(seen[3].reason, Some(SkipReason::TooSoon));
    assert_eq!(seen[3].asked_by, Some(RunAsker::Signal));
}

#[tokio::test(start_paused = true)]
async fn a_run_leads_to_its_message_in_the_chat() {
    let s = routines_setup().await;
    let routine = create(&s, every(5), Overlap::Skip, Missed::RunOnce);
    tick_after(&s, 5 * MINUTE);
    tick_after(&s, 5 * MINUTE);
    let seen = runs(&s, &routine.id);

    let place = find(&s, &seen[0]).expect("place");
    assert_eq!(place.bot_id, s.bot);
    let item = s
        .daemon
        .store()
        .chat_item(&place.item_id)
        .expect("read")
        .expect("item");
    assert_eq!(item.conversation_id, place.conversation_id);
    let ChatBody::Inbound(inbound) = item.body else {
        panic!("not a message");
    };
    assert_eq!(Some(inbound.message.id), seen[0].message_id);

    // A skip sent nothing.
    assert_eq!(seen[1].status, RunStatus::Skipped);
    assert!(matches!(find(&s, &seen[1]), Err(ApiError::NotFound(_))));
}
