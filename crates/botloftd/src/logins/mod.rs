//! Shared site logins (spec 35): the owner signs in to a site once, in a
//! window of the logins profile, and chooses which agents use that login.
//! Each chosen agent gets a copy of the site's cookies in its own browser;
//! nothing comes from the owner's own browser.

mod manage;
mod rules;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use botloft_core::ids::BotId;
use botloft_core::protocol::{
    LoginList, LoginsChanged, LoginsOpenParams, LoginsOpenResult, SiteLogin,
};
use botloft_store::Store;
use serde_json::Value;
use tracing::warn;

use crate::approvals;
use crate::browser::{BrowserError, CookieChange, cookies_of_site, sites};
use crate::service::{ApiError, ApiResult, bots};
use crate::state::{Daemon, Event};

pub use manage::{remove, share};
pub use rules::write_rules;

/// How long a change of who has a login waits for the one before it.
const TURN_WAIT: Duration = Duration::from_secs(60);

/// The logins profile in use: its window, and one use of it at a time.
#[derive(Default)]
pub struct Logins {
    /// The site of the window open for the owner to sign in.
    window: Mutex<Option<String>>,
    profile: Arc<tokio::sync::Mutex<()>>,
}

impl Logins {
    fn window(&self) -> Option<String> {
        self.window
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    fn set_window(&self, site: Option<String>) {
        *self
            .window
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = site;
    }

    fn take(&self) -> ApiResult<tokio::sync::OwnedMutexGuard<()>> {
        Arc::clone(&self.profile)
            .try_lock_owned()
            .map_err(|_| self.in_use())
    }

    /// The logins profile, once the change before this one is over. A login
    /// window stays open as long as the owner likes: it is not waited for.
    async fn turn(&self) -> ApiResult<tokio::sync::OwnedMutexGuard<()>> {
        if self.window().is_some() {
            return Err(self.in_use());
        }
        tokio::time::timeout(TURN_WAIT, Arc::clone(&self.profile).lock_owned())
            .await
            .map_err(|_| self.in_use())
    }

    /// Why the profile cannot be used now, which the app words itself.
    fn in_use(&self) -> ApiError {
        if self.window().is_some() {
            ApiError::Rule {
                reason: "login_window",
                message: "a login window is open: close it first".to_owned(),
            }
        } else {
            ApiError::Rule {
                reason: "logins_busy",
                message: "a login is being copied: try again when it ends".to_owned(),
            }
        }
    }

    /// Holds the logins profile, for clearing its temporary files, unless
    /// it is in use: its window is open, or a login is being copied out of
    /// it. Meanwhile no login window opens and no login is copied. It never
    /// waits.
    pub fn hold(&self) -> Option<tokio::sync::OwnedMutexGuard<()>> {
        if self.window().is_some() {
            return None;
        }
        Arc::clone(&self.profile).try_lock_owned().ok()
    }
}

/// The service runs on the blocking pool, where waiting for a browser fits.
fn run<T>(work: impl Future<Output = T>) -> T {
    tokio::runtime::Handle::current().block_on(work)
}

fn browser_error(err: BrowserError) -> ApiError {
    ApiError::Conflict(err.to_string())
}

/// `logins.list`.
pub fn list(daemon: &Daemon) -> ApiResult<LoginList> {
    list_from(daemon, &daemon.store())
}

fn list_from(daemon: &Daemon, store: &Store) -> ApiResult<LoginList> {
    let mut logins = Vec::new();
    for record in store.site_logins()? {
        logins.push(SiteLogin {
            bot_ids: store.site_login_bots(&record.site)?,
            site: record.site,
            signed_at: record.signed_at,
        });
    }
    Ok(LoginList {
        logins,
        window: daemon.logins.window(),
    })
}

fn changed(daemon: &Daemon, closed: Option<String>, found: Option<bool>) {
    let list = list(daemon);
    match list {
        Ok(list) => daemon.emit(Event::LoginsChanged(LoginsChanged {
            list,
            closed,
            found,
        })),
        Err(err) => warn!("logins: could not read the list: {err}"),
    }
}

/// The site and the page of what the owner typed: "reddit.com" or a full
/// address, `http` or `https` only.
fn address(text: &str) -> ApiResult<(String, String)> {
    let text = text.trim();
    let url = if text.contains("://") {
        text.to_owned()
    } else {
        format!("https://{text}")
    };
    sites::site_of(&url)
        .map(|site| (site, url))
        .ok_or_else(|| ApiError::validation(format!("not a web address: {text:?}")))
}

/// `logins.open`: opens the logins profile in a window at the address. When
/// the owner closes it, the login is saved if the site left cookies, and
/// `logins.changed` says so.
pub fn open(daemon: &Arc<Daemon>, params: LoginsOpenParams) -> ApiResult<LoginsOpenResult> {
    let (site, url) = address(&params.address)?;
    if let Some(bot) = &params.bot_id {
        bots::active(&daemon.store(), bot)?;
    }
    let hold = daemon.logins.take()?;
    let (mut child, job) = daemon
        .browsers
        .open_logins_window(&url)
        .map_err(browser_error)?;
    daemon.logins.set_window(Some(site.clone()));
    changed(daemon, None, None);
    let (ended, closed) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _ = child.wait();
        let _ = ended.send(());
    });
    let daemon = Arc::clone(daemon);
    let at = site.clone();
    tokio::runtime::Handle::current().spawn(async move {
        let _ = closed.await;
        // What the window left behind goes with it.
        drop(job);
        let found = match after_window(&daemon, &at, params.bot_id.as_ref()).await {
            Ok(found) => found,
            Err(err) => {
                warn!("logins: could not read the login just made: {err}");
                false
            }
        };
        daemon.logins.set_window(None);
        drop(hold);
        changed(&daemon, Some(at), Some(found));
    });
    Ok(LoginsOpenResult { site })
}

/// What `logins.open` does once the owner closed its window: saves the
/// login of `site` when the profile has cookies of it, and copies it again
/// to every agent that has it and to `needs`, the agent the owner signed in
/// for. Tests call it after writing the cookies.
pub async fn signed_in(daemon: &Daemon, site: &str, needs: Option<&BotId>) -> ApiResult<bool> {
    let _hold = daemon.logins.take()?;
    after_window(daemon, site, needs).await
}

async fn after_window(daemon: &Daemon, site: &str, needs: Option<&BotId>) -> ApiResult<bool> {
    let cookies = logins_cookies(daemon, site).await?;
    if cookies.is_empty() {
        return Ok(false);
    }
    daemon
        .store()
        .save_site_login(site, daemon.clock.now_ms())?;
    let had = daemon.store().site_login_bots(site)?;
    let new = needs.filter(|bot| !had.contains(bot));
    for bot in had.iter().chain(new) {
        let copied = match change(daemon, bot, CookieChange::Set(cookies.clone())).await {
            Ok(copied) => copied.map_err(|err| err.to_string()),
            Err(err) => Err(err.to_string()),
        };
        if let Err(err) = copied {
            warn!(bot = %bot, "logins: could not copy the login just made: {err}");
            continue;
        }
        if new == Some(bot) {
            manage::gave(daemon, bot, site)?;
        }
        // The page the owner signed in for still shows the way in.
        if !arrived(daemon, bot, site) && needs == Some(bot) {
            daemon.browsers.reload(bot);
        }
    }
    Ok(true)
}

/// The agent's browser has the login of `site`: its open request to sign in
/// there is done (spec 35.7). Whether there was one.
fn arrived(daemon: &Daemon, bot: &BotId, site: &str) -> bool {
    let asked = daemon.browsers.take_sign_in(bot, site);
    let had_one = asked.is_some();
    if let Some(approval) = asked {
        approvals::done(daemon, approval);
    }
    had_one
}

async fn logins_cookies(daemon: &Daemon, site: &str) -> ApiResult<Vec<Value>> {
    let profile = daemon.browsers.logins_profile();
    let all = daemon
        .browsers
        .profile_cookies(&profile, None)
        .await
        .map_err(browser_error)?;
    Ok(cookies_of_site(&all, site))
}

fn downloads(daemon: &Daemon, bot: &BotId) -> ApiResult<PathBuf> {
    let store = daemon.store();
    let (crew, record) = bots::active(&store, bot)?;
    Ok(daemon
        .paths
        .bot_workspace(&crew, &record.slug)
        .join("downloads"))
}

/// Changes the login in the agent's browser; the inner error is the
/// browser's, which stops only this agent.
async fn change(
    daemon: &Daemon,
    bot: &BotId,
    change: CookieChange,
) -> ApiResult<Result<(), BrowserError>> {
    let downloads = downloads(daemon, bot)?;
    Ok(daemon.browsers.agent_cookies(bot, &downloads, change).await)
}

fn saved(daemon: &Daemon, site: &str) -> ApiResult<String> {
    let site = site.trim().to_ascii_lowercase();
    if daemon
        .store()
        .site_logins()?
        .iter()
        .any(|login| login.site == site)
    {
        Ok(site)
    } else {
        Err(ApiError::NotFound(format!("login {site}")))
    }
}

/// The agent was archived and its browser profile deleted: its logins go
/// with it (spec 35.2). `store` is the caller's, already held.
pub fn forget_bot(daemon: &Daemon, store: &Store, bot: &BotId) {
    match store.take_site_logins_of(bot) {
        Ok(0) => {}
        Ok(_) => match list_from(daemon, store) {
            Ok(list) => daemon.emit(Event::LoginsChanged(LoginsChanged {
                list,
                closed: None,
                found: None,
            })),
            Err(err) => warn!("logins: could not read the list: {err}"),
        },
        Err(err) => warn!(bot = %bot, "logins: could not forget an archived agent's logins: {err}"),
    }
}
