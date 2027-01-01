//! The task Botloft asks for at claude.ai (spec 54.6): the exact input of
//! Claude Code's `RemoteTrigger`, and whether what the server says it has
//! is what was asked.

use botloft_core::ids::RoutineId;
use botloft_core::protocol::Schedule;
use botloft_store::BotRecord;
use jiff::Timestamp;
use jiff::tz::TimeZone;
use serde_json::{Map, Value, json};

/// What the task may do by itself. Nothing of the owner's is among them.
const TOOLS: [&str; 8] = [
    "Bash",
    "Read",
    "Write",
    "Edit",
    "Glob",
    "Grep",
    "WebSearch",
    "WebFetch",
];

/// When the task runs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum When {
    /// A 5-field cron, in the routine's zone.
    Cron(String),
    /// Once, Unix ms.
    Once(i64),
}

/// A task, whole.
pub struct Task {
    pub name: String,
    pub when: When,
    pub timezone: String,
    pub text: String,
    /// The repository's page, without `.git`.
    pub repo: String,
    pub environment: String,
    /// A version's id; `None` leaves the account's default.
    pub model: Option<String>,
    pub enabled: bool,
}

/// The input that makes the task, with none of the account's connectors.
pub fn create(task: &Task) -> Value {
    let mut body = body(task);
    body.insert("clear_mcp_connections".into(), json!(true));
    json!({ "action": "create", "body": body })
}

/// The input that makes the task `id` be `task`. Its connectors stay as the
/// owner left them on the site.
pub fn change(id: &str, task: &Task) -> Value {
    json!({ "action": "update", "trigger_id": id, "body": body(task) })
}

/// The input that switches the task `id` on or off.
pub fn switch(id: &str, on: bool) -> Value {
    json!({ "action": "update", "trigger_id": id, "body": { "enabled": on } })
}

fn body(task: &Task) -> Map<String, Value> {
    let mut session = Map::new();
    if let Some(model) = &task.model {
        session.insert("model".into(), json!(model));
    }
    session.insert(
        "sources".into(),
        json!([{ "git_repository": { "url": task.repo } }]),
    );
    session.insert("allowed_tools".into(), json!(TOOLS));
    let mut body = Map::new();
    body.insert("name".into(), json!(task.name));
    match &task.when {
        When::Cron(expr) => {
            let cron = format!("CRON_TZ={} {expr}", task.timezone);
            body.insert("cron_expression".into(), json!(cron));
        }
        When::Once(at) => {
            body.insert("run_once_at".into(), json!(utc(*at)));
        }
    }
    body.insert("enabled".into(), json!(task.enabled));
    body.insert(
        "job_config".into(),
        json!({ "ccr": {
            "environment_id": task.environment,
            "product_surface": "PRODUCT_SURFACE_CODE_REMOTE",
            "session_context": session,
            "events": [{ "data": {
                "uuid": uuid(),
                "session_id": "",
                "type": "user",
                "parent_tool_use_id": null,
                "message": { "role": "user", "content": task.text },
            } }],
        } }),
    );
    body
}

/// Whether the task the server has is the one `input` asked for, field by
/// field. Only what was asked is looked at.
pub fn matches(input: &Value, trigger: &Value) -> bool {
    let asked = &input["body"];
    let same = |field: &str| {
        asked
            .get(field)
            .is_none_or(|value| *value == trigger[field])
    };
    let id = input["trigger_id"]
        .as_str()
        .is_none_or(|id| trigger["id"] == *id);
    let once = asked["run_once_at"].as_str().is_none_or(|at| {
        let there = trigger["run_once_at"].as_str();
        let instant = |text: &str| text.parse::<Timestamp>().ok().map(Timestamp::as_second);
        there.and_then(instant) == instant(at)
    });
    let bare = asked["clear_mcp_connections"] != true
        || trigger["mcp_connections"]
            .as_array()
            .is_none_or(Vec::is_empty);
    let job = |of: &Value| {
        let job = &of["job_config"]["ccr"];
        (
            job["environment_id"].clone(),
            job["session_context"]["sources"].clone(),
            job["events"][0]["data"]["message"]["content"].clone(),
        )
    };
    let work = asked.get("job_config").is_none() || job(asked) == job(trigger);
    id && same("name") && same("cron_expression") && same("enabled") && once && bare && work
}

/// What the task is told: whose work it is, where the result goes, and the
/// owner's request, whole.
pub fn text(routine: &RoutineId, bot: &BotRecord, prompt: &str) -> String {
    format!(
        "Botloft routine {routine}, for the agent in agents/{slug}.\n\n\
         Read CLAUDE.md and agents/{slug}/instructions.md first, then do the request below. \
         Write the result in result.md, commit only that file and push it to a new branch named \
         {BRANCH}{routine}-<time>, where <time> is now in UTC as YYYYMMDD-HHMMSS.\n\n\
         The request, in the owner's own words:\n\n{prompt}",
        slug = bot.slug,
    )
}

/// How the branch of a result begins, before the routine's id.
pub const BRANCH: &str = "claude/botloft-";

/// The cron a schedule is in the cloud, when it is one (spec 54.4). An
/// interval counts from `now`.
pub fn cron_of(schedule: &Schedule, timezone: &str, now: i64) -> Option<String> {
    match schedule {
        Schedule::Weekly { days, time } => {
            let (hour, minute) = time.split_once(':')?;
            let (hour, minute): (u8, u8) = (hour.parse().ok()?, minute.parse().ok()?);
            let mut days: Vec<u8> = days.iter().map(|day| day % 7).collect();
            days.sort_unstable();
            days.dedup();
            let days = if days.len() == 7 {
                "*".to_owned()
            } else {
                list(days)
            };
            Some(format!("{minute} {hour} * * {days}"))
        }
        Schedule::Interval { minutes } => {
            let every = u8::try_from(minutes / 60).ok()?;
            if !divides_the_day(*minutes) {
                return None;
            }
            let tz = TimeZone::get(timezone).ok()?;
            let local = tz.to_datetime(Timestamp::from_millisecond(now).ok()?);
            let first = u8::try_from(local.hour()).ok()? % every;
            let hours = list((first..24).step_by(usize::from(every)));
            Some(format!("{} {hours} * * *", local.minute()))
        }
        Schedule::Cron { expr } => Some(expr.split_whitespace().collect::<Vec<_>>().join(" ")),
        _ => None,
    }
}

/// Whole hours that fit the day an exact number of times.
pub fn divides_the_day(minutes: u32) -> bool {
    minutes > 0 && minutes.is_multiple_of(60) && 1440u32.is_multiple_of(minutes)
}

fn list(numbers: impl IntoIterator<Item = u8>) -> String {
    let numbers: Vec<String> = numbers.into_iter().map(|n| n.to_string()).collect();
    numbers.join(",")
}

fn utc(at: i64) -> String {
    Timestamp::from_millisecond(at)
        .map(|at| at.strftime("%Y-%m-%dT%H:%M:%SZ").to_string())
        .unwrap_or_default()
}

/// A random UUID (version 4), lowercase.
fn uuid() -> String {
    let mut bytes = [0u8; 16];
    // Only has to differ from the others: without randomness the clock does.
    if getrandom::fill(&mut bytes).is_err() {
        bytes = Timestamp::now().as_nanosecond().to_le_bytes();
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = hex::encode(bytes);
    format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::routines::schedule::at;

    fn task(when: When) -> Task {
        Task {
            name: "News".into(),
            when,
            timezone: "America/Sao_Paulo".into(),
            text: "Say \"hi\", às 9h: $HOME C:\\x\n{1}".into(),
            repo: "https://github.com/ana/tasks".into(),
            environment: "env_1".into(),
            model: Some("claude-haiku-5-5".into()),
            enabled: true,
        }
    }

    /// The server's answer to `input`, with what it adds.
    fn answered(input: &Value) -> Value {
        let mut trigger = input["body"].clone();
        trigger["id"] = json!("trig_1");
        trigger["mcp_connections"] = json!([]);
        trigger["next_run_at"] = json!("2027-01-01T12:00:00Z");
        let job = &mut trigger["job_config"]["ccr"];
        job.as_object_mut().expect("job").remove("product_surface");
        trigger
    }

    #[test]
    fn a_schedule_is_a_cron_only_when_it_is_the_same_times() {
        let now = at("UTC", 2026, 10, 1, 13, 20);
        let cron = |schedule| cron_of(&schedule, "UTC", now);
        let weekly = |days: &[u8]| Schedule::Weekly {
            days: days.to_vec(),
            time: "09:05".into(),
        };
        // Sunday is 7 here and 0 there.
        assert_eq!(cron(weekly(&[7, 1])).as_deref(), Some("5 9 * * 0,1"));
        assert_eq!(
            cron(weekly(&[1, 2, 3, 4, 5, 6, 7])).as_deref(),
            Some("5 9 * * *")
        );
        let every = |minutes| cron(Schedule::Interval { minutes });
        assert_eq!(every(360).as_deref(), Some("20 1,7,13,19 * * *"));
        assert_eq!(every(1440).as_deref(), Some("20 13 * * *"));
        for uneven in [90, 300, 2880] {
            assert_eq!(every(uneven), None, "{uneven}");
        }
        assert_eq!(cron(Schedule::Manual), None);
    }

    #[test]
    fn only_the_task_that_was_asked_for_matches() {
        let input = create(&task(When::Cron("0 9 * * 1".into())));
        let good = answered(&input);
        assert!(matches(&input, &good));
        for (path, other) in [
            ("/enabled", json!(false)),
            ("/cron_expression", json!("0 9 * * 1")),
            ("/mcp_connections", json!([{ "name": "Gmail" }])),
            (
                "/job_config/ccr/events/0/data/message/content",
                json!("Other"),
            ),
            (
                "/job_config/ccr/session_context/sources/0/git_repository/url",
                json!("https://github.com/bob/tasks"),
            ),
        ] {
            let mut bad = good.clone();
            *bad.pointer_mut(path).expect(path) = other;
            assert!(!matches(&input, &bad), "{path}");
        }
        // Switched off is what `enabled` says, whatever else is there.
        let off = switch("trig_1", false);
        assert!(!matches(&off, &good));
        assert!(matches(&off, &json!({ "id": "trig_1", "enabled": false })));
        assert!(!matches(&off, &json!({ "id": "trig_2", "enabled": false })));
    }

    #[test]
    fn one_time_is_the_same_instant_however_it_is_written() {
        let input = create(&task(When::Once(at("UTC", 2026, 10, 2, 9, 0))));
        assert_eq!(input["body"]["run_once_at"], "2026-10-02T09:00:00Z");
        let mut there = answered(&input);
        there["run_once_at"] = json!("2026-10-02T09:00:00.000000+00:00");
        assert!(matches(&input, &there));
        there["run_once_at"] = json!("2026-10-02T10:00:00Z");
        assert!(!matches(&input, &there));
    }

    #[test]
    fn a_uuid_is_a_lowercase_version_four() {
        let id = uuid();
        assert_eq!(id.len(), 36);
        assert_eq!(&id[14..15], "4");
        assert_ne!(id, uuid());
    }
}
