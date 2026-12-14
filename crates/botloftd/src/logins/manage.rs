//! Choosing which agents have a saved login, and removing a login (spec
//! 35.2).

use std::collections::HashSet;

use botloft_core::ids::BotId;
use botloft_core::protocol::{LoginList, LoginsShareParams, LoginsSiteParams, SiteLogin};
use tracing::debug;

use super::{browser_error, change, changed, list, logins_cookies, rules, run, saved};
use crate::browser::CookieChange;
use crate::service::{ApiError, ApiResult, bots, permissions};
use crate::state::Daemon;

/// No agent whose browser is open in a window: its profile is in use.
fn none_in_window(daemon: &Daemon, bots: &[BotId]) -> ApiResult<()> {
    let store = daemon.store();
    for bot in bots {
        if daemon.browsers.in_window(bot) {
            let name = store
                .bot(bot)?
                .map(|record| record.name)
                .unwrap_or_default();
            return Err(ApiError::Conflict(format!(
                "{name}'s browser is open in a window: close it first"
            )));
        }
    }
    Ok(())
}

/// `logins.share`: the agents in `botIds` have the login, the others lose
/// it (spec 35.2).
pub fn share(daemon: &Daemon, params: LoginsShareParams) -> ApiResult<SiteLogin> {
    run(share_now(daemon, params))
}

async fn share_now(daemon: &Daemon, params: LoginsShareParams) -> ApiResult<SiteLogin> {
    let site = saved(daemon, &params.site)?;
    let had: Vec<BotId> = daemon.store().site_login_bots(&site)?;
    let mut wanted: Vec<BotId> = Vec::new();
    {
        let store = daemon.store();
        for bot in params.bot_ids {
            bots::active(&store, &bot)?;
            if !wanted.contains(&bot) {
                wanted.push(bot);
            }
        }
    }
    let kept: HashSet<&BotId> = wanted.iter().collect();
    let gets: Vec<BotId> = wanted
        .iter()
        .filter(|bot| !had.contains(bot))
        .cloned()
        .collect();
    let loses: Vec<BotId> = had
        .iter()
        .filter(|bot| !kept.contains(bot))
        .cloned()
        .collect();
    none_in_window(daemon, &[gets.clone(), loses.clone()].concat())?;
    let _hold = daemon.logins.take()?;
    if !gets.is_empty() {
        let cookies = logins_cookies(daemon, &site).await?;
        if cookies.is_empty() {
            return Err(ApiError::Conflict(format!(
                "the login to {site} is gone: sign in again"
            )));
        }
        for bot in &gets {
            change(daemon, bot, CookieChange::Set(cookies.clone())).await?;
            let now = daemon.clock.now_ms();
            daemon.store().give_site_login(bot, &site, now)?;
            daemon.store().allow_browser_site(bot, &site, now)?;
            permissions::sites_changed(daemon, bot)?;
            debug!(bot = %bot, "logins: gave a login");
        }
    }
    for bot in &loses {
        change(daemon, bot, CookieChange::Clear(site.clone())).await?;
        daemon.store().take_site_login(bot, &site)?;
        debug!(bot = %bot, "logins: took a login back");
    }
    for bot in gets.iter().chain(&loses) {
        rules::refresh(daemon, bot);
    }
    changed(daemon, None, None);
    list(daemon)?
        .logins
        .into_iter()
        .find(|login| login.site == site)
        .ok_or_else(|| ApiError::NotFound(format!("login {site}")))
}

/// `logins.remove`: every agent that had the login is signed out of the
/// site, the logins profile too, and the login is forgotten.
pub fn remove(daemon: &Daemon, params: LoginsSiteParams) -> ApiResult<LoginList> {
    run(remove_now(daemon, params))
}

async fn remove_now(daemon: &Daemon, params: LoginsSiteParams) -> ApiResult<LoginList> {
    let site = saved(daemon, &params.site)?;
    let had = daemon.store().site_login_bots(&site)?;
    none_in_window(daemon, &had)?;
    let _hold = daemon.logins.take()?;
    for bot in &had {
        change(daemon, bot, CookieChange::Clear(site.clone())).await?;
    }
    let profile = daemon.browsers.logins_profile();
    daemon
        .browsers
        .profile_cookies(&profile, Some(CookieChange::Clear(site.clone())))
        .await
        .map_err(browser_error)?;
    daemon.store().delete_site_login(&site)?;
    for bot in &had {
        rules::refresh(daemon, bot);
    }
    changed(daemon, None, None);
    list(daemon)
}
