//! Tests for the routines that run in Claude's cloud.

use botloft_core::protocol::{Missed, Overlap, RunAsker, Schedule};

use super::*;
use crate::tests::Fixture;

fn routine(fx: &Fixture) -> Routine {
    let routine = Routine {
        id: RoutineId::generate(),
        bot_id: fx.bots[0].id.clone(),
        name: "Morning".into(),
        prompt: "Summarize".into(),
        schedule: Schedule::Interval { minutes: 60 },
        timezone: "UTC".into(),
        overlap: Overlap::Skip,
        missed: Missed::RunOnce,
        enabled: true,
        next_run_at: Some(1_000),
        last_run: None,
        fail_streak: 0,
        cloud: None,
        created_at: 0,
        updated_at: 0,
        archived_at: None,
    };
    fx.store.insert_routine(&routine).expect("routine");
    routine
}

fn task(routine: &Routine) -> CloudRoutine {
    CloudRoutine {
        routine_id: routine.id.clone(),
        task_id: "trig_1".into(),
        repo: "ana/tasks".into(),
        cron: Some("0 * * * *".into()),
        away: false,
        live: true,
        problem: None,
        tried_at: 5,
        created_at: 5,
    }
}

fn run(routine: &Routine, at: i64) -> RoutineRun {
    RoutineRun {
        id: RoutineRunId::generate(),
        routine_id: routine.id.clone(),
        scheduled_for: at,
        status: RunStatus::Queued,
        reason: None,
        skipped_count: 0,
        message_id: None,
        created_at: at,
        finished_at: None,
        signal: None,
        nothing_new: false,
        waited: None,
        asked_by: Some(RunAsker::Schedule),
        cloud: true,
    }
}

#[test]
fn a_routine_says_how_its_task_stands_and_nothing_once_back() {
    let fx = Fixture::new();
    let morning = routine(&fx);
    let read = || {
        let found = fx.store.routine(&morning.id).expect("read");
        found.expect("routine").cloud
    };
    assert_eq!(read(), None);
    let mut task = task(&morning);
    fx.store.set_cloud_routine(&task).expect("set");
    assert_eq!(
        read(),
        Some(RoutineCloud {
            url: "https://claude.ai/code/routines/trig_1".into(),
            state: CloudTaskState::On,
            problem: None,
            copied_at: None,
        })
    );
    task.problem = Some(CloudProblem::Switch);
    fx.store.set_cloud_routine(&task).expect("set");
    assert_eq!(
        read().map(|cloud| cloud.state),
        Some(CloudTaskState::Failed)
    );
    task.away = true;
    fx.store.set_cloud_routine(&task).expect("set");
    assert_eq!(read(), None);
    assert_eq!(fx.store.cloud_routines().expect("all"), vec![task]);
}

#[test]
fn a_result_ends_the_run_of_its_time_once_even_late() {
    let fx = Fixture::new();
    let morning = routine(&fx);
    let (first, second) = (run(&morning, 100), run(&morning, 200));
    for each in [&first, &second] {
        fx.store.insert_run(each).expect("run");
    }
    let at = |at| fx.store.cloud_run_at(&morning.id, at).expect("run");
    assert_eq!(at(99), None);
    assert_eq!(at(150).map(|run| run.id), Some(first.id.clone()));
    assert_eq!(at(900).map(|run| run.id), Some(second.id.clone()));

    let end = |id, status, commit| {
        let ended = fx.store.end_cloud_run(id, status, commit, 900);
        ended.expect("end").map(|run| run.status)
    };
    assert_eq!(
        end(&first.id, RunStatus::Failed, None),
        Some(RunStatus::Failed)
    );
    assert_eq!(fx.store.open_cloud_runs().expect("open").len(), 1);
    assert_eq!(
        end(&first.id, RunStatus::Done, Some("c1")),
        Some(RunStatus::Done)
    );
    assert_eq!(end(&first.id, RunStatus::Done, Some("c2")), None);
    // A second result of that time is no result of an older run.
    assert_eq!(at(150), None);
    assert!(fx.store.has_cloud_result("c1").expect("known"));
    assert!(!fx.store.has_cloud_result("c2").expect("unknown"));
}
