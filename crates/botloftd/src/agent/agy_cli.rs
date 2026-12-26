//! One-off runs of `agy` that only ask it something (spec 30.3).

use std::io::{self, BufRead, BufReader};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use crate::platform::ProcessJob;
use crate::runtime::claude::finish;

/// How long an answer may take; it asks Google's servers.
const LIMIT: Duration = Duration::from_secs(30);

/// Whether someone is signed in: `agy login --status` is documented to end
/// with 0 when so and with 1 when not (spec 19).
pub(super) fn signed_in(program: &Path) -> io::Result<bool> {
    let mut command = Command::new(program);
    command
        .args(["login", "--status"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    crate::platform::as_agent(&mut command);
    ProcessJob::prepare(&mut command);
    match finish(&mut command.spawn()?, LIMIT)?.code() {
        Some(0) => Ok(true),
        Some(1) => Ok(false),
        other => Err(io::Error::other(format!(
            "`agy login --status` ended with {other:?}"
        ))),
    }
}

/// What `agy <args>` prints. Any run of `agy` may start its own updater
/// (spec 19), which outlives it: it is not put in a job that would end both,
/// and its output is not waited for past the end of `agy` itself.
pub(super) fn output(program: &Path, args: &[&str], env: &[(&str, &str)]) -> io::Result<String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .envs(env.iter().copied())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    crate::platform::as_agent(&mut command);
    ProcessJob::prepare(&mut command);
    let mut child = command.spawn()?;
    let stdout = child.stdout.take();
    let (lines, said) = mpsc::channel::<String>();
    thread::spawn(move || {
        for line in stdout
            .into_iter()
            .flat_map(|out| BufReader::new(out).lines())
        {
            if !line.is_ok_and(|line| lines.send(line).is_ok()) {
                break;
            }
        }
    });
    let ended = finish(&mut child, LIMIT)?;
    if !ended.success() {
        return Err(io::Error::other(format!(
            "`agy {}` did not work; it may not be signed in",
            args.first().unwrap_or(&"")
        )));
    }
    let mut text = String::new();
    while let Ok(line) = said.recv_timeout(Duration::from_millis(500)) {
        text.push_str(&line);
        text.push('\n');
    }
    Ok(text)
}
