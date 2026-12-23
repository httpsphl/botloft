//! How much of the owner's Antigravity plan is used (spec 30.3), from
//! `agy usage --json`, which costs nothing: each group of models has a week
//! and a 5-hour window of its own.

use std::io;
use std::path::Path;
use std::sync::Arc;

use botloft_core::protocol::{AccountUsage, AgentKind, AgentUsage, UsageWindow};
use serde_json::Value;
use tracing::debug;

use super::agy_cli;
use crate::state::Daemon;

/// A reading this new is not repeated.
const FRESH_MS: i64 = 5 * 60_000;
/// From this share used on, the usage is a warning.
const WARN_FROM: f64 = 0.8;
/// A window with less than this left is spent: `agy` gives a fraction.
const LEFT_MIN: f64 = 0.001;

/// Reads the usage in the background, when the last reading is old.
pub(super) fn refresh(daemon: &Arc<Daemon>) {
    let now = daemon.clock.now_ms();
    if !daemon.agy_usage_due(now, FRESH_MS) {
        return;
    }
    let daemon = Arc::clone(daemon);
    tokio::spawn(async move {
        read_now(&daemon).await;
    });
}

/// Reads the usage and keeps it; the last one stands when that fails.
pub(super) async fn read_now(daemon: &Arc<Daemon>) {
    let program = super::of(AgentKind::Agy).and_then(|agy| {
        agy.locate(&daemon.supervisor.program_setting(AgentKind::Agy), None)
            .ok()
    });
    let Some(program) = program else {
        return;
    };
    let read = tokio::task::spawn_blocking(move || read(&program)).await;
    match read {
        Ok(Ok(answer)) => {
            if let Some(usage) = parse(&answer, daemon.clock.now_ms()) {
                daemon.set_agent_usage(usage);
            }
        }
        Ok(Err(err)) => debug!("the Antigravity usage stays as it was: {err}"),
        Err(err) => debug!("the Antigravity usage was not read: {err}"),
    }
}

fn read(program: &Path) -> io::Result<Value> {
    // Only looks: it is no reason for `agy` to replace itself.
    let env = [("AGY_CLI_DISABLE_AUTO_UPDATE", "true")];
    let text = agy_cli::output(program, &["usage", "--json"], &env)?;
    serde_json::from_str(&text).map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))
}

/// When the limit that stops `model` ends, if one does: `Some(None)` when it
/// does not say. Every window of its group counts, and the last to end rules.
pub(super) fn spent(daemon: &Daemon, model: Option<&str>) -> Option<Option<i64>> {
    let now = daemon.clock.now_ms();
    let group = if model.is_some_and(|model| !model.starts_with("gemini")) {
        OTHERS
    } else {
        GEMINI
    };
    let usage = daemon
        .agent_usage()
        .into_iter()
        .find(|usage| usage.agent == AgentKind::Agy)?;
    let full: Vec<Option<i64>> = usage
        .usage
        .windows
        .iter()
        .filter(|window| window.model.as_deref() == Some(group))
        .filter(|window| window.utilization >= 1.0 - LEFT_MIN)
        // One that already ended is an old reading.
        .filter(|window| window.resets_at.is_none_or(|at| at > now))
        .map(|window| window.resets_at)
        .collect();
    (!full.is_empty()).then(|| full.into_iter().flatten().max())
}

/// The names of the two groups, as the usage dialog shows them.
const GEMINI: &str = "Gemini";
const OTHERS: &str = "Claude/GPT";

/// `None` when no window is there (an account with no limit to show).
fn parse(answer: &Value, now_ms: i64) -> Option<AgentUsage> {
    let groups = answer["command"]["data"]["groups"].as_array()?;
    let windows: Vec<UsageWindow> = groups
        .iter()
        .flat_map(|group| {
            let buckets = group["buckets"].as_array().map(Vec::as_slice);
            buckets
                .unwrap_or_default()
                .iter()
                .filter_map(move |bucket| {
                    let left = bucket["remaining_fraction"].as_f64()?;
                    Some(UsageWindow {
                        name: match bucket["window"].as_str() {
                            Some("weekly") => "seven_day".to_owned(),
                            Some("5h") => "five_hour".to_owned(),
                            other => other.unwrap_or("window").to_owned(),
                        },
                        utilization: (1.0 - left).clamp(0.0, 1.0),
                        resets_at: bucket["reset_time"].as_str().and_then(millis),
                        model: Some(group_name(group, bucket)),
                    })
                })
        })
        .collect();
    let most = windows
        .iter()
        .map(|window| window.utilization)
        .fold(None, |most: Option<f64>, used| {
            Some(most.map_or(used, |most| most.max(used)))
        })?;
    let status = if most >= 1.0 - LEFT_MIN {
        "rejected"
    } else if most >= WARN_FROM {
        "allowed_warning"
    } else {
        "allowed"
    };
    Some(AgentUsage {
        agent: AgentKind::Agy,
        plan: None,
        usage: AccountUsage {
            status: status.to_owned(),
            resets_at: windows
                .iter()
                .filter(|window| window.utilization >= most)
                .filter_map(|window| window.resets_at)
                .max(),
            windows,
            observed_at: now_ms,
            extra_usage: false,
            from_account: false,
        },
    })
}

fn group_name(group: &Value, bucket: &Value) -> String {
    match bucket["id"].as_str().and_then(|id| id.split('-').next()) {
        Some("gemini") => GEMINI.to_owned(),
        Some("3p") => OTHERS.to_owned(),
        _ => group["name"].as_str().unwrap_or("Antigravity").to_owned(),
    }
}

/// "2026-12-25T19:03:35Z" in Unix ms.
fn millis(text: &str) -> Option<i64> {
    Some(text.parse::<jiff::Timestamp>().ok()?.as_millisecond())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn each_group_has_its_week_and_its_five_hours() {
        // The shape the real `agy` 1.6.3 answered on 2026-12-23.
        let answer = json!({ "status": "SUCCESS", "command": { "name": "usage", "data": { "groups": [
            { "name": "Gemini Models", "buckets": [
                { "id": "gemini-weekly", "window": "weekly", "remaining_fraction": 0.6,
                  "reset_time": "2026-12-25T19:03:35Z" },
                { "id": "gemini-5h", "window": "5h", "remaining_fraction": 0.0,
                  "reset_time": "2026-12-23T10:31:09Z" },
            ] },
            { "name": "Claude and GPT models", "buckets": [
                { "id": "3p-weekly", "window": "weekly", "remaining_fraction": 1 },
            ] },
        ] } } });
        let usage = parse(&answer, 7).expect("usage");
        assert_eq!(usage.agent, AgentKind::Agy);
        assert_eq!(usage.usage.status, "rejected");
        let windows = &usage.usage.windows;
        let names: Vec<(&str, Option<&str>)> = windows
            .iter()
            .map(|window| (window.name.as_str(), window.model.as_deref()))
            .collect();
        assert_eq!(
            names,
            [
                ("seven_day", Some("Gemini")),
                ("five_hour", Some("Gemini")),
                ("seven_day", Some("Claude/GPT")),
            ]
        );
        assert!((windows[0].utilization - 0.4).abs() < 1e-9);
        assert_eq!(windows[1].resets_at, Some(1_798_021_869_000));
        assert_eq!(usage.usage.resets_at, windows[1].resets_at);
        assert_eq!(windows[2].resets_at, None);
    }

    #[test]
    fn an_answer_without_windows_is_no_usage() {
        assert!(parse(&json!({ "status": "ERROR" }), 0).is_none());
        let none = json!({ "command": { "data": { "groups": [] } } });
        assert!(parse(&none, 0).is_none());
    }
}
