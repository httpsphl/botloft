//! Routines (spec 20): the scheduler that makes bots work on their own.
//!
//! It sleeps until the soonest routine comes due (at most a minute, to
//! follow clock changes and the return from sleep) or until woken, then
//! fires what is due: a message on the bot's usual path (spec 9.1). A run
//! ends with the turn that began with its message.

mod backoff;
mod cron;
mod fire;
pub mod schedule;
pub mod signal;
mod there;
mod wait_page;
pub mod waits;

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use botloft_core::ids::{BotId, MessageId, RoutineId, RoutineRunId};
use botloft_core::protocol::RunStatus;
use tokio::sync::Notify;
use tracing::warn;

pub use self::fire::{fire_again, fire_now, next_run_at};
pub(crate) use self::there::clock_of;
use self::waits::{PageTimes, SystemProbe, WaitProbe};
use crate::seat::Seat;
use crate::state::{Daemon, Event};

/// The longest the scheduler sleeps, to follow clock changes and sleep.
const MAX_SLEEP: Duration = Duration::from_secs(60);

/// What a conversation's current turn took up. Messages that arrive during
/// a turn may join it (spec 9.1, 40.4).
#[derive(Debug, Default)]
struct Turn {
    /// The routine runs whose messages it took up.
    runs: Vec<RoutineRunId>,
    /// It also took up a message that is not a run's (the owner's, another
    /// bot's), which a reply may be for.
    others: bool,
    /// The bot called `nothing_new` for its runs (spec 20.5).
    quiet: bool,
    /// The runs whose check said what changed (`tracker_update`, spec
    /// 49.4): `nothing_new` is not for them, and the reply is shown.
    reported: Vec<RoutineRunId>,
}

pub struct Routines {
    wake: Notify,
    /// Each conversation's current turn.
    turns: Mutex<HashMap<Seat, Turn>>,
    /// What the waits look at (spec 20.14).
    probe: Mutex<Arc<dyn WaitProbe>>,
    /// When each wait on a page last read it.
    pages: Mutex<PageTimes>,
}

impl Default for Routines {
    fn default() -> Self {
        Self {
            wake: Notify::new(),
            turns: Mutex::default(),
            probe: Mutex::new(Arc::new(SystemProbe)),
            pages: Mutex::default(),
        }
    }
}

impl Routines {
    /// Looks at the routines now instead of at the next time: one was
    /// created, changed, turned on or off.
    pub fn wake(&self) {
        self.wake.notify_one();
    }

    fn turns(&self) -> MutexGuard<'_, HashMap<Seat, Turn>> {
        self.turns
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The run the seat's open turn carries, the first if it carries more
    /// (spec 8.7: its cost goes to that routine).
    pub fn run_of_turn(&self, seat: &Seat) -> Option<RoutineRunId> {
        self.turns()
            .get(seat)
            .and_then(|turn| turn.runs.first().cloned())
    }

    /// Every run the seat's open turn carries.
    pub fn runs_of_turn(&self, seat: &Seat) -> Vec<RoutineRunId> {
        self.turns()
            .get(seat)
            .map(|turn| turn.runs.clone())
            .unwrap_or_default()
    }

    /// A run of the seat's open turn said what changed: the turn's reply is
    /// shown, and `nothing_new` leaves that run alone.
    pub fn mark_reported(&self, seat: &Seat, run: &RoutineRunId) {
        if let Some(turn) = self.turns().get_mut(seat)
            && !turn.reported.contains(run)
        {
            turn.reported.push(run.clone());
        }
    }

    /// The seat's open turn ended its runs quietly and was for nobody else:
    /// a reply the bot writes anyway is not shown (spec 20.5).
    pub fn quiet_turn(&self, seat: &Seat) -> bool {
        self.turns()
            .get(seat)
            .is_some_and(|turn| turn.quiet && !turn.others && turn.reported.is_empty())
    }

    /// What the waits look at now.
    pub fn probe(&self) -> Arc<dyn WaitProbe> {
        Arc::clone(&lock(&self.probe))
    }

    /// Waits look at `probe` from now on; tests give their own.
    pub fn set_probe(&self, probe: Arc<dyn WaitProbe>) {
        *lock(&self.probe) = probe;
    }

    fn page_due(&self, id: &RoutineId, now: i64, every: i64) -> bool {
        lock(&self.pages).due(id, now, every)
    }

    fn forget_page(&self, id: &RoutineId) {
        lock(&self.pages).forget(id);
    }

    /// The bot was deleted, and its runs with it.
    pub(crate) fn forget(&self, bot: &BotId) {
        self.turns().retain(|seat, _| seat.bot != *bot);
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Runs the scheduler until the daemon stops. The first pass also ends the
/// runs whose turn a previous daemon left open.
pub async fn run(daemon: Arc<Daemon>) {
    fire::fail_stale(&daemon);
    loop {
        tick(&daemon);
        let sleep = until_next(&daemon);
        tokio::select! {
            () = tokio::time::sleep(sleep) => {}
            () = daemon.routines.wake.notified() => {}
        }
    }
}

/// One pass: ends runs whose message died and fires what is due. Tests call
/// it after moving the clock.
pub fn tick(daemon: &Daemon) {
    let now = daemon.clock.now_ms();
    fire::fail_undelivered(daemon, now);
    let due = match daemon.store().due_routines(now) {
        Ok(due) => due,
        Err(err) => {
            warn!("could not read the routines that are due: {err}");
            return;
        }
    };
    for routine in due {
        fire::due(daemon, routine, now);
    }
}

fn until_next(daemon: &Daemon) -> Duration {
    let next = daemon.store().next_routine_at().ok().flatten();
    let Some(next) = next else {
        return MAX_SLEEP;
    };
    let left = u64::try_from(next.saturating_sub(daemon.clock.now_ms())).unwrap_or(0);
    Duration::from_millis(left).min(MAX_SLEEP)
}

/// The conversation took up `message`: remember the run it belongs to, or
/// that the turn is also for someone else.
pub fn turn_began(daemon: &Daemon, bot: &Seat, message: &MessageId) {
    let run = daemon.store().run_of_message(message).ok().flatten();
    let mut turns = daemon.routines.turns();
    let turn = turns.entry(bot.clone()).or_default();
    match run {
        Some(run) if run.status == RunStatus::Queued => turn.runs.push(run.id),
        _ => turn.others = true,
    }
}

/// The conversation's turn ended (`result`): its runs are done, or failed
/// on an error.
pub fn turn_ended(daemon: &Daemon, bot: &Seat, failed: bool) {
    let status = if failed {
        RunStatus::Failed
    } else {
        RunStatus::Done
    };
    let turn = daemon.routines.turns().remove(bot).unwrap_or_default();
    for run in turn.runs {
        finish(daemon, &run, status);
    }
}

/// The bot said the routine runs of its turn had nothing new to report
/// (`nothing_new`, spec 20.5). `false` when the turn carries no open run.
pub fn mark_nothing_new(daemon: &Daemon, bot: &Seat) -> bool {
    let runs = daemon
        .routines
        .turns()
        .get(bot)
        .map(|turn| {
            let quiet = turn.runs.iter().filter(|run| !turn.reported.contains(run));
            quiet.cloned().collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let mut marked = false;
    for run in runs {
        match daemon.store().mark_nothing_new(&run) {
            Ok(changed) => marked |= changed,
            Err(err) => warn!(run = %run, "could not mark a run as having nothing new: {err}"),
        }
    }
    if marked && let Some(turn) = daemon.routines.turns().get_mut(bot) {
        turn.quiet = true;
    }
    marked
}

/// The conversation's process ended mid-turn: those runs will not finish.
pub fn process_ended(daemon: &Daemon, bot: &Seat) {
    let turn = daemon.routines.turns().remove(bot).unwrap_or_default();
    for run in turn.runs {
        finish(daemon, &run, RunStatus::Failed);
    }
}

fn finish(daemon: &Daemon, run: &RoutineRunId, status: RunStatus) {
    let now = daemon.clock.now_ms();
    let finished = daemon.store().finish_run(run, status, now);
    match finished {
        Ok(Some(run)) => {
            daemon.emit(Event::RoutineRun(run.clone()));
            if run.status == RunStatus::Failed {
                backoff::after_failure(daemon, &run.routine_id, now);
            }
            fire::announce_routine(daemon, &run.routine_id);
        }
        Ok(None) => {}
        Err(err) => warn!(run = %run, "could not end a routine run: {err}"),
    }
}
