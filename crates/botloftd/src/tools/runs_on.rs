//! Where a new bot runs, for the tools that make one (spec 30.6): the
//! `runs_on` argument, out of the engines the owner has on. With only one on
//! there is nothing to choose, so the argument is not shown.

use botloft_core::protocol::{AgentKind, EnginesOn};
use serde_json::{Value, json};

use super::model::engine;
use crate::service::bots::default_agent;
use crate::state::Daemon;

/// The argument's names in `suggest_bot` and in `build`'s steps.
const RUNS_ON: &str = "runs_on";
const LEAD_RUNS_ON: &str = "lead_runs_on";

/// The argument's schema, with every engine; `narrow` leaves the ones on.
pub(super) fn schema() -> Value {
    json!({
        "type": "string",
        "enum": EnginesOn::ALL.map(engine),
        "description": "The engine it runs on. Only when the owner said which one they want or \
            the work needs that one; the owner's own choice for new bots when absent. `model` \
            is only for Claude Code, and `effort` not for Antigravity.",
    })
}

/// Leaves in the schemas the engines that are on, or takes the argument out
/// when there is only one.
pub(super) fn narrow(schema: &mut Value, on: EnginesOn) {
    match schema {
        Value::Object(fields) => {
            for name in [RUNS_ON, LEAD_RUNS_ON] {
                if on.kinds().count() < 2 {
                    fields.remove(name);
                } else if let Some(argument) = fields.get_mut(name) {
                    argument["enum"] = on.kinds().map(engine).collect();
                }
            }
            fields.values_mut().for_each(|inner| narrow(inner, on));
        }
        Value::Array(list) => list.iter_mut().for_each(|inner| narrow(inner, on)),
        _ => {}
    }
}

/// The engine `asked` for, by the name the owner calls it or the app's own
/// word; without it, the owner's choice for new bots.
pub(super) fn choose(daemon: &Daemon, asked: Option<&str>) -> Result<AgentKind, String> {
    let Some(asked) = asked.map(str::trim).filter(|asked| !asked.is_empty()) else {
        return Ok(default_agent(daemon));
    };
    let on = daemon.supervisor.engines();
    let names = || on.kinds().map(engine).collect::<Vec<_>>().join(", ");
    let kind = EnginesOn::ALL
        .into_iter()
        .find(|kind| {
            asked.eq_ignore_ascii_case(engine(*kind)) || asked.eq_ignore_ascii_case(kind.as_str())
        })
        .ok_or_else(|| format!("runs_on must be one of: {}", names()))?;
    if on.has(kind) {
        Ok(kind)
    } else {
        Err(format!(
            "{} is off, so no bot can start on it; the owner has on: {}. They switch it on in \
             Settings > Agents.",
            engine(kind),
            names(),
        ))
    }
}

/// The engine as a plan or a suggestion keeps it for the owner's card, once
/// chosen: nothing with only one on, where there is nothing to show.
pub(super) fn kept(daemon: &Daemon, kind: AgentKind) -> Option<String> {
    let several = daemon.supervisor.engines().kinds().count() > 1;
    several.then(|| kind.as_str().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tool_names_only_the_engines_that_are_on() {
        let whole = json!({ "steps": { "items": { "oneOf": [
            { "properties": { "lead_runs_on": schema() } },
            { "properties": { "runs_on": schema(), "name": {} } },
        ] } } });
        let mut two = whole.clone();
        let on = EnginesOn::NONE
            .with(AgentKind::Codex)
            .with(AgentKind::Claude);
        narrow(&mut two, on);
        let shapes = &two["steps"]["items"]["oneOf"];
        let names = json!(["Claude Code", "Codex"]);
        assert_eq!(shapes[0]["properties"]["lead_runs_on"]["enum"], names);
        assert_eq!(shapes[1]["properties"]["runs_on"]["enum"], names);

        let mut one = whole;
        narrow(&mut one, EnginesOn::NONE.with(AgentKind::Agy));
        let shapes = &one["steps"]["items"]["oneOf"];
        assert_eq!(shapes[0]["properties"], json!({}));
        assert_eq!(shapes[1]["properties"], json!({ "name": {} }));
    }
}
