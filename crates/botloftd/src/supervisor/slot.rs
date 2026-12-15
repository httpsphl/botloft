//! Per-bot supervision state and restart backoff (spec 7).

use std::time::Duration;

use botloft_core::ids::{BotId, ConversationId};
use botloft_core::protocol::{BotEffort, BotState, PermissionMode};
use tokio::time::Instant;

use crate::runtime::ProcessControl;

pub(super) struct Slot {
    /// The bot this conversation is of (spec 40).
    pub bot: BotId,
    /// The conversation it runs, and whether it is the bot's main one.
    pub conversation: ConversationId,
    pub main: bool,
    pub state: BotState,
    /// Generation of the current or last process.
    pub generation: Option<u64>,
    pub running: Option<Running>,
    /// Its files and process are being made, without the supervisor lock.
    pub launching: bool,
    pub backoff: Backoff,
    /// The starts that failed in a row, and whether the owner was told.
    pub trouble: super::trouble::StartTrouble,
    pub restart_at: Option<Instant>,
    /// Start the next process with a new conversation.
    pub fresh_next: bool,
    /// Why the running process is being killed, if the daemon asked.
    pub stop: Option<StopIntent>,
    /// The uuids of messages written to the process that Claude Code has
    /// not taken up yet (no replay with that uuid).
    pub waiting: Vec<String>,
    /// Claude Code is in a turn: for a message, or on its own after a
    /// subagent finished. Messages that arrive meanwhile may join it, so
    /// one `result` can close the turn of several messages.
    pub in_turn: bool,
    /// A line too long to read was dropped in this turn: it may have been
    /// the replay of a waiting message (spec 8.1).
    pub dropped_in_turn: bool,
    /// Subagents Claude Code runs in the background, between turns too.
    pub agents: u32,
    /// Permission requests waiting for the owner.
    pub approvals: u32,
    /// While `rate_limited`: Unix ms when the limit resets.
    pub limited_until: Option<i64>,
    /// A new permission mode, model or effort waits for the running turn
    /// to end (spec 7.4).
    pub restart_when_idle: bool,
    /// Every background task Claude Code lists, commands and monitors
    /// too: they die with the process, so the bot does not sleep (7.7).
    pub tasks: u32,
    /// Since when the bot is `idle`, for its sleep.
    pub idle_since: Option<Instant>,
    /// Something came for the sleeping bot: it starts at the next pass.
    pub wake_asked: bool,
    /// Since when the busy process has printed nothing (spec 7.9).
    pub quiet_since: Option<Instant>,
    /// When Botloft asked a turn that went quiet to stop.
    pub quiet_stop: Option<Instant>,
    /// The next end of a turn answers Botloft's request, not the owner's.
    pub quiet_stopped: bool,
}

impl Slot {
    /// What the conversation announces, for the bot's summary.
    pub(super) fn seen(&self) -> super::summary::Seen {
        super::summary::Seen {
            state: self.state,
            generation: self.generation,
            main: self.main,
        }
    }

    pub fn new(bot: &BotId, conversation: &ConversationId, backoff: Backoff) -> Self {
        Self {
            bot: bot.clone(),
            conversation: conversation.clone(),
            main: conversation.is_main_of(bot),
            state: BotState::Offline,
            generation: None,
            running: None,
            launching: false,
            backoff,
            trouble: super::trouble::StartTrouble::default(),
            restart_at: None,
            fresh_next: false,
            stop: None,
            waiting: Vec::new(),
            in_turn: false,
            dropped_in_turn: false,
            agents: 0,
            approvals: 0,
            limited_until: None,
            restart_when_idle: false,
            tasks: 0,
            idle_since: None,
            wake_asked: false,
            quiet_since: None,
            quiet_stop: None,
            quiet_stopped: false,
        }
    }

    /// Forgets the work of a process that is gone or replaced.
    pub fn clear_work(&mut self) {
        self.waiting.clear();
        self.in_turn = false;
        self.dropped_in_turn = false;
        self.agents = 0;
        self.tasks = 0;
        self.approvals = 0;
        self.quiet_since = None;
        self.quiet_stop = None;
        self.quiet_stopped = false;
    }

    /// A turn, a subagent or an approval is in progress.
    pub fn has_work(&self) -> bool {
        !self.waiting.is_empty() || self.in_turn || self.agents > 0 || self.approvals > 0
    }

    /// The state that follows from the counters once nothing blocks the bot.
    pub fn working_state(&self) -> BotState {
        if self.approvals > 0 {
            BotState::NeedsApproval
        } else if self.has_work() {
            BotState::Busy
        } else {
            BotState::Idle
        }
    }

    /// Whether the counters decide the state, rather than a launch, a
    /// limit, a sign-in problem or a stop.
    pub fn is_working(&self) -> bool {
        matches!(
            self.state,
            BotState::Idle | BotState::Busy | BotState::NeedsApproval
        )
    }
}

pub(super) struct Running {
    pub control: Box<dyn ProcessControl>,
    pub started: Instant,
    /// Started with `--resume`.
    pub resumed: bool,
    pub token_hash: String,
    /// The `--permission-mode` it started with.
    pub permission_mode: PermissionMode,
    /// The effort it started with; `Default` is no `--effort` at all.
    pub effort: BotEffort,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum StopIntent {
    Restart {
        fresh: bool,
    },
    /// Paused, archived or signed out: settle in this state.
    Halt(BotState),
}

/// Exponential restart delay with jitter (spec 7.3).
#[derive(Debug, Clone)]
pub(super) struct Backoff {
    initial: Duration,
    max: Duration,
    attempts: u32,
}

impl Backoff {
    pub fn new(initial: Duration, max: Duration) -> Self {
        Self {
            initial,
            max: max.max(initial),
            attempts: 0,
        }
    }

    pub fn reset(&mut self) {
        self.attempts = 0;
    }

    /// Between half and all of `initial * 2^attempts`, capped at `max`.
    pub fn next_delay(&mut self) -> Duration {
        let factor = 1u32.checked_shl(self.attempts.min(20)).unwrap_or(u32::MAX);
        let base = self.initial.saturating_mul(factor).min(self.max);
        self.attempts = self.attempts.saturating_add(1);
        let half = base / 2;
        let jitter = random_below(half.as_millis() as u64 + 1);
        half + Duration::from_millis(jitter)
    }
}

fn random_below(bound: u64) -> u64 {
    let mut bytes = [0u8; 8];
    if getrandom::fill(&mut bytes).is_err() || bound == 0 {
        return 0;
    }
    u64::from_le_bytes(bytes) % bound
}

#[cfg(test)]
mod tests {
    use super::*;

    fn new_slot() -> Slot {
        let bot = BotId::generate();
        Slot::new(
            &bot,
            &ConversationId::main_of(&bot),
            Backoff::new(Duration::ZERO, Duration::ZERO),
        )
    }

    #[test]
    fn counters_decide_the_working_state() {
        let mut slot = new_slot();
        assert_eq!(slot.working_state(), BotState::Idle);
        slot.waiting = vec!["a".into(), "b".into()];
        assert_eq!(slot.working_state(), BotState::Busy);
        slot.approvals = 1;
        assert_eq!(slot.working_state(), BotState::NeedsApproval);

        let mut slot = new_slot();
        slot.in_turn = true;
        assert_eq!(slot.working_state(), BotState::Busy);
        slot.in_turn = false;
        slot.agents = 1;
        assert_eq!(slot.working_state(), BotState::Busy);
        slot.clear_work();
        assert_eq!(slot.working_state(), BotState::Idle);
    }

    #[test]
    fn backoff_grows_with_jitter_up_to_the_cap_and_resets() {
        let mut backoff = Backoff::new(Duration::from_secs(1), Duration::from_secs(10));
        let bounds = [
            (500, 1000),
            (1000, 2000),
            (2000, 4000),
            (4000, 8000),
            (5000, 10000),
        ];
        for (low, high) in bounds {
            let delay = backoff.next_delay().as_millis();
            assert!(
                (low..=high).contains(&delay),
                "{delay} not in {low}..={high}"
            );
        }
        assert!(backoff.next_delay() <= Duration::from_secs(10));
        backoff.reset();
        assert!(backoff.next_delay() <= Duration::from_secs(1));
    }
}
