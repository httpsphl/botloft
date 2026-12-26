//! Running a tool for a bot. Problems the bot can fix (an unknown handle, a
//! bad argument, the hop limit) come back as tool results with `isError`,
//! so the model reads them and corrects itself; only an unknown tool or a
//! malformed call is a JSON-RPC error.

use std::collections::HashMap;

use axum::http::StatusCode;
use botloft_core::envelope::due;
use botloft_core::ids::{BotId, TaskId};
use botloft_core::protocol::{AgentKind, BotsListParams, Task, TaskStatus, error_code};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use tracing::warn;

use super::Failure;
use super::card::{self, SHOW_CARD};
use super::catalog::{COMPLETE_TASK, CREW_ROSTER, MY_TASKS, SEND_MESSAGE};
use super::document::{self, SHOW_DOCUMENT};
use super::key::{self, ASK_KEY};
use super::model;
use super::question::{self, ASK_OWNER, TELL_OWNER};
use super::share::{self, SHARE_FILE};
use super::signal::{self, SEND_SIGNAL};
use super::{
    activity, crew_logo, crew_reach, history, news, nothing_new, overview, retry, routine_change,
    templates, tracker, tracker_catalog, wait,
};
use crate::seat::Seat;
use crate::service::tasks::{self, BotMessage};
use crate::service::{ApiError, bots, lead, links};
use crate::state::Daemon;

/// What the bot reads when a tool fails.
type Outcome = Result<Value, String>;

pub(super) fn call(daemon: &Daemon, bot: &Seat, params: &Value) -> Result<Value, Failure> {
    let Some(name) = params.get("name").and_then(Value::as_str) else {
        return Err(invalid("tools/call needs the name of a tool"));
    };
    let arguments = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let outcome =
        match name {
            CREW_ROSTER => parse(arguments).and_then(|args: RosterArgs| match args.crew {
                Some(crew) => super::crew_reach::roster(daemon, bot, &crew).map_err(explain),
                None => roster(daemon, bot),
            }),
            SEND_MESSAGE => parse(arguments).and_then(|args| send(daemon, bot, args)),
            COMPLETE_TASK => parse(arguments).and_then(|args| complete(daemon, bot, args)),
            MY_TASKS => parse(arguments).and_then(|args| my_tasks(daemon, bot, args)),
            SHARE_FILE => parse(arguments).and_then(|args| share::share(daemon, bot, args)),
            ASK_OWNER => parse(arguments).and_then(|args| question::ask(daemon, bot, args)),
            TELL_OWNER => parse(arguments).and_then(|args| question::tell(daemon, bot, args)),
            SHOW_CARD => parse(arguments).and_then(|args| card::show(daemon, bot, args)),
            SHOW_DOCUMENT => parse(arguments).and_then(|args| document::show(daemon, bot, args)),
            history::SEARCH_HISTORY => {
                parse(arguments).and_then(|args| history::call(daemon, bot, args))
            }
            ASK_KEY => parse(arguments).and_then(|args| key::ask(daemon, bot, args)),
            SEND_SIGNAL => parse(arguments).and_then(|args| signal::send(daemon, bot, args)),
            wait::WAIT_FOR => parse(arguments).and_then(|args| wait::call(daemon, bot, args)),
            routine_change::MY_ROUTINES => routine_change::mine(daemon, bot),
            nothing_new::NOTHING_NEW => nothing_new::call(daemon, bot),
            tracker_catalog::TRACKER_UPDATE => {
                parse(arguments).and_then(|args| tracker::update(daemon, bot, args))
            }
            tracker_catalog::MY_TRACKERS => tracker::mine(daemon, bot),
            tracker_catalog::FINISH_TRACKER => {
                parse(arguments).and_then(|args| tracker::finish(daemon, bot, args))
            }
            news::POST_NEWS => parse(arguments).and_then(|args| news::post(daemon, bot, args)),
            retry::RETRY_AGENT => parse(arguments).and_then(|args| retry::call(daemon, bot, args)),
            activity::CREW_ACTIVITY => {
                parse(arguments).and_then(|args| activity::call(daemon, bot, args))
            }
            crew_logo::SET_CREW_LOGO => {
                parse(arguments).and_then(|args| crew_logo::call(daemon, bot, args))
            }
            overview::CREWS_OVERVIEW => {
                parse(arguments).and_then(|args| overview::call(daemon, bot, args))
            }
            templates::LIST_BOT_TEMPLATES => {
                parse(arguments).and_then(|args| templates::list(daemon, bot, args))
            }
            templates::GET_BOT_TEMPLATE => {
                parse(arguments).and_then(|args| templates::get(daemon, bot, args))
            }
            crew_reach::CREW_FILES => parse(arguments)
                .and_then(|args| crew_reach::files(daemon, bot, args).map_err(explain)),
            crew_reach::READ_CREW_FILE => parse(arguments)
                .and_then(|args| crew_reach::read(daemon, bot, args).map_err(explain)),
            crew_reach::WRITE_CREW_FILE => parse(arguments)
                .and_then(|args| crew_reach::write(daemon, bot, args).map_err(explain)),
            other => return Err(invalid(&format!("Unknown tool: {other}"))),
        };
    Ok(tool_result(outcome))
}

/// A tool result: the value as JSON text, or the error the bot reads.
pub(super) fn tool_result(outcome: Outcome) -> Value {
    let (text, is_error) = match outcome {
        Ok(value) => (
            serde_json::to_string_pretty(&value).unwrap_or_default(),
            false,
        ),
        Err(message) => (message, true),
    };
    json!({
        "content": [{ "type": "text", "text": text }],
        "isError": is_error,
    })
}

fn invalid(message: &str) -> Failure {
    Failure::new(StatusCode::OK, error_code::INVALID_PARAMS, message)
}

pub(super) fn parse<T: DeserializeOwned>(arguments: Value) -> Result<T, String> {
    serde_json::from_value(arguments).map_err(|err| format!("invalid arguments: {err}"))
}

/// The message a bot may see. Internal errors can name paths; they go to
/// the log instead.
pub(super) fn explain(err: ApiError) -> String {
    match err {
        ApiError::Internal(_) | ApiError::Workspace(_) => {
            warn!(error = %err, "a tool call failed");
            "Botloft had an internal error; the owner can find it in the Botloft log".to_owned()
        }
        other => other.to_string(),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RosterArgs {
    #[serde(default)]
    crew: Option<String>,
}

fn roster(daemon: &Daemon, bot: &BotId) -> Outcome {
    let (crew, me) = bots::active(&daemon.store(), bot).map_err(explain)?;
    // The other crews it reaches, those the owner linked it to (spec 10.4).
    let reached = links::reached(daemon, &daemon.store(), &me).map_err(explain)?;
    if crew.is_solo() {
        // An assistant has nobody else in its crew (spec 46.4).
        return Ok(json!({
            "alone": true,
            "you": me.handle,
            "note": "You work alone as the owner's assistant: no crew and no chief.",
            "other_crews": reached,
            "signals": signal::waited_for(daemon, bot)?,
        }));
    }
    let list = BotsListParams {
        crew_id: Some(crew.id.clone()),
    };
    let crew_bots = bots::list(daemon, list).map_err(explain)?;
    let now = daemon.clock.now_ms();
    // What each one cost in the last 7 days at API prices (spec 8.7).
    let week = daemon
        .store()
        .bot_costs(now - 7 * 86_400_000)
        .unwrap_or_default();
    let others: Vec<_> = crew_bots
        .iter()
        .filter(|other| other.id != me.id)
        .map(|other| {
            json!({
                "handle": other.handle,
                "name": other.name,
                "role": other.role,
                "state": other.state,
                "runs_on": model::engine(other.agent),
                "model": model::of(other),
                "effort": other.effort,
                // No number when part of it ran on a model with no known price.
                "week_cost_usd": Some(week.get(&other.id).copied().unwrap_or_default())
                    .filter(|week| other.agent == AgentKind::Claude && !week.unpriced)
                    .map(|week| (week.cost * 100.0).round() / 100.0),
                "chief": lead::is_lead(&crew, &other.id),
            })
        })
        .collect();
    Ok(json!({
        "crew": crew.name,
        "you": me.handle,
        "you_lead": lead::is_lead(&crew, &me.id),
        "bots": others,
        "other_crews": reached,
        "signals": signal::waited_for(daemon, bot)?,
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SendArgs {
    to: String,
    #[serde(default)]
    crew: Option<String>,
    body: String,
    #[serde(default)]
    kind: Option<String>,
    #[serde(default)]
    deadline_minutes: Option<u32>,
}

fn send(daemon: &Daemon, bot: &Seat, args: SendArgs) -> Outcome {
    let task = match args.kind.as_deref() {
        None | Some("note") => false,
        Some("task") => true,
        Some(_) => return Err("kind must be \"note\" or \"task\"".to_owned()),
    };
    if !task && args.deadline_minutes.is_some() {
        return Err("deadline_minutes only applies to kind \"task\"".to_owned());
    }
    let request = BotMessage {
        to: args.to,
        crew: args.crew,
        body: args.body,
        task,
        deadline_minutes: args.deadline_minutes,
    };
    let (message, task) = tasks::send(daemon, bot, request).map_err(explain)?;
    if let Some(task) = &task {
        crate::service::replies::keep_task(daemon, bot, task);
    }
    let to = bots::find(&daemon.store(), &message.to_bot_id).map_err(explain)?;
    let mut out = json!({
        "message_id": message.id,
        "note": format!(
            "Queued for @{}. Any answer arrives later as a new message; you can end your turn.",
            to.handle
        ),
    });
    if let Some(task) = task {
        out["task_id"] = json!(task.id);
        out["due"] = json!(due(task.deadline_at, daemon.clock.now_ms()));
    }
    Ok(out)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CompleteArgs {
    task_id: String,
    result: String,
    #[serde(default)]
    status: Option<String>,
}

fn complete(daemon: &Daemon, bot: &BotId, args: CompleteArgs) -> Outcome {
    let status = match args.status.as_deref() {
        None | Some("done") => TaskStatus::Done,
        Some("failed") => TaskStatus::Failed,
        Some(_) => return Err("status must be \"done\" or \"failed\"".to_owned()),
    };
    let task_id: TaskId = args.task_id.trim().parse().map_err(|_| {
        format!(
            "{} is not a task id; they look like tsk_01J9Z3K8M4Q7R2T5V8X1Y4Z6A0",
            args.task_id.trim()
        )
    })?;
    let task = tasks::complete(daemon, bot, &task_id, &args.result, status).map_err(explain)?;
    let requester = bots::find(&daemon.store(), &task.requester_bot_id).map_err(explain)?;
    Ok(json!({
        "task_id": task.id,
        "status": task.status,
        "note": format!("@{} receives the result as a message.", requester.handle),
    }))
}

/// "writer of crew Blog", for a bot outside the caller's crew.
fn elsewhere(store: &botloft_store::Store, id: &BotId) -> String {
    let Ok(Some(bot)) = store.bot(id) else {
        return String::new();
    };
    match store.crew(&bot.crew_id) {
        Ok(Some(crew)) => format!("{} of crew {}", bot.handle, crew.name),
        _ => bot.handle,
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MyTasksArgs {
    #[serde(default)]
    role: Option<String>,
}

fn my_tasks(daemon: &Daemon, bot: &BotId, args: MyTasksArgs) -> Outcome {
    let (want_assigned, want_requested) = match args.role.as_deref() {
        None => (true, true),
        Some("assigned") => (true, false),
        Some("requested") => (false, true),
        Some(_) => return Err("role must be \"assigned\" or \"requested\"".to_owned()),
    };
    let (assigned, requested) = tasks::mine(daemon, bot).map_err(explain)?;
    let store = daemon.store();
    let (crew, _) = bots::active(&store, bot).map_err(explain)?;
    let handles: HashMap<BotId, String> = store
        .bots(Some(&crew.id), true)
        .map_err(|err| explain(err.into()))?
        .into_iter()
        .map(|record| (record.id, record.handle))
        .collect();
    let now = daemon.clock.now_ms();
    let describe = |task: &Task| -> Result<Value, String> {
        // A bot of another crew (spec 10.4) is named with its crew.
        let handle = |id: &BotId| match handles.get(id) {
            Some(handle) => handle.clone(),
            None => elsewhere(&store, id),
        };
        let request = store
            .task_request(&task.id)
            .map_err(|err| explain(err.into()))?
            .map(|message| message.body);
        Ok(json!({
            "task_id": task.id,
            "from": handle(&task.requester_bot_id),
            "to": handle(&task.assignee_bot_id),
            "status": task.status,
            "due": due(task.deadline_at, now),
            "hops": task.hops,
            "request": request,
        }))
    };
    let mut out = json!({});
    if want_assigned {
        out["assigned"] = Value::Array(assigned.iter().map(&describe).collect::<Result<_, _>>()?);
    }
    if want_requested {
        out["requested"] = Value::Array(requested.iter().map(&describe).collect::<Result<_, _>>()?);
    }
    Ok(out)
}
