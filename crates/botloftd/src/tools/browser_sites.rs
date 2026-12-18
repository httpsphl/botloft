//! Which sites a bot may use in its browser (spec 21.5): known ones, those
//! the owner allows when the bot's mode asks first, and never a file
//! outside its folders.

use botloft_core::chat::BROWSER_SITE_TOOL;
use botloft_core::ids::BotId;
use botloft_core::protocol::PermissionMode;
use serde_json::json;

use super::browser::Bot;
use super::calls::explain;
use crate::approvals::{self, Answer};
use crate::browser::{Session, sites};
use crate::state::Daemon;

const CONTROL_PORT: &str = "That address is the control port of a browser Botloft runs, which no \
    page may open, in any mode.";

/// Whether `url` is the DevTools port of a bot's browser, its own or
/// another crew's (spec 21.5).
fn control_port(daemon: &Daemon, url: &str) -> bool {
    sites::loopback_port(url).is_some_and(|port| daemon.browsers.devtools_ports().contains(&port))
}

/// Whether the bot may use `site`, asking the owner the first time when
/// its mode asks first (spec 21.5).
pub(super) async fn allowed(
    daemon: &Daemon,
    id: &BotId,
    generation: u64,
    bot: &Bot,
    site: &str,
    url: &str,
) -> Result<(), String> {
    if control_port(daemon, url) {
        return Err(CONTROL_PORT.to_owned());
    }
    if matches!(
        bot.mode,
        PermissionMode::Auto | PermissionMode::BypassPermissions
    ) {
        return Ok(());
    }
    let known = daemon
        .store()
        .browser_sites(id)
        .map_err(|err| explain(err.into()))?;
    if known.iter().any(|allowed| sites::covers(allowed, site))
        || daemon.approvals.this_turn.site(id, site)
    {
        return Ok(());
    }
    let input = json!({ "site": site, "url": url });
    match approvals::ask(daemon, id, generation, BROWSER_SITE_TOOL, &input, "").await {
        Some(Answer::Allowed { once: true, .. }) => {
            daemon.approvals.this_turn.allow_site(id, site);
            Ok(())
        }
        Some(Answer::Allowed { .. }) => {
            daemon
                .store()
                .allow_browser_site(id, site, daemon.clock.now_ms())
                .map_err(|err| explain(err.into()))?;
            Ok(())
        }
        Some(Answer::Denied { note }) => {
            let why = note.map_or_else(String::new, |note| format!(" They said: {note}"));
            Err(format!(
                "The owner did not allow {site} in your browser.{why} Go on without it and say in \
                 your reply what was left undone; if you need their decision, use ask_owner."
            ))
        }
        Some(Answer::Expired) => Err(format!(
            "The owner did not answer about {site} in time. Try again later or do without it."
        )),
        None => Err("Botloft could not ask the owner.".to_owned()),
    }
}

/// The page the bot is about to act on: a file outside its folders is
/// closed, and a site it may not use yet is asked about.
pub(super) async fn page_allowed(
    daemon: &Daemon,
    id: &BotId,
    generation: u64,
    bot: &Bot,
    session: &Session,
    url: &str,
) -> Result<(), String> {
    if sites::is_file(url) {
        return outside_file(session, bot, url).await;
    }
    if control_port(daemon, url) {
        let _ = session.open("about:blank").await;
        return Err(format!("{CONTROL_PORT} It was closed."));
    }
    match sites::site_of(url) {
        Some(site) => allowed(daemon, id, generation, bot, &site, url).await,
        None => Ok(()),
    }
}

pub(super) async fn outside_file(session: &Session, bot: &Bot, url: &str) -> Result<(), String> {
    if sites::file_allowed(url, &bot.folders) {
        return Ok(());
    }
    let _ = session.open("about:blank").await;
    Err(
        "That page is a file outside your folders, so it was closed. Open files only from your \
         own folder or the crew's work folder."
            .to_owned(),
    )
}
