//! What the phone makes with the PIN's powers (spec 28.19, 28.5): an agent
//! and a routine, through the app's own `bots::create` and
//! `routines::create`. A phone without the powers gets `needs_pin`; a new
//! agent's line goes to every phone on now.

use std::sync::Arc;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    BotsCreateParams, FromPhone, PhoneNewAgent, PhoneNewRoutine, RoutinesCreateParams, ToPhone,
};

use super::Mobile;
use super::bridge::blocking_result;
use super::talk::reason;
use crate::service::{ApiError, bots, routines};
use crate::state::Daemon;
use crate::tools::owner_zone;

fn make_agent(daemon: &Daemon, new: PhoneNewAgent) -> Result<BotId, &'static str> {
    let params = BotsCreateParams {
        crew_id: new.crew_id,
        name: new.name,
        role: new.role,
        instructions: new.instructions,
        color: new.color,
        shape: new.shape,
        model: None,
        agent: None,
        lead: None,
    };
    bots::create(daemon, params)
        .map(|bot| bot.id)
        .map_err(|error| reason(&error))
}

fn make_routine(daemon: &Daemon, new: PhoneNewRoutine) -> Result<Option<BotId>, &'static str> {
    let params = RoutinesCreateParams {
        bot_id: new.bot_id,
        name: new.name,
        prompt: new.prompt,
        schedule: new.schedule,
        // "At 9" is the owner's 9, as for a routine an agent asks for.
        timezone: owner_zone(daemon),
        overlap: None,
        missed: None,
    };
    routines::create(daemon, params)
        .map(|_| None)
        .map_err(|error| match error {
            // The rule broken, as the app words it (spec 20.8).
            ApiError::Rule { reason, .. } => reason,
            other => reason(&other),
        })
}

impl Mobile {
    /// `agent.create` and `routine.create`: only from a phone with its
    /// powers, at most 30 a minute, counted apart.
    pub(super) async fn create_apply(&self, daemon: &Arc<Daemon>, phone: &str, message: FromPhone) {
        let client_id = match &message {
            FromPhone::AgentCreate(new) => new.client_id.clone(),
            FromPhone::RoutineCreate(new) => new.client_id.clone(),
            _ => return,
        };
        let result = if !self.powers_on(daemon, phone) {
            Err("needs_pin")
        } else if !self.within_limit(daemon, format!("create:{phone}")) {
            Err("rate_limited")
        } else {
            blocking_result(daemon, move |daemon| match message {
                FromPhone::AgentCreate(new) => make_agent(daemon, new).map(Some),
                FromPhone::RoutineCreate(new) => make_routine(daemon, new),
                _ => Err("invalid"),
            })
            .await
            .unwrap_or(Err("failed"))
        };
        let made = result.as_ref().ok().cloned().flatten();
        // Its line first, so the phone has it when it opens the new chat.
        if let Some(bot) = &made {
            self.line_to_all(daemon, bot).await;
        }
        self.send_to(
            daemon,
            phone,
            &ToPhone::ChatActed {
                client_id,
                ok: result.is_ok(),
                reason: result.err().map(str::to_owned),
                conversation_id: None,
                bot_id: made,
            },
        );
    }
}
