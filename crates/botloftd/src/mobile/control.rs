//! The phone changes an agent's settings (spec 28.16): it pauses and
//! resumes it, picks the model and effort it runs on, and, with the PIN's
//! powers (28.5), its permission mode, the same as the app does it.

use std::sync::Arc;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, BotsSetEffortParams, BotsSetModelParams, BotsSetPausedParams,
    BotsSetPermissionModeParams, FromPhone, PermissionMode, PhoneAgent, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::talk::reason;
use crate::service::{bots, models, modes};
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
        model_version: bot.model_version,
        models: crate::claude_models::known(daemon),
        model_in_use: bot.model_in_use,
        effort: bot.effort,
        effort_default: bot.effort_default,
        mode: Some(bot.permission_mode),
    })
}

/// One change of `agent.set`.
struct Change {
    paused: Option<bool>,
    model: Option<BotModel>,
    effort: Option<BotEffort>,
    mode: Option<PermissionMode>,
}

/// Applies `asked`: exactly one of the four, a model or an effort only for
/// an agent on Claude Code, and the mode only with the phone's powers.
fn change(daemon: &Daemon, bot_id: BotId, asked: Change, powers: bool) -> Result<(), &'static str> {
    let on_claude = || {
        let store = daemon.store();
        match bots::active(&store, &bot_id) {
            Ok((_, record)) if record.agent == AgentKind::Claude => Ok(()),
            Ok(_) => Err("invalid"),
            Err(error) => Err(reason(&error)),
        }
    };
    let done = match (asked.paused, asked.model, asked.effort, asked.mode) {
        (Some(paused), None, None, None) => {
            bots::set_paused(daemon, BotsSetPausedParams { bot_id, paused }).map(drop)
        }
        (None, Some(model), None, None) => {
            on_claude()?;
            models::set_model(daemon, BotsSetModelParams { bot_id, model }).map(drop)
        }
        (None, None, Some(effort), None) => {
            on_claude()?;
            models::set_effort(daemon, BotsSetEffortParams { bot_id, effort }).map(drop)
        }
        (None, None, None, Some(mode)) if powers => {
            modes::set_permission_mode(daemon, BotsSetPermissionModeParams { bot_id, mode })
                .map(drop)
        }
        (None, None, None, Some(_)) => return Err("needs_pin"),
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
                mode,
            } => {
                let pausing = paused.is_some();
                let bot = bot_id.clone();
                let powers = mode.is_some() && self.powers_on(daemon, phone);
                let asked = Change {
                    paused,
                    model,
                    effort,
                    mode,
                };
                let result = if self.within_limit(daemon, format!("control:{phone}")) {
                    let work = move |daemon: &Daemon| change(daemon, bot, asked, powers);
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
                    bot_id: None,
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
    pub(super) async fn line_to_all(&self, daemon: &Arc<Daemon>, bot: &BotId) {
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
