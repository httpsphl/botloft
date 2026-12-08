//! The phone changes an agent's settings (spec 28.16): it pauses and
//! resumes it, and picks the model and effort it runs on, the same as the
//! app does it.

use std::sync::Arc;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, BotsSetEffortParams, BotsSetModelParams, BotsSetPausedParams,
    FromPhone, PhoneAgent, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::talk::reason;
use crate::service::{bots, models};
use crate::state::Daemon;

/// The settings of `bot` as the phone shows them; `None` for one that is
/// archived or gone.
fn agent_of(daemon: &Daemon, bot: &BotId) -> Option<PhoneAgent> {
    let store = daemon.store();
    let (crew, record) = bots::active(&store, bot).ok()?;
    let crew_paused = crew.paused;
    let bot = bots::to_protocol(daemon, &store, &crew, record);
    Some(PhoneAgent {
        bot_id: bot.id,
        agent: bot.agent,
        paused: bot.paused,
        crew_paused,
        model: bot.model,
        model_in_use: bot.model_in_use,
        effort: bot.effort,
        effort_default: bot.effort_default,
    })
}

/// One change of `agent.set`: exactly one of the three, and a model or an
/// effort only for an agent on Claude Code.
fn change(
    daemon: &Daemon,
    bot_id: BotId,
    paused: Option<bool>,
    model: Option<BotModel>,
    effort: Option<BotEffort>,
) -> Result<(), &'static str> {
    let on_claude = || {
        let store = daemon.store();
        match bots::active(&store, &bot_id) {
            Ok((_, record)) if record.agent == AgentKind::Claude => Ok(()),
            Ok(_) => Err("invalid"),
            Err(error) => Err(reason(&error)),
        }
    };
    let done = match (paused, model, effort) {
        (Some(paused), None, None) => {
            bots::set_paused(daemon, BotsSetPausedParams { bot_id, paused }).map(drop)
        }
        (None, Some(model), None) => {
            on_claude()?;
            models::set_model(daemon, BotsSetModelParams { bot_id, model }).map(drop)
        }
        (None, None, Some(effort)) => {
            on_claude()?;
            models::set_effort(daemon, BotsSetEffortParams { bot_id, effort }).map(drop)
        }
        _ => return Err("invalid"),
    };
    done.map_err(|error| reason(&error))
}

impl Mobile {
    /// `agent` and `agent.set`; the changes at most 30 a minute per phone,
    /// counted apart.
    pub(super) async fn control_apply(
        &self,
        daemon: &Arc<Daemon>,
        phone: &str,
        message: FromPhone,
    ) {
        match message {
            FromPhone::Agent { req, bot_id } => {
                let found = blocking_result(daemon, move |daemon| agent_of(daemon, &bot_id)).await;
                let agent = found.flatten();
                self.send_to(daemon, phone, &ToPhone::Agent { req, agent });
            }
            FromPhone::AgentSet {
                client_id,
                bot_id,
                paused,
                model,
                effort,
            } => {
                let pausing = paused.is_some();
                let bot = bot_id.clone();
                let result = if self.within_limit(daemon, format!("control:{phone}")) {
                    let work = move |daemon: &Daemon| change(daemon, bot, paused, model, effort);
                    blocking_result(daemon, work).await.unwrap_or(Err("failed"))
                } else {
                    Err("rate_limited")
                };
                let ok = result.is_ok();
                let acted = ToPhone::ChatActed {
                    client_id,
                    ok,
                    reason: result.err().map(str::to_owned),
                    conversation_id: None,
                };
                self.send_to(daemon, phone, &acted);
                if ok && pausing {
                    self.line_to_all(daemon, &bot_id).await;
                }
            }
            _ => {}
        }
    }

    /// The agent's line, paused or not, goes to every phone on now.
    async fn line_to_all(&self, daemon: &Arc<Daemon>, bot: &BotId) {
        let bot = bot.clone();
        let line = blocking_result(daemon, move |daemon| super::chats::line(daemon, &bot)).await;
        let Some(line) = line.flatten() else {
            return;
        };
        for phone in self.online_phones(daemon) {
            self.send_to(daemon, &phone.id, &ToPhone::Line { bot: line.clone() });
        }
    }
}
