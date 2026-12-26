//! `crews_overview` (spec 36.8): only for the Maker and, with the
//! assistants too, for the main assistant (spec 49.8). The owner's crews as
//! they are set up: the bots with their role, model and effort, and the
//! routines. With `crew`, one crew in full, with each bot's instructions and
//! each routine's text, so the Maker can rewrite them. Never messages,
//! tasks or files.

use botloft_core::ids::BotId;
use botloft_core::protocol::{BotsListParams, Crew, RoutinesListParams, Schedule};
use serde::Deserialize;
use serde_json::{Value, json};

use super::calls::explain;
use super::model;
use crate::service::{bots, lead, main_assistant, maker, routines};
use crate::state::Daemon;

pub const CREWS_OVERVIEW: &str = "crews_overview";

/// How much of a chief's goal the summary shows.
const GOAL_CHARS: usize = 600;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Args {
    #[serde(default)]
    crew: Option<String>,
}

pub(super) fn tool() -> Value {
    json!({
        "name": CREWS_OVERVIEW,
        "title": "The owner's crews",
        "description": "Only for the Maker and the owner's main assistant. The owner's \
            crews as they are set up: each crew's chief and goal, its bots (handle, name, \
            role, engine, model, effort, state, and what of theirs waits for the owner) and its \
            routines (name, bot, when, on or off), and what a new bot runs on. The main assistant sees the other \
            assistants too, each as a crew of one with `assistant: true`. Give `crew` (a crew's name) to see that crew \
            in full, with each bot's instructions and each routine's text, before you change \
            them with build. It never shows messages, tasks or files.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "crew": { "type": "string", "description": "A crew's name, to see it in full." },
            },
            "additionalProperties": false,
        },
        "annotations": { "readOnlyHint": true },
    })
}

pub(super) fn call(daemon: &Daemon, bot: &BotId, args: Args) -> Result<Value, String> {
    let main = main_assistant::is_main(&daemon.store(), bot).map_err(explain)?;
    if !main && !maker::is_maker(&daemon.store(), bot).map_err(explain)? {
        return Err("only the Maker and the owner's main assistant see all the crews".to_owned());
    }
    let own = daemon
        .store()
        .bot(bot)
        .map_err(|err| explain(err.into()))?
        .map(|record| record.crew_id);
    let crews: Vec<Crew> = daemon
        .store()
        .crews(false)
        .map_err(|err| explain(err.into()))?
        .into_iter()
        // Nor an assistant's, which is no crew of the owner's (spec 46.2),
        // but for the main assistant, who works with the others.
        .filter(|crew| {
            crew.system.is_none() || (main && crew.is_solo() && Some(&crew.id) != own.as_ref())
        })
        .collect();
    let Some(wanted) = args.crew else {
        let list = crews
            .iter()
            .map(|crew| shown(daemon, crew, false))
            .collect::<Result<Vec<_>, _>>()?;
        return Ok(json!({ "crews": list, "new_agents": model::for_new(daemon) }));
    };
    let key = wanted.trim().to_lowercase();
    let crew = crews
        .iter()
        .find(|crew| crew.name.trim().to_lowercase() == key)
        .ok_or_else(|| format!("no crew is called {wanted}; leave out `crew` to list them"))?;
    shown(daemon, crew, true)
}

fn when(schedule: &Schedule) -> Value {
    serde_json::to_value(schedule).unwrap_or(Value::Null)
}

fn shown(daemon: &Daemon, crew: &Crew, full: bool) -> Result<Value, String> {
    let list = bots::list(
        daemon,
        BotsListParams {
            crew_id: Some(crew.id.clone()),
        },
    )
    .map_err(explain)?;
    let records = daemon
        .store()
        .bots(Some(&crew.id), false)
        .map_err(|err| explain(err.into()))?;
    let mut agents = Vec::new();
    let mut routine_list = Vec::new();
    let mut goal = String::new();
    for bot in &list {
        let chief = lead::is_lead(crew, &bot.id);
        let instructions = records
            .iter()
            .find(|record| record.id == bot.id)
            .map(|record| record.instructions.clone())
            .unwrap_or_default();
        if chief {
            goal = instructions.chars().take(GOAL_CHARS).collect();
        }
        let mut agent = json!({
            "handle": bot.handle,
            "name": bot.name,
            "role": bot.role,
            "chief": chief,
            "runs_on": model::engine(bot.agent),
            "model": model::of(bot),
            "effort": bot.effort,
            "state": bot.state,
        });
        let (approvals, questions) = waiting(daemon, &bot.id);
        if approvals + questions > 0 {
            agent["waiting_for_owner"] = json!({ "requests": approvals, "questions": questions });
        }
        if full {
            agent["instructions"] = json!(instructions);
        }
        agents.push(agent);
        let own = routines::list(
            daemon,
            RoutinesListParams {
                bot_id: Some(bot.id.clone()),
            },
        )
        .map_err(explain)?;
        for routine in own {
            let mut item = json!({
                "name": routine.name,
                "agent": bot.handle,
                "enabled": routine.enabled,
                "schedule": when(&routine.schedule),
                "timezone": routine.timezone,
                "next_run": routines::next_run_text(&routine),
            });
            if full {
                item["prompt"] = json!(routine.prompt);
            }
            routine_list.push(item);
        }
    }
    let mut shown = json!({
        "crew": crew.name,
        "paused": crew.paused,
        "goal": goal,
        "agents": agents,
        "routines": routine_list,
    });
    if crew.is_solo() {
        shown["assistant"] = json!(true);
    }
    Ok(shown)
}

/// How many requests and questions of `bot` wait for the owner.
fn waiting(daemon: &Daemon, bot: &BotId) -> (usize, usize) {
    let store = daemon.store();
    let approvals = store
        .pending_approvals(bot)
        .map_or(0, |pending| pending.len());
    let questions = store.open_questions(bot).unwrap_or(0);
    (approvals, questions)
}
