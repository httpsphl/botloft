//! Asking a daemon on 127.0.0.1 whether it is up, over plain HTTP.

use std::io::{Read as _, Write as _};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::Path;
use std::time::{Duration, Instant};

use anyhow::bail;
use serde::Deserialize;

use crate::start_failure;

const TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Health {
    pub status: String,
    pub version: String,
    pub protocol: u32,
}

/// The daemon's `/health`, or `None` if nothing Botloft answers.
pub fn probe(port: u16) -> Option<Health> {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let mut stream = TcpStream::connect_timeout(&address, TIMEOUT).ok()?;
    stream.set_read_timeout(Some(TIMEOUT)).ok()?;
    stream.set_write_timeout(Some(TIMEOUT)).ok()?;
    let request = "GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
    stream.write_all(request.as_bytes()).ok()?;
    let mut response = Vec::new();
    stream.read_to_end(&mut response).ok()?;
    let response = String::from_utf8_lossy(&response);
    let (head, body) = response.split_once("\r\n\r\n")?;
    if !head.starts_with("HTTP/1.1 200") {
        return None;
    }
    serde_json::from_str::<Health>(body)
        .ok()
        .filter(|health| health.status == "ok")
}

/// Polls until `done` holds for the probe, or `limit` passes.
pub fn wait(port: u16, limit: Duration, done: impl Fn(Option<&Health>) -> bool) -> bool {
    let started = Instant::now();
    loop {
        if done(probe(port).as_ref()) {
            return true;
        }
        if started.elapsed() > limit {
            return false;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// Waits until a daemon of `version` answers, or says in
/// `start-failure.json` why it will not (spec 14): then the error is those
/// words, which the app shows to the owner in place of "nothing answered".
pub fn wait_started(home: &Path, port: u16, version: &str, limit: Duration) -> anyhow::Result<()> {
    let up = wait(port, limit, |health| {
        health.is_some_and(|health| health.version == version)
            || start_failure::read(home).is_some()
    });
    if let Some(failure) = start_failure::read(home) {
        bail!("{failure}");
    }
    if !up {
        bail!(
            "the daemon did not answer on 127.0.0.1:{port} within {} s. Another program may \
             use the port, or another botloftd may run with this data folder; its log is in \
             the logs folder",
            limit.as_secs()
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;

    use super::*;

    /// A port nothing listens on.
    fn closed_port() -> u16 {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).expect("bind");
        listener.local_addr().expect("address").port()
    }

    #[test]
    fn a_start_that_failed_answers_with_its_own_words() {
        let home = tempfile::tempdir().expect("home");
        let record = r#"{"reason":"data_update_failed","message":"Botloft could not update your data.",
            "detail":"no such table: nowhere","copy":null,"version":"0.0.1","at":1}"#;
        std::fs::write(home.path().join("start-failure.json"), record).expect("record");

        let asked = Instant::now();
        let failed = wait_started(
            home.path(),
            closed_port(),
            "0.0.1",
            Duration::from_secs(120),
        )
        .expect_err("it did not start");
        assert_eq!(failed.to_string(), "Botloft could not update your data.");
        assert!(
            asked.elapsed() < Duration::from_secs(60),
            "the record ends the wait"
        );
    }

    #[test]
    fn a_start_that_says_nothing_is_only_known_not_to_answer() {
        let home = tempfile::tempdir().expect("home");
        let failed = wait_started(home.path(), closed_port(), "0.0.1", Duration::ZERO)
            .expect_err("nothing answers");
        assert!(failed.to_string().contains("did not answer"), "{failed}");
    }
}
