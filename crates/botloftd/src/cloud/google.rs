//! Signing in with Google (spec 47.3). The daemon signs in itself, as an app
//! on the owner's computer: Google's page comes back to the daemon's own
//! address on 127.0.0.1 with a code, which only this flow's verifier turns
//! into tokens (PKCE). The server gets the ID token and nothing else.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use botloft_core::protocol::CloudSignedIn;
use reqwest::Url;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::sync::broadcast;

use super::client::CALL;
use super::creds::{self, Credentials};
use super::drive;
use super::key::Drive;
use super::signin::device_name;
use super::{Cloud, CloudError};
use crate::config::Config;
use crate::state::Event;

/// What Google is asked for: who the owner is, and the app's own hidden
/// folder in their Drive, where the copy key lives (47.4).
pub const SCOPES: &str = "openid email profile https://www.googleapis.com/auth/drive.appdata";
/// How long Google's page may stay open before the flow is dropped.
const FLOW_TTL: Duration = Duration::from_secs(600);

/// The app's Google client, and where Google is (tests put a stand-in there).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GoogleSettings {
    pub client_id: String,
    pub client_secret: String,
    pub auth_url: String,
    pub token_url: String,
    /// Google Drive's API and its upload address (47.4).
    pub drive_url: String,
    pub upload_url: String,
}

impl Default for GoogleSettings {
    fn default() -> Self {
        Self {
            client_id: String::new(),
            client_secret: String::new(),
            auth_url: "https://accounts.google.com/o/oauth2/v2/auth".to_owned(),
            token_url: "https://oauth2.googleapis.com/token".to_owned(),
            drive_url: "https://www.googleapis.com/drive/v3".to_owned(),
            upload_url: "https://www.googleapis.com/upload/drive/v3".to_owned(),
        }
    }
}

impl GoogleSettings {
    pub fn from_config(config: &Config) -> Self {
        Self {
            client_id: config.cloud.google_client_id.trim().to_owned(),
            client_secret: config.cloud.google_client_secret.trim().to_owned(),
            ..Self::default()
        }
    }

    /// Google's token page refuses a desktop client without its secret.
    pub fn available(&self) -> bool {
        !self.client_id.is_empty() && !self.client_secret.is_empty()
    }
}

/// What Google's page is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Purpose {
    /// Signing in to the account (47.3).
    SignIn,
    /// The Drive's access for the full backup (47.11).
    Drive,
}

/// A sign-in waiting for Google's page to come back.
pub struct GoogleFlow {
    state: String,
    verifier: String,
    redirect: String,
    pub locale: String,
    pub purpose: Purpose,
    started: Instant,
}

fn random_text() -> Result<String, CloudError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|err| CloudError::other(err.to_string()))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// The same bytes, in a time that does not tell how much of them matched.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}

impl Cloud {
    /// Google's page for this sign-in, coming back to the daemon on `port`.
    /// Another sign-in waiting is dropped.
    pub fn start_google(&self, port: u16, locale: String) -> Result<String, CloudError> {
        self.start_flow(port, locale, Purpose::SignIn, None)
    }

    /// Google's page for `purpose`; `hint` picks the Google account.
    pub(super) fn start_flow(
        &self,
        port: u16,
        locale: String,
        purpose: Purpose,
        hint: Option<&str>,
    ) -> Result<String, CloudError> {
        let google = &self.settings.google;
        if !google.available() {
            return Err(CloudError::no_google());
        }
        self.server()?;
        self.cancel_signin();
        let (state, verifier) = (random_text()?, random_text()?);
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        let redirect = format!("http://127.0.0.1:{port}/google/done");
        let scopes = match purpose {
            Purpose::SignIn => SCOPES,
            Purpose::Drive => super::drive_access::SCOPES,
        };
        let mut pairs = vec![
            ("client_id", google.client_id.as_str()),
            ("redirect_uri", &redirect),
            ("response_type", "code"),
            ("scope", scopes),
            ("state", &state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
            ("access_type", "online"),
        ];
        match hint {
            // The Google account wanted, without a chooser.
            Some(email) => pairs.push(("login_hint", email)),
            None => pairs.push(("prompt", "select_account")),
        }
        let url =
            Url::parse_with_params(&google.auth_url, pairs).map_err(|_| CloudError::no_google())?;
        *self.google_flow() = Some(GoogleFlow {
            state,
            verifier,
            redirect,
            locale,
            purpose,
            started: Instant::now(),
        });
        Ok(url.into())
    }

    /// The flow Google came back for, once: `None` when `state` is not the
    /// one waiting, or it waited too long.
    pub fn take_google(&self, state: &str) -> Option<GoogleFlow> {
        let mut flow = self.google_flow();
        let ours = flow
            .as_ref()
            .is_some_and(|waiting| same(&waiting.state, state));
        if !ours {
            return None;
        }
        flow.take()
            .filter(|waiting| waiting.started.elapsed() < FLOW_TTL)
    }

    /// Whether a Google sign-in is waiting; one left too long is dropped.
    pub(super) fn google_waiting(&self) -> bool {
        let mut flow = self.google_flow();
        if flow
            .as_ref()
            .is_some_and(|waiting| waiting.started.elapsed() >= FLOW_TTL)
        {
            flow.take();
        }
        flow.is_some()
    }
}

#[derive(Deserialize)]
pub(super) struct Tokens {
    pub(super) id_token: String,
    /// For the owner's Drive (47.4), for the hour it lasts; never kept.
    #[serde(default)]
    pub(super) access_token: Option<String>,
    /// Seconds the access token lasts.
    #[serde(default)]
    pub(super) expires_in: Option<u64>,
    /// The scopes the owner granted: Google's page lets them untick Drive.
    #[serde(default)]
    pub(super) scope: Option<String>,
}

/// What finishing a Google sign-in needs from the daemon.
pub struct Finish {
    pub secrets: PathBuf,
    pub events: broadcast::Sender<Event>,
}

/// Google's code for its tokens, the ID token for a device of the account,
/// and the device kept on this computer. Answers with the account's e-mail.
pub async fn finish(
    cloud: &Cloud,
    flow: &GoogleFlow,
    code: &str,
    finish: Finish,
) -> Result<String, CloudError> {
    let server = cloud.server()?;
    let tokens = exchange(&cloud.settings.google, flow, code).await?;
    let approved = server
        .login_google(&tokens.id_token, &device_name())
        .await?;
    let kept = creds::kept(&finish.secrets, &cloud.settings.url, &approved.email);
    let granted = drive::granted(tokens.scope.as_deref());
    // The Google account signed in with, whose Drive the token opens.
    let google = super::drive_access::email_of(&tokens.id_token).filter(|_| granted);
    let credentials = Credentials {
        url: cloud.settings.url.clone(),
        token: approved.token,
        email: approved.email.clone(),
        device: approved.device,
        key: kept.key,
        drive: kept.drive,
        // The full backups go to this Drive, unless the owner chose another.
        drive_account: kept.drive_account.or_else(|| google.clone()),
    };
    creds::save(&finish.secrets, &credentials)
        .map_err(|_| CloudError::other("could not keep the sign-in on this computer".into()))?;
    // Held for its hour when it opens the backups' Drive: a full backup
    // right after signing in needs no second trip to Google's page (47.11).
    if let (Some(google), Some(token)) = (&google, tokens.access_token.as_deref()) {
        let backups_here = credentials
            .drive_account
            .as_deref()
            .is_some_and(|chosen| chosen.eq_ignore_ascii_case(google));
        if backups_here {
            cloud.hold_drive(token, tokens.expires_in, google);
        }
    }
    // The copy key: made, or found in the owner's Drive (47.4). Without it the
    // owner still is in; the app then offers the other ways to bring it.
    let drive = tokens
        .access_token
        .as_deref()
        .filter(|_| granted)
        .map(Drive);
    if let Err(err) = cloud.ensure_key(&finish.secrets, drive).await {
        tracing::warn!("the copy key after a Google sign-in: {}", err.reason);
    }
    // Without the Drive, the key lives only on this computer: the app asks
    // for a recovery code, as for an e-mail account (47.7).
    if !granted {
        creds::remember_drive(&finish.secrets, false);
    }
    // The Google picture, if the account has none yet (47.6).
    super::google_photo::adopt(&server, &credentials.token, &tokens.id_token).await;
    let _ = finish.events.send(Event::CloudSignedIn(CloudSignedIn {
        email: approved.email.clone(),
    }));
    Ok(approved.email)
}

/// `POST` to Google's token address, as a form.
pub(super) async fn exchange(
    google: &GoogleSettings,
    flow: &GoogleFlow,
    code: &str,
) -> Result<Tokens, CloudError> {
    let mut form = Url::parse("http://form.invalid/").map_err(|_| CloudError::no_google())?;
    form.query_pairs_mut()
        .append_pair("grant_type", "authorization_code")
        .append_pair("code", code)
        .append_pair("code_verifier", &flow.verifier)
        .append_pair("redirect_uri", &flow.redirect)
        .append_pair("client_id", &google.client_id)
        .append_pair("client_secret", &google.client_secret);
    let body = form.query().unwrap_or_default().to_owned();
    let reply = reqwest::Client::new()
        .post(&google.token_url)
        .header("content-type", "application/x-www-form-urlencoded")
        .body(body)
        .timeout(CALL)
        .send()
        .await
        .map_err(|_| CloudError::offline())?;
    if !reply.status().is_success() {
        return Err(CloudError::google_failed(&format!(
            "Google answered {}",
            reply.status()
        )));
    }
    reply
        .json::<Tokens>()
        .await
        .map_err(|_| CloudError::google_failed("Google's answer was not understood"))
}

#[cfg(test)]
#[path = "google_tests.rs"]
mod tests;
