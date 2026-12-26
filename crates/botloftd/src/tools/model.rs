//! The `model` argument of the tools that make or change a bot (spec 53.3).
//! The versions change without a new Botloft, so the schema says the names
//! that always work and `claude_models::choose` checks the rest.

use botloft_core::protocol::{AgentKind, Bot, BotEffort, BotModel};
use botloft_store::BotRecord;
use serde_json::{Value, json};

use crate::service::bots::default_agent;
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

/// What the owner calls an engine.
pub(crate) fn engine(agent: AgentKind) -> &'static str {
    match agent {
        AgentKind::Claude => "Claude Code",
        AgentKind::Agy => "Antigravity",
        AgentKind::Codex => "Codex",
    }
}

/// The model a bot runs on, as its own engine names it.
pub(super) fn of(bot: &Bot) -> String {
    match bot.agent {
        AgentKind::Claude => bot.model.as_str().to_owned(),
        _ => bot
            .agent_model
            .clone()
            .or_else(|| bot.model_in_use.clone())
            .unwrap_or_else(|| "default".to_owned()),
    }
}

/// What a bot made now runs on, for whoever builds crews, and what else it
/// may: the models the tools take are Claude's, so on another engine they are
/// left out.
pub(super) fn for_new(daemon: &Daemon) -> Value {
    let agent = default_agent(daemon);
    let engines: Vec<_> = daemon.supervisor.engines().kinds().map(engine).collect();
    let note = match agent {
        AgentKind::Claude => "Pick each one's model and effort by its work.",
        _ => {
            "Leave out model and effort: each new bot starts on this engine's own, and the \
             owner may pick another in its chat."
        }
    };
    let mut said = json!({ "runs_on": engine(agent), "note": note });
    if engines.len() > 1 {
        said["can_run_on"] = json!(engines);
    }
    said
}

/// The model and effort a bot on `agent` is made with, out of those a plan
/// or the bot catalog gives: they are Claude's (spec 30.3).
pub(super) fn fitting(
    agent: AgentKind,
    model: Option<String>,
    effort: Option<String>,
) -> (Option<String>, Option<String>) {
    match agent {
        AgentKind::Claude => (model, effort),
        // Its effort is a word both know; its models are its own.
        AgentKind::Codex => (None, effort),
        AgentKind::Agy => (None, None),
    }
}

/// Refuses a model or an effort that would change nothing: the ones the
/// tools take are not of the engine `record` runs on.
pub(super) fn refuse_other_engine(
    record: &BotRecord,
    model: Option<&BotModel>,
    effort: Option<BotEffort>,
) -> ApiResult<()> {
    let what = match (record.agent, model, effort) {
        (AgentKind::Claude, _, _) | (_, None, None) | (AgentKind::Codex, None, _) => return Ok(()),
        (_, Some(_), _) => "model",
        (_, None, Some(_)) => "effort",
    };
    Err(ApiError::validation(format!(
        "{} runs on {}, whose {what} only the owner picks, in its chat; leave `{what}` out",
        record.name,
        engine(record.agent),
    )))
}

/// The argument's schema, after `about`, what the tool says of it.
pub(super) fn schema(about: &str) -> Value {
    json!({
        "type": "string",
        "maxLength": 200,
        "description": format!(
            "{about}{}\"fable\", \"opus\", \"sonnet\" and \"haiku\" are the newest of each \
                family and \"default\" the owner's plan default; one version's id, such as \
                \"claude-opus-5-5\", only when the owner asks for that version.",
            if about.is_empty() { "" } else { " " },
        ),
    })
}
