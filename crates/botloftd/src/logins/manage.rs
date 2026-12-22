//! Choosing which agents have a saved login, and removing a login (spec
//! 35.2).

use std::collections::BTreeSet;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    LoginList, LoginRefusal, LoginRefused, LoginsShareParams, LoginsShareResult, LoginsSiteParams,
};
use serde_json::Value;
use tracing::{debug, warn};

use super::{arrived, change, changed, list, logins_cookies, rules, run, saved};
use crate::browser::{BrowserError, CookieChange};
use crate::service::{ApiError, ApiResult, bots, permissions};
use crate::state::Daemon;

/// `logins.share`: the agents in `give` get the login and the ones in `take`
/// lose it (spec 35.2). One agent's browser refusing leaves that agent as it
/// was, and the others go on.
pub fn share(daemon: &Daemon, params: LoginsShareParams) -> ApiResult<LoginsShareResult> {
    run(share_now(daemon, params))
}

async fn share_now(daemon: &Daemon, params: LoginsShareParams) -> ApiResult<LoginsShareResult> {
    {
        let store = daemon.store();
        for bot in &params.give {
            bots::active(&store, bot)?;
        }
    }
    saved(daemon, &params.site)?;
    let _turn = daemon.logins.turn().await?;
    // Read after the wait: the change before this one may have moved it.
    let site = saved(daemon, &params.site)?;
    let refused = set_agents(daemon, &site, &params.give, &params.take).await?;
    let login = list(daemon)?
        .logins
        .into_iter()
        .find(|login| login.site == site)
        .ok_or_else(|| ApiError::NotFound(format!("login {site}")))?;
    Ok(LoginsShareResult { login, refused })
}

/// Gives the login of `site` to the agents of `give` without it and takes it
/// from those of `take` that have it, telling the apps after each one. The
/// caller has the logins profile.
async fn set_agents(
    daemon: &Daemon,
    site: &str,
    give: &[BotId],
    take: &[BotId],
) -> ApiResult<Vec<LoginRefused>> {
    let had = daemon.store().site_login_bots(site)?;
    let gets: BTreeSet<&BotId> = give.iter().filter(|bot| !had.contains(bot)).collect();
    let loses = had
        .iter()
        .filter(|bot| take.contains(bot) && !give.contains(bot));
    let mut refused = Vec::new();
    if !gets.is_empty() {
        let cookies = logins_cookies(daemon, site).await?;
        if cookies.is_empty() {
            return Err(ApiError::Rule {
                reason: "login_gone",
                message: format!("the login to {site} is gone: sign in again"),
            });
        }
        for bot in gets {
            match change(daemon, bot, CookieChange::Set(cookies.clone())).await? {
                Ok(()) => {
                    gave(daemon, bot, site)?;
                    arrived(daemon, bot, site);
                }
                Err(err) => refused.push(refusal(bot, &err)),
            }
        }
    }
    for bot in loses {
        match change(daemon, bot, CookieChange::Clear(site.to_owned())).await? {
            Ok(()) => {
                daemon.store().take_site_login(bot, site)?;
                debug!(bot = %bot, "logins: took a login back");
                rules::refresh(daemon, bot);
                changed(daemon, None, None);
            }
            Err(err) => refused.push(refusal(bot, &err)),
        }
    }
    Ok(refused)
}

/// The agent's browser has the login: it is its own from now on, and the
/// site needs no approval.
pub(super) fn gave(daemon: &Daemon, bot: &BotId, site: &str) -> ApiResult<()> {
    let now = daemon.clock.now_ms();
    daemon.store().give_site_login(bot, site, now)?;
    daemon.store().allow_browser_site(bot, site, now)?;
    permissions::sites_changed(daemon, bot)?;
    debug!(bot = %bot, "logins: gave a login");
    rules::refresh(daemon, bot);
    changed(daemon, None, None);
    Ok(())
}

fn refusal(bot: &BotId, err: &BrowserError) -> LoginRefused {
    warn!(bot = %bot, "logins: an agent's browser did not take the change: {err}");
    LoginRefused {
        bot_id: bot.clone(),
        why: match err {
            BrowserError::InWindow => LoginRefusal::Window,
            BrowserError::Busy => LoginRefusal::Busy,
            _ => LoginRefusal::Browser,
        },
    }
}

/// `logins.remove`: every agent that had the login is signed out of the
/// site, the logins profile too, and the login is forgotten. An agent whose
/// browser refuses keeps the login, and so does the list.
pub fn remove(daemon: &Daemon, params: LoginsSiteParams) -> ApiResult<LoginList> {
    run(remove_now(daemon, params))
}

async fn remove_now(daemon: &Daemon, params: LoginsSiteParams) -> ApiResult<LoginList> {
    let site = saved(daemon, &params.site)?;
    let _turn = daemon.logins.turn().await?;
    let had = daemon.store().site_login_bots(&site)?;
    let refused = set_agents(daemon, &site, &[], &had).await?;
    if let Some(first) = refused.first() {
        return Err(still_in_use(first));
    }
    let profile = daemon.browsers.logins_profile();
    let left: Result<Vec<Value>, BrowserError> = daemon
        .browsers
        .profile_cookies(&profile, Some(CookieChange::Clear(site.clone())))
        .await;
    left.map_err(super::browser_error)?;
    daemon.store().delete_site_login(&site)?;
    changed(daemon, None, None);
    list(daemon)
}

fn still_in_use(refused: &LoginRefused) -> ApiError {
    ApiError::Rule {
        reason: match refused.why {
            LoginRefusal::Window => "agent_window",
            LoginRefusal::Busy => "agent_busy",
            LoginRefusal::Browser => "agent_browser",
        },
        message: format!(
            "{} still has the login: its browser is in use",
            refused.bot_id
        ),
    }
}
