//! The owner's routines on the phone (spec 28.17): the list in parts, each
//! routine again when it changes or runs, what one asks with its last runs,
//! and turning one on or off, the same as the app does it.

use std::sync::Arc;

use botloft_core::ids::RoutineId;
use botloft_core::protocol::{
    FromPhone, PHONE_RUN_NOTE_MAX, PHONE_RUNS_MAX, PhoneRoutine, PhoneRoutineDetail, Routine,
    RoutineRun, RoutinesRunsParams, RoutinesSetEnabledParams, ToPhone,
};
use botloft_store::Store;
use serde_json::json;

use super::bridge::blocking_result;
use super::hello::ROUTINES;
use super::talk::reason;
use super::{Mobile, chats, items};
use crate::service::{bots, routines};
use crate::state::Daemon;

/// Whether the phone lists `routine`: not archived, and of an agent that
/// is active. The app's Routines page shows the same.
pub(super) fn listed(store: &Store, routine: &Routine) -> bool {
    routine.archived_at.is_none() && bots::active(store, &routine.bot_id).is_ok()
}

/// A run as the phone gets it: a signal's note cut short.
fn run_for_phone(mut run: RoutineRun) -> RoutineRun {
    if let Some(note) = run.signal.as_mut().and_then(|signal| signal.note.as_mut())
        && note.len() > PHONE_RUN_NOTE_MAX
    {
        let mut end = PHONE_RUN_NOTE_MAX;
        while !note.is_char_boundary(end) {
            end -= 1;
        }
        note.truncate(end);
    }
    run
}

fn for_phone(routine: Routine) -> PhoneRoutine {
    PhoneRoutine {
        id: routine.id,
        bot_id: routine.bot_id,
        name: routine.name,
        schedule: routine.schedule,
        timezone: routine.timezone,
        enabled: routine.enabled,
        next_run_at: routine.next_run_at,
        last_run: routine.last_run.map(run_for_phone),
        fail_streak: routine.fail_streak,
        cloud_url: routine.cloud.map(|cloud| cloud.url),
        created_at: routine.created_at,
    }
}

/// Every routine the phone lists, the oldest first.
fn list(daemon: &Daemon) -> Vec<PhoneRoutine> {
    let store = daemon.store();
    let mut found: Vec<Routine> = store
        .routines(None, false)
        .unwrap_or_default()
        .into_iter()
        .filter(|routine| listed(&store, routine))
        .collect();
    found.sort_by(|a, b| (a.created_at, &a.id).cmp(&(b.created_at, &b.id)));
    found.into_iter().map(for_phone).collect()
}

/// The routine `id` as the phone lists it; `None` once it is not listed.
fn one(daemon: &Daemon, id: &RoutineId) -> Option<PhoneRoutine> {
    let store = daemon.store();
    let routine = store.routine(id).ok().flatten()?;
    listed(&store, &routine).then(|| for_phone(routine))
}

/// What the routine asks and its last runs.
fn detail(daemon: &Daemon, id: RoutineId) -> Option<PhoneRoutineDetail> {
    let routine = {
        let store = daemon.store();
        let routine = store.routine(&id).ok().flatten()?;
        listed(&store, &routine).then_some(routine)?
    };
    let runs = routines::runs(
        daemon,
        RoutinesRunsParams {
            routine_id: id,
            before: None,
            limit: Some(PHONE_RUNS_MAX),
        },
    )
    .ok()?;
    let (prompt, cut) = items::cut(&routine.prompt);
    Some(PhoneRoutineDetail {
        prompt,
        cut,
        runs: runs.into_iter().map(run_for_phone).collect(),
    })
}

/// Turns a routine the phone lists on or off.
fn set(daemon: &Daemon, routine_id: RoutineId, enabled: bool) -> Result<(), &'static str> {
    if one(daemon, &routine_id).is_none() {
        return Err("not_found");
    }
    crate::cloud_tasks::place::set_enabled(
        daemon,
        RoutinesSetEnabledParams {
            routine_id,
            enabled,
        },
    )
    .map(drop)
    .map_err(|error| reason(&error))
}

impl Mobile {
    /// `routines`, `routine.detail` and `routine.set`; the changes count
    /// with the agent's settings, at most 30 a minute per phone.
    pub(super) async fn routines_apply(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        message: FromPhone,
    ) {
        match message {
            FromPhone::Routines => {
                let found = blocking_result(daemon, list).await.unwrap_or_default();
                for (index, part) in chats::groups(found).into_iter().enumerate() {
                    let routines = ToPhone::Routines {
                        routines: part,
                        first: index == 0,
                    };
                    self.send_to(daemon, phone, &routines);
                }
            }
            FromPhone::RoutineDetail { req, routine_id } => {
                let found = blocking_result(daemon, move |daemon| detail(daemon, routine_id)).await;
                let answer = ToPhone::RoutineDetail {
                    req,
                    detail: found.flatten(),
                };
                self.send_to(daemon, phone, &answer);
            }
            FromPhone::RoutineSet {
                client_id,
                routine_id,
                enabled,
            } => {
                let within = self.within_limit(daemon, format!("control:{phone}"));
                let (daemon, phone) = (Arc::clone(daemon), phone.to_owned());
                // Apart: for one in Claude's cloud (spec 54.6) it waits for
                // Claude, and the phone's other messages do not.
                tokio::spawn(async move {
                    let result = if within {
                        let work = move |daemon: &Daemon| set(daemon, routine_id, enabled);
                        blocking_result(&daemon, work)
                            .await
                            .unwrap_or(Err("failed"))
                    } else {
                        Err("rate_limited")
                    };
                    let acted = ToPhone::ChatActed {
                        client_id,
                        ok: result.is_ok(),
                        reason: result.err().map(str::to_owned),
                        conversation_id: None,
                        bot_id: None,
                    };
                    daemon.mobile.send_to(&daemon, &phone, &acted);
                });
            }
            _ => {}
        }
    }

    /// A routine failed (spec 28.12): the bot's line, with the failure,
    /// goes to the phones on now, and the others are woken with an empty
    /// push, like for a request (28.8).
    pub(super) fn routine_failed(&self, daemon: &Daemon, run: &RoutineRun) {
        let bot = match daemon.store().routine(&run.routine_id) {
            Ok(Some(routine)) => routine.bot_id,
            _ => return,
        };
        let Some(line) = chats::line(daemon, &bot) else {
            return;
        };
        for phone in self.online_phones(daemon) {
            self.send_to(daemon, &phone.id, &ToPhone::Line { bot: line.clone() });
        }
        self.send_frame(&json!({ "t": "wake" }));
    }

    /// A routine began, changed or ran: it goes again, or goes away, to
    /// every phone on now that lists routines.
    pub(super) fn routine_changed(&self, daemon: &Daemon, id: &RoutineId) {
        let message = match one(daemon, id) {
            Some(routine) => ToPhone::Routine { routine },
            None => ToPhone::RoutineGone {
                routine_id: id.clone(),
            },
        };
        for phone in self.online_phones(daemon) {
            if self.can(&phone.id, ROUTINES) {
                self.send_to(daemon, &phone.id, &message);
            }
        }
    }
}
