//! Tests for trackers and their timelines.

use botloft_core::ids::TrackerUpdateId;
use botloft_core::protocol::{
    Missed, Overlap, Routine, RoutineRun, RunStatus, Schedule, UpdateLevel,
};

use super::*;
use crate::tests::Fixture;

fn routine(fx: &Fixture) -> Routine {
    let routine = Routine {
        id: RoutineId::generate(),
        bot_id: fx.bots[0].id.clone(),
        name: "Flight price".into(),
        prompt: "Check the price".into(),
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

fn tracker(fx: &Fixture, at: i64) -> TrackerRecord {
    let tracker = TrackerRecord {
        id: TrackerId::generate(),
        bot_id: fx.bots[0].id.clone(),
        routine_id: routine(fx).id,
        title: "Flight price".into(),
        kind: TrackerKind::Watch,
        category: Some("travel".into()),
        status: String::new(),
        attention: false,
        changed_at: None,
        finished_at: None,
        created_at: at,
        updated_at: at,
        archived_at: None,
    };
    fx.store.insert_tracker(&tracker).expect("tracker");
    tracker
}

fn update(tracker: &TrackerRecord, at: i64, text: &str) -> TrackerUpdate {
    TrackerUpdate {
        id: TrackerUpdateId::generate(),
        tracker_id: tracker.id.clone(),
        at,
        text: text.into(),
        note: None,
        level: UpdateLevel::Change,
        run_id: None,
    }
}

#[test]
fn a_tracker_is_read_back_by_its_id_its_routine_and_a_run_of_it() {
    let fx = Fixture::new();
    let made = tracker(&fx, 10);
    let read = |found: Result<Option<TrackerRecord>>| found.expect("read");
    assert_eq!(read(fx.store.tracker(&made.id)), Some(made.clone()));
    assert_eq!(
        read(fx.store.tracker_of_routine(&made.routine_id)),
        Some(made.clone())
    );

    let run = RoutineRun {
        id: RoutineRunId::generate(),
        routine_id: made.routine_id.clone(),
        scheduled_for: 100,
        status: RunStatus::Queued,
        reason: None,
        skipped_count: 0,
        message_id: None,
        created_at: 100,
        finished_at: None,
        signal: None,
        nothing_new: false,
        waited: None,
        asked_by: None,
        cloud: false,
    };
    fx.store.insert_run(&run).expect("run");
    assert_eq!(read(fx.store.tracker_of_run(&run.id)), Some(made));
    assert_eq!(
        read(fx.store.tracker_of_run(&RoutineRunId::generate())),
        None
    );
}

#[test]
fn what_changes_is_saved_and_the_open_ones_are_counted() {
    let fx = Fixture::new();
    let bot = fx.bots[0].id.clone();
    let mut first = tracker(&fx, 10);
    let second = tracker(&fx, 20);
    assert_eq!(fx.store.open_trackers(&bot).expect("open"), 2);

    first.title = "Flight to Lisbon".into();
    first.status = "R$ 1.200".into();
    first.attention = true;
    first.changed_at = Some(30);
    first.finished_at = Some(40);
    first.updated_at = 40;
    fx.store.update_tracker(&first).expect("update");
    assert_eq!(
        fx.store.tracker(&first.id).expect("read"),
        Some(first.clone())
    );
    assert_eq!(fx.store.open_trackers(&bot).expect("open"), 1);

    // Archived, it leaves the list unless asked for.
    first.archived_at = Some(50);
    fx.store.update_tracker(&first).expect("archive");
    let listed = fx.store.trackers(Some(&bot), false).expect("list");
    assert_eq!(listed, vec![second.clone()]);
    let all = fx.store.trackers(None, true).expect("all");
    assert_eq!(all, vec![first, second]);
}

#[test]
fn the_timeline_reads_newest_first_and_pages_back() {
    let fx = Fixture::new();
    let made = tracker(&fx, 10);
    // Two of the same millisecond keep the order they were written in.
    let mut ids = Vec::new();
    for (at, text) in [
        (100, "first"),
        (200, "second"),
        (200, "third"),
        (300, "fourth"),
    ] {
        let entry = update(&made, at, text);
        fx.store.insert_tracker_update(&entry).expect("update");
        ids.push(entry.id);
    }
    let texts = |before: Option<&TrackerUpdateId>, limit| -> Vec<String> {
        fx.store
            .tracker_updates(&made.id, before, limit)
            .expect("updates")
            .into_iter()
            .map(|update| update.text)
            .collect()
    };
    assert_eq!(texts(None, 2), ["fourth", "third"]);
    assert_eq!(texts(Some(&ids[2]), 10), ["second", "first"]);
    assert!(texts(Some(&TrackerUpdateId::generate()), 10).is_empty());
}

#[test]
fn a_deleted_bot_takes_its_trackers() {
    let fx = Fixture::new();
    let made = tracker(&fx, 10);
    fx.store
        .insert_tracker_update(&update(&made, 100, "first"))
        .expect("update");
    assert!(fx.store.delete_crew(&fx.crew.id).expect("delete"));
    assert_eq!(fx.store.trackers(None, true).expect("list"), vec![]);
    assert_eq!(
        fx.store
            .tracker_updates(&made.id, None, 10)
            .expect("updates"),
        vec![]
    );
}
