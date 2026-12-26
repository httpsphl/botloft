//! The phone changes an agent's settings (spec 28.16): it pauses and
//! resumes it, picks the engine, model and effort it runs on, and, with the
//! PIN's powers (28.5), its permission mode, the same as the app does it.

use std::sync::Arc;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    AgentKind, BotEffort, BotModel, BotsSetAgentModelParams, BotsSetAgentParams,
    BotsSetEffortParams, BotsSetModelParams, BotsSetPausedParams, BotsSetPermissionModeParams,
    EngineModels, FromPhone, PermissionMode, PhoneAgent, PhoneRunsOn, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::talk::reason;
use crate::service::{ApiError, ApiResult, bots, engines, maker, models, modes};
use crate::state::Daemon;
use crate::{engine_checks, engine_models};

/// The settings of `bot` as the phone shows them; `None` for one that is
/// archived or gone.
fn agent_of(daemon: &Daemon, bot: &BotId) -> Option<PhoneAgent> {
    let (crew_paused, stays, bot) = {
        let store = daemon.store();
        let (crew, record) = bots::active(&store, bot).ok()?;
        // The Maker runs on Claude Code alone (spec 36.3).
        let stays = maker::is_maker_crew(&crew);
        let bot = bots::to_protocol(daemon, &store, &crew, record);
        (crew.paused, stays, bot)
    };
    Some(PhoneAgent {
        bot_id: bot.id,
        agent: bot.agent,
        agent_model: bot.agent_model,
        engines: engines_of(daemon, bot.agent, stays),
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

/// The engines an agent on `own` can run on, its own first, each with its
/// last list. One that is on and not ready is put right at the computer.
fn engines_of(daemon: &Daemon, own: AgentKind, stays: bool) -> Vec<EngineModels> {
    let mut lists = engine_models::lists_now(daemon);
    let on = daemon.supervisor.engines();
    let others = on
        .kinds()
        .filter(|&kind| !stays && kind != own && engine_checks::ready(daemon, kind));
    std::iter::once(own)
        .chain(others)
        .map(|agent| {
            let list = lists.iter_mut().find(|list| list.agent == agent);
            let models = list.map(|list| std::mem::take(&mut list.models));
            EngineModels {
                agent,
                models: models.unwrap_or_default(),
            }
        })
        .collect()
}

/// One change of `agent.set`.
#[derive(Default)]
struct Change {
    paused: Option<bool>,
    model: Option<BotModel>,
    effort: Option<BotEffort>,
    mode: Option<PermissionMode>,
    runs_on: Option<PhoneRunsOn>,
}

/// Applies `asked`: exactly one of the five, `model` only for an agent on
/// Claude Code, and the mode only with the phone's powers.
fn change(daemon: &Daemon, bot_id: BotId, asked: Change, powers: bool) -> Result<(), &'static str> {
    let engine = || {
        let store = daemon.store();
        match bots::active(&store, &bot_id) {
            Ok((_, record)) => Ok(record.agent),
            Err(error) => Err(reason(&error)),
        }
    };
    let Change {
        paused,
        model,
        effort,
        mode,
        runs_on,
    } = asked;
    let done = match (paused, model, effort, mode, runs_on) {
        (Some(paused), None, None, None, None) => {
            bots::set_paused(daemon, BotsSetPausedParams { bot_id, paused }).map(drop)
        }
        (None, Some(model), None, None, None) => {
            if engine()? != AgentKind::Claude {
                return Err("invalid");
            }
            models::set_model(daemon, BotsSetModelParams { bot_id, model }).map(drop)
        }
        (None, None, Some(effort), None, None) => {
            // Each effort is a model of its own there (spec 53.8).
            if engine()? == AgentKind::Agy {
                return Err("invalid");
            }
            models::set_effort(daemon, BotsSetEffortParams { bot_id, effort }).map(drop)
        }
        (None, None, None, Some(mode), None) if powers => {
            modes::set_permission_mode(daemon, BotsSetPermissionModeParams { bot_id, mode })
                .map(drop)
        }
        (None, None, None, Some(_), None) => return Err("needs_pin"),
        (None, None, None, None, Some(on)) => {
            let own = engine()?;
            return run_on(daemon, bot_id, own, on).map_err(|error| match error {
                // Another engine waits until it is done (spec 30.5).
                ApiError::Conflict(_) => "working",
                other => reason(&other),
            });
        }
        _ => return Err("invalid"),
    };
    done.map_err(|error| reason(&error))
}

/// The agent, on `own` now, goes on with what the phone picked (spec 30.5).
fn run_on(daemon: &Daemon, bot_id: BotId, own: AgentKind, on: PhoneRunsOn) -> ApiResult<()> {
    let PhoneRunsOn { agent, model } = on;
    if model.is_some() || agent != own {
        let params = BotsSetAgentParams {
            bot_id,
            agent,
            model,
        };
        return engines::set_agent(daemon, params).map(drop);
    }
    match own {
        AgentKind::Claude => {
            let model = BotModel::Default;
            models::set_model(daemon, BotsSetModelParams { bot_id, model }).map(drop)
        }
        _ => {
            let params = BotsSetAgentModelParams {
                bot_id,
                model: None,
            };
            models::set_agent_model(daemon, params).map(drop)
        }
    }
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
                runs_on,
            } => {
                let pausing = paused.is_some();
                let bot = bot_id.clone();
                let powers = mode.is_some() && self.powers_on(daemon, phone);
                let asked = Change {
                    paused,
                    model,
                    effort,
                    mode,
                    runs_on,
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
