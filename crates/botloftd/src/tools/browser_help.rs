//! A bot asking the owner for a hand in its browser (spec 21.10): the
//! request in the chat, and the owner taking over until they are done. When
//! it is to sign in to a site, the owner may save the login instead, and
//! the bot has it from then on (spec 35.7).

use botloft_core::chat::BROWSER_HELP_TOOL;
use botloft_core::ids::BotId;
use serde_json::json;
use tracing::debug;

use super::browser::{Bot, Reply, switched};
use super::browser_reply::answer;
use crate::approvals::{self, Answer};
use crate::browser::{Call, OWNER_WAIT, Session, sites};
use crate::state::Daemon;

/// A site asking to sign in again this soon after the owner saved its login
/// does not take a copied one: it keeps more than cookies, or ties the login
/// to one browser.
const JUST_SAVED_MS: i64 = 15 * 60 * 1000;

/// `browser_ask_owner`: asks, waits, and answers with the page as it is then.
pub(super) async fn run(
    daemon: &Daemon,
    id: &BotId,
    generation: u64,
    bot: &Bot,
    call: &Call<'_>,
    task: &str,
    sign_in: Option<String>,
) -> Result<Reply, String> {
    let session = call.running().ok_or(
        "Your browser is not open. Open the page where you need the owner with browser_open \
         first.",
    )?;
    let asked = Asked::about(daemon, &session, task, sign_in).await;
    let saved = asked.saved_at(daemon, id);
    asked.wait(daemon, id, generation, saved).await?;
    // What they did last reaches the browser before the bot reads it.
    daemon.browsers.wait_for_owner(id, OWNER_WAIT).await;
    let session = call.running().ok_or(
        "The owner is done, but your browser closed meanwhile: they may have used it in a \
         window of its own. Open the page again with browser_open; the logins they made \
         stay.",
    )?;
    let mut notes = Vec::new();
    match &asked.sign_in {
        Some(place) if asked.saved_at(daemon, id) > saved => {
            // The page open still shows the way in: it is from before the login.
            if let Err(err) = session.open(&place.address).await {
                debug!(bot = %id, "browser: the page did not open again: {err}");
            }
            notes.push(format!(
                "The owner signed in to {} and saved the login in Botloft: you have it now, \
                 and it stays for the next times. This is the page, opened again.",
                place.site
            ));
        }
        _ => notes
            .push("The owner is done and gave your browser back. This is the page now.".to_owned()),
    }
    notes.extend(switched(session.take_switched()).into_iter().flatten());
    answer(&session, bot, 0, Some(notes)).await
}

/// Where the owner can sign in for the bot.
struct Place {
    site: String,
    address: String,
}

/// What the bot asks for, on which page.
struct Asked<'a> {
    task: &'a str,
    url: String,
    sign_in: Option<Place>,
}

impl<'a> Asked<'a> {
    /// `sign_in` is the site the bot named; without it, a page with a
    /// password field says it itself. On a server nobody sits at a window
    /// to sign in (spec 42.2).
    async fn about(
        daemon: &Daemon,
        session: &Session,
        task: &'a str,
        sign_in: Option<String>,
    ) -> Self {
        let url = session
            .lock()
            .active()
            .map(|tab| tab.url.clone())
            .unwrap_or_default();
        let here = sites::site_of(&url);
        let site = match sign_in {
            _ if daemon.server => None,
            Some(site) => Some(site),
            None if session.asks_to_sign_in().await => here.clone(),
            None => None,
        };
        let sign_in = site.map(|site| {
            // Sent to another site to sign in, its page is no way into this one.
            let address = if here.is_some_and(|here| sites::covers(&site, &here)) {
                url.clone()
            } else {
                format!("https://{site}/")
            };
            Place { site, address }
        });
        Self { task, url, sign_in }
    }

    /// When the owner last signed in to the login the bot has for the site.
    fn saved_at(&self, daemon: &Daemon, id: &BotId) -> Option<i64> {
        let place = self.sign_in.as_ref()?;
        let store = daemon.store();
        let has = store.bot_site_logins(id).ok()?;
        let logins = store.site_logins().ok()?;
        logins
            .into_iter()
            .filter(|login| sites::covers(&login.site, &place.site) && has.contains(&login.site))
            .map(|login| login.signed_at)
            .max()
    }

    /// Asks the owner and waits. `Ok` once it is done.
    async fn wait(
        &self,
        daemon: &Daemon,
        id: &BotId,
        generation: u64,
        saved: Option<i64>,
    ) -> Result<(), String> {
        let now = daemon.clock.now_ms();
        let sign_in = self.sign_in.as_ref().map(|place| {
            json!({
                "site": place.site,
                "address": place.address,
                "keptOut": saved.is_some_and(|at| now - at < JUST_SAVED_MS),
            })
        });
        let input = json!({
            "task": self.task,
            "url": self.url,
            "site": sites::site_of(&self.url),
            "signIn": sign_in,
        });
        let site = self.sign_in.as_ref().map(|place| place.site.as_str());
        let asking = daemon.browsers.asking(id, self.task, site);
        let opened = |approval: &_| asking.opened(approval);
        let answer = approvals::ask_with(
            daemon,
            id,
            generation,
            BROWSER_HELP_TOOL,
            &input,
            "",
            opened,
        )
        .await;
        drop(asking);
        outcome(answer)
    }
}

/// `Ok` when the owner did it; otherwise what the bot does without them.
fn outcome(answer: Option<Answer>) -> Result<(), String> {
    match answer {
        Some(Answer::Allowed { .. }) => Ok(()),
        Some(Answer::Denied { note }) => {
            let why = note.map_or_else(String::new, |note| format!(" They said: {note}"));
            Err(format!(
                "The owner did not do it.{why} Go on without it and say in your reply what was \
                 left undone; if you need their decision, use ask_owner."
            ))
        }
        Some(Answer::Expired) => Err(
            "The owner did not come in time. Tell them in the chat what you need and ask again \
             later."
                .to_owned(),
        ),
        None => Err("Botloft could not ask the owner.".to_owned()),
    }
}
