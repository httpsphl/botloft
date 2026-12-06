//! `build` (spec 36.4, 36.8): the Maker builds crews, their bots and
//! routines in one go, and changes the crews that already exist. The owner checks the plan in the Maker's chat, may change or
//! leave out any part, and builds it; the call waits for that, like a
//! permission request. With "build without asking" on, it builds at once.
//! Either way the owner can undo it for a week.

mod apply;
mod existing;
mod lookup;
pub(crate) mod plan;
mod schema;
mod schema_existing;
mod undo;

use botloft_core::chat::BUILD_TOOL;
use botloft_core::ids::{ApprovalId, BotId};
use serde_json::{Value, json};

use self::plan::Plan;
use super::calls::{explain, parse, tool_result};
use crate::approvals::{self, Answer};
use crate::service::{ApiError, ApiResult, main_assistant, maker};
use crate::state::Daemon;

pub const BUILD: &str = "build";
pub(super) use self::schema::tool;
pub(crate) use self::undo::undo_changes;

pub(super) async fn build(
    daemon: &Daemon,
    bot: &BotId,
    generation: u64,
    arguments: Value,
) -> Value {
    tool_result(run(daemon, bot, generation, arguments).await)
}

async fn run(
    daemon: &Daemon,
    bot: &BotId,
    generation: u64,
    arguments: Value,
) -> Result<Value, String> {
    let is_maker = maker::is_maker(&daemon.store(), bot).map_err(explain)?;
    if !is_maker && !main_assistant::is_main(&daemon.store(), bot).map_err(explain)? {
        return Err(
            "only the Maker and the owner's main assistant build crews; the owner asks one \
             of them"
                .to_owned(),
        );
    }
    let mut plan: Plan = parse(arguments)?;
    plan::resolve(daemon, &mut plan)?;
    plan::check(daemon, &plan)?;
    if waiting_build(daemon, bot)? {
        return Err(
            "another plan of yours still waits for the owner; wait for their answer".to_owned(),
        );
    }
    // Archiving and deleting always ask (spec 36.4).
    // Only the Maker: the main assistant always shows its plan first.
    if is_maker && daemon.settings.get().maker_builds_without_asking && !existing::takes_away(&plan)
    {
        let (_, report) = apply::build(daemon, bot, None, &plan)?;
        return Ok(built(
            report,
            "The owner lets you build without asking, so it was built at once: tell them what \
             you built, and that they can undo it from your chat for a week.",
        ));
    }

    let input = serde_json::to_value(&plan).map_err(|err| err.to_string())?;
    let mut opened: Option<ApprovalId> = None;
    let answer = approvals::ask_with(daemon, bot, generation, BUILD_TOOL, &input, "", |id| {
        opened = Some(id.clone());
    })
    .await;
    match answer {
        Some(Answer::Allowed { input, .. }) => {
            let (plan, how) = match input {
                None => (plan, "The owner built it as you planned."),
                Some(changed) => (
                    serde_json::from_str::<Plan>(&changed)
                        .map_err(|err| format!("the owner's changes could not be read: {err}"))?,
                    "The owner changed the plan before building it: only what is listed here \
                     was built.",
                ),
            };
            let (_, report) = apply::build(daemon, bot, opened, &plan)?;
            Ok(built(report, how))
        }
        Some(Answer::Denied { note }) => {
            let why = note.map_or_else(String::new, |note| format!(" They said: {note}"));
            Ok(json!({
                "built": false,
                "note": format!("The owner did not build this plan.{why} Nothing was made."),
            }))
        }
        Some(Answer::Expired) => Ok(json!({
            "built": false,
            "note": "The owner did not answer in time. Nothing was made; offer it again later.",
        })),
        None => Err("Botloft could not ask the owner.".to_owned()),
    }
}

fn built(report: Value, how: &str) -> Value {
    json!({
        "built": true,
        "crews": report["crews"],
        "changes": report["changes"],
        "note": format!(
            "{how} New crews start now, each with its chief; changed bots run with their new \
             instructions, model and effort when they next start. Tell the owner to open a crew \
             and talk to its chief: you do not do the crews' work."
        ),
    })
}

/// Whether a plan of the Maker still waits for the owner.
fn waiting_build(daemon: &Daemon, bot: &BotId) -> Result<bool, String> {
    let store = daemon.store();
    for id in store
        .pending_approvals(bot)
        .map_err(|err| err.to_string())?
    {
        let record = store.approval(&id).map_err(|err| err.to_string())?;
        if record.is_some_and(|record| record.approval.tool_name == BUILD_TOOL) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Checks the plan as the owner changed it, before the request settles: a
/// problem keeps the card open (spec 36.4).
pub(crate) fn check_changed(daemon: &Daemon, changed: &str) -> ApiResult<String> {
    let plan: Plan = serde_json::from_str(changed).map_err(|err| {
        ApiError::validation(format!("the changed plan could not be read: {err}"))
    })?;
    plan::check(daemon, &plan).map_err(ApiError::validation)?;
    serde_json::to_string(&plan).map_err(|err| ApiError::validation(err.to_string()))
}
