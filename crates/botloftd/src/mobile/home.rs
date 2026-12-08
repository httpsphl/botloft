//! The phone's Home (spec 28.15): the owner's shortcuts, which it runs with
//! a tap, what the crews did since the phone's midnight and how much of each
//! plan the agents used.

use std::sync::Arc;

use botloft_core::protocol::{
    ActivityTodayParams, AgentKind, AgentUsage, FromPhone, PHONE_SHORTCUTS_MAX, PhoneShortcut,
    RoutineIdParams, Schedule, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::hello::USAGE;
use crate::service::{ApiError, bots, home, routines};
use crate::state::Daemon;

/// The routines that wait for the owner's tap (spec 20.2), of agents that
/// are active, by name.
fn shortcuts(daemon: &Daemon) -> Vec<PhoneShortcut> {
    let store = daemon.store();
    let mut found: Vec<PhoneShortcut> = store
        .routines(None, false)
        .unwrap_or_default()
        .into_iter()
        .filter(|routine| {
            matches!(routine.schedule, Schedule::Manual)
                && routine.enabled
                && routine.archived_at.is_none()
                && bots::active(&store, &routine.bot_id).is_ok()
        })
        .map(|routine| PhoneShortcut {
            routine_id: routine.id,
            name: routine.name,
            bot_id: routine.bot_id,
        })
        .collect();
    found.sort_by_key(|shortcut| shortcut.name.to_lowercase());
    found.truncate(PHONE_SHORTCUTS_MAX);
    found
}

/// How much of each plan is used, as Settings > Usage shows it (8.13):
/// Claude's account first, then the other engines; a plan with no window
/// yet is left out.
fn usage(daemon: &Daemon) -> Vec<AgentUsage> {
    // The owner looks from the phone: the plan is read again when it is
    // time, and the next Home has it.
    daemon.plan_reader.wanted();
    let claude = daemon.usage().map(|usage| AgentUsage {
        agent: AgentKind::Claude,
        plan: None,
        usage,
    });
    claude
        .into_iter()
        .chain(daemon.agent_usage())
        .filter(|entry| !entry.usage.windows.is_empty())
        .collect()
}

/// Runs a routine the phone lists (spec 28.17), as "Run now" does in the
/// app; an agent's wait runs only when what it waits for happens (20.14).
fn run(daemon: &Daemon, params: RoutineIdParams) -> Result<(), &'static str> {
    let runnable = {
        let store = daemon.store();
        store
            .routine(&params.routine_id)
            .ok()
            .flatten()
            .is_some_and(|routine| {
                super::routine_tab::listed(&store, &routine)
                    && !matches!(routine.schedule, Schedule::Wait { .. })
            })
    };
    if !runnable {
        return Err("not_found");
    }
    routines::run_now(daemon, params)
        .map(|_| ())
        .map_err(|error| match error {
            ApiError::NotFound(_) | ApiError::Conflict(_) => "not_found",
            _ => "failed",
        })
}

impl Mobile {
    pub(crate) async fn home_apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        match message {
            FromPhone::Home { since } => {
                let with_usage = self.can(phone, USAGE);
                let home = blocking_result(daemon, move |daemon| ToPhone::Home {
                    shortcuts: shortcuts(daemon),
                    today: home::today(daemon, ActivityTodayParams { since }).ok(),
                    usage: if with_usage {
                        usage(daemon)
                    } else {
                        Vec::new()
                    },
                })
                .await;
                if let Some(home) = home {
                    self.send_to(daemon, phone, &home);
                }
            }
            FromPhone::RoutineRun {
                client_id,
                routine_id,
            } => {
                let result = if self.may_send(daemon, phone) {
                    blocking_result(daemon, move |daemon| {
                        run(daemon, RoutineIdParams { routine_id })
                    })
                    .await
                    .unwrap_or(Err("failed"))
                } else {
                    Err("rate_limited")
                };
                self.send_to(
                    daemon,
                    phone,
                    &ToPhone::Ran {
                        client_id,
                        ok: result.is_ok(),
                        reason: result.err().map(str::to_owned),
                    },
                );
            }
            _ => {}
        }
    }
}
