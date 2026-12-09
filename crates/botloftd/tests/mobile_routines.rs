//! The owner's routines on the phone (spec 28.17): the list, what one asks
//! with its last runs, turning one on or off, running it, and each change
//! as it happens.

mod common;

use botloft_core::ids::RoutineId;
use botloft_core::protocol::{
    FromPhone, PhoneRoutine, PhoneRoutineDetail, RoutinesCreateParams, Schedule, ToPhone,
};
use common::bots::ready_bot;
use common::mobile::{Phone, connect_phone, setup};
use common::phone_chat::{CAPS, acted, bot_id, hello};
use serde_json::{Value, json};

fn routine(bot: &Value, name: &str, schedule: Schedule) -> RoutinesCreateParams {
    RoutinesCreateParams {
        bot_id: bot_id(bot),
        name: name.into(),
        prompt: "Summarize the inbox.".into(),
        schedule,
        timezone: "UTC".into(),
        overlap: None,
        missed: None,
    }
}

/// Every part of the list the computer sends for one `routines`.
async fn list(phone: &mut Phone) -> Vec<PhoneRoutine> {
    phone.send(&FromPhone::Routines).await;
    let mut found = Vec::new();
    loop {
        if let ToPhone::Routines { routines, first } = phone.next().await {
            assert_eq!(first, found.is_empty());
            found.extend(routines);
            // The test lists fit one part.
            return found;
        }
    }
}

async fn detail(phone: &mut Phone, req: u32, id: &RoutineId) -> Option<PhoneRoutineDetail> {
    let ask = FromPhone::RoutineDetail {
        req,
        routine_id: id.clone(),
    };
    phone.send(&ask).await;
    loop {
        if let ToPhone::RoutineDetail {
            req: answered,
            detail,
        } = phone.next().await
            && answered == req
        {
            return detail;
        }
    }
}

/// The next `routine` about `id` that passes `wanted`.
async fn changed(
    phone: &mut Phone,
    id: &RoutineId,
    wanted: impl Fn(&PhoneRoutine) -> bool,
) -> PhoneRoutine {
    loop {
        if let ToPhone::Routine { routine } = phone.next().await
            && &routine.id == id
            && wanted(&routine)
        {
            return routine;
        }
    }
}

fn set(client_id: &str, id: &RoutineId, enabled: bool) -> FromPhone {
    FromPhone::RoutineSet {
        client_id: client_id.into(),
        routine_id: id.clone(),
        enabled,
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn the_phone_lists_turns_off_and_runs_the_routines() {
    let (cloud, t, mut app) = setup().await;
    let mut phone = connect_phone(&cloud, &mut app).await;
    hello(&mut phone, CAPS).await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let (bot, process, _) = ready_bot(&t, &mut app, &crew, "Lead").await;
    drop(process);
    let daemon = &t.daemon;
    let create = |params| botloftd::service::routines::create(daemon, params).expect("routine");
    let report = create(routine(&bot, "Report", Schedule::Manual));
    // Made in another millisecond: in the same one, the order of two ids
    // is chance (Windows CI caught it).
    std::thread::sleep(std::time::Duration::from_millis(3));
    let hourly = create(routine(
        &bot,
        "Hourly check",
        Schedule::Interval { minutes: 60 },
    ));

    // The oldest first, with what the row shows and not what it asks.
    let found = list(&mut phone).await;
    let names: Vec<&str> = found.iter().map(|one| one.name.as_str()).collect();
    assert_eq!(names, ["Report", "Hourly check"]);
    assert_eq!(found[1].schedule, Schedule::Interval { minutes: 60 });
    assert!(found[1].enabled && found[1].next_run_at.is_some());
    assert!(found[0].last_run.is_none());

    let asked = detail(&mut phone, 1, &hourly.id).await.expect("detail");
    assert_eq!(asked.prompt, "Summarize the inbox.");
    assert!(!asked.cut && asked.runs.is_empty());

    // Off, it says so to the phone with no next time.
    phone.send(&set("off", &hourly.id, false)).await;
    assert_eq!(acted(&mut phone, "off").await, (true, None));
    let off = changed(&mut phone, &hourly.id, |one| !one.enabled).await;
    assert_eq!(off.next_run_at, None);

    // Run from the phone, its last run comes back on its row and sheet.
    phone
        .send(&FromPhone::RoutineRun {
            client_id: "run".into(),
            routine_id: report.id.clone(),
        })
        .await;
    let ran = changed(&mut phone, &report.id, |one| one.last_run.is_some()).await;
    assert_eq!(ran.name, "Report");
    let asked = detail(&mut phone, 2, &report.id).await.expect("detail");
    assert_eq!(asked.runs.len(), 1);

    // Archived on the computer, it leaves the phone.
    app.call("routines.archive", json!({ "routineId": hourly.id }))
        .await
        .expect("archive");
    loop {
        if let ToPhone::RoutineGone { routine_id } = phone.next().await {
            assert_eq!(routine_id, hourly.id);
            break;
        }
    }
    let names: Vec<String> = list(&mut phone)
        .await
        .into_iter()
        .map(|one| one.name)
        .collect();
    assert_eq!(names, ["Report"]);
    assert_eq!(detail(&mut phone, 3, &hourly.id).await, None);
    phone.send(&set("gone", &hourly.id, true)).await;
    assert_eq!(
        acted(&mut phone, "gone").await,
        (false, Some("not_found".into()))
    );
}
