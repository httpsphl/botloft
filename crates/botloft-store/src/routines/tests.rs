//! Tests for routines and their runs.

use botloft_core::ids::{MessageId, RoutineRunId};
use botloft_core::protocol::{Missed, Overlap, RoutineRun, RunStatus, SkipReason};

use super::*;
use crate::tests::Fixture;

fn routine(fx: &Fixture, next: i64) -> Routine {
    Routine {
        id: RoutineId::generate(),
        bot_id: fx.bots[0].id.clone(),
        name: "Morning".into(),
        prompt: "Summarize".into(),
        schedule: Schedule::Interval { minutes: 60 },
        timezone: "UTC".into(),
        overlap: Overlap::Skip,
        missed: Missed::RunOnce,
        enabled: true,
        next_run_at: Some(next),
        last_run: None,
        fail_streak: 0,
        created_at: 0,
        updated_at: 0,
        archived_at: None,
    }
}

fn run(routine: &Routine, status: RunStatus, message: Option<MessageId>) -> RoutineRun {
    RoutineRun {
        id: RoutineRunId::generate(),
        routine_id: routine.id.clone(),
        scheduled_for: 100,
        status,
        reason: (status == RunStatus::Skipped).then_some(SkipReason::Overlap),
        skipped_count: 0,
        message_id: message,
        created_at: 100,
        finished_at: None,
        signal: None,
        nothing_new: false,
        waited: None,
    }
}

#[test]
fn failures_in_a_row_count_until_a_run_goes_well() {
    let fx = Fixture::new();
    let morning = routine(&fx, 1_000);
    fx.store.insert_routine(&morning).expect("routine");
    let streak = || fx.store.fail_streak(&morning.id).expect("streak");
    let add = |status| {
        fx.store
            .insert_run(&run(&morning, status, None))
            .expect("run")
    };
    assert_eq!(streak(), 0);
    add(RunStatus::Failed);
    add(RunStatus::Failed);
    // A skipped run neither counts nor breaks the row.
    add(RunStatus::Skipped);
    add(RunStatus::Failed);
    assert_eq!(streak(), 3);
    let read = fx
        .store
        .routine(&morning.id)
        .expect("read")
        .expect("routine");
    assert_eq!(read.fail_streak, 3, "the routine carries it");
    add(RunStatus::Done);
    assert_eq!(streak(), 0);
    add(RunStatus::Failed);
    assert_eq!(streak(), 1);
}

#[test]
fn routines_come_due_and_keep_their_schedule() {
    let fx = Fixture::new();
    let soon = routine(&fx, 100);
    let later = routine(&fx, 500);
    fx.store.insert_routine(&soon).expect("insert");
    fx.store.insert_routine(&later).expect("insert");
    let due = fx.store.due_routines(200).expect("due");
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].schedule, Schedule::Interval { minutes: 60 });
    assert_eq!(fx.store.next_routine_at().expect("next"), Some(100));

    let archived = fx
        .store
        .archive_routines_of(&fx.bots[0].id, 300)
        .expect("archive");
    assert_eq!(archived.len(), 2);
    assert!(fx.store.due_routines(1_000).expect("due").is_empty());
    assert!(fx.store.routines(None, false).expect("list").is_empty());
}

#[test]
fn a_routine_moves_to_another_bot_with_its_runs() {
    let fx = Fixture::new();
    let summary = routine(&fx, 100);
    fx.store.insert_routine(&summary).expect("insert");
    fx.store
        .insert_run(&run(&summary, RunStatus::Done, None))
        .expect("run");
    let (scout, writer) = (&fx.bots[0].id, &fx.bots[1].id);
    fx.store
        .move_routine(&summary.id, writer, 400)
        .expect("move");
    assert!(
        fx.store
            .routines(Some(scout), false)
            .expect("list")
            .is_empty()
    );
    let moved = fx.store.routines(Some(writer), false).expect("list");
    assert_eq!(moved.len(), 1);
    assert_eq!(moved[0].updated_at, 400);
    assert_eq!(moved[0].next_run_at, Some(100));
    assert!(moved[0].last_run.is_some());
}

#[test]
fn a_run_is_saved_with_its_message_and_ends_once() {
    let fx = Fixture::new();
    let routine = routine(&fx, 100);
    fx.store.insert_routine(&routine).expect("insert");
    let (mut message, delivery) =
        crate::tests::message_to(&fx.crew.id, &fx.bots[0].id, "Summarize");
    message.routine_id = Some(routine.id.clone());
    let fired = run(&routine, RunStatus::Queued, Some(message.id.clone()));
    fx.store
        .fire_run(&fired, &message, &delivery)
        .expect("fire");
    assert_eq!(fx.store.open_runs(&routine.id).expect("open"), 1);
    assert_eq!(
        fx.store
            .message(&message.id)
            .expect("read")
            .map(|m| m.routine_id),
        Some(Some(routine.id.clone()))
    );
    assert_eq!(
        fx.store
            .run_of_message(&message.id)
            .expect("run")
            .map(|r| r.id),
        Some(fired.id.clone())
    );

    // The bot says there is nothing new while the run is open (spec 20.5).
    assert!(!fired.nothing_new);
    assert!(fx.store.mark_nothing_new(&fired.id).expect("mark"));
    let done = fx
        .store
        .finish_run(&fired.id, RunStatus::Done, 150)
        .expect("finish")
        .expect("was open");
    assert_eq!(done.finished_at, Some(150));
    assert!(done.nothing_new, "the mark stays with the finished run");
    assert!(
        !fx.store.mark_nothing_new(&fired.id).expect("late"),
        "a finished run takes no mark"
    );
    assert_eq!(
        fx.store
            .finish_run(&fired.id, RunStatus::Failed, 160)
            .expect("again"),
        None
    );

    let skipped = run(&routine, RunStatus::Skipped, None);
    fx.store.insert_run(&skipped).expect("skip");
    let listed = fx
        .store
        .routine(&routine.id)
        .expect("read")
        .expect("routine");
    assert_eq!(listed.last_run.map(|r| r.id), Some(skipped.id));
    assert_eq!(fx.store.runs(&routine.id, None, 10).expect("runs").len(), 2);
}

#[test]
fn the_last_failed_run_of_a_bot_is_found_with_its_routine() {
    let fx = Fixture::new();
    let bot = &fx.bots[0].id;
    assert_eq!(fx.store.last_failed_run(bot).expect("read"), None);
    let morning = routine(&fx, 1_000);
    fx.store.insert_routine(&morning).expect("routine");
    let mut evening = routine(&fx, 2_000);
    evening.name = "Evening".into();
    fx.store.insert_routine(&evening).expect("routine");

    let mut first = run(&morning, RunStatus::Failed, None);
    first.finished_at = Some(200);
    fx.store.insert_run(&first).expect("run");
    fx.store
        .insert_run(&run(&evening, RunStatus::Done, None))
        .expect("run");
    let mut last = run(&evening, RunStatus::Failed, None);
    last.finished_at = Some(300);
    fx.store.insert_run(&last).expect("run");

    assert_eq!(
        fx.store.last_failed_run(bot).expect("read"),
        Some(("Evening".to_owned(), 300))
    );
    // Another bot's runs are its own.
    assert_eq!(
        fx.store.last_failed_run(&fx.bots[1].id).expect("read"),
        None
    );
}
