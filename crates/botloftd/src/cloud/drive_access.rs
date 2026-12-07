//! Access to the owner's Google Drive for the full backup (spec 47.11). Google's
//! page gives an access token for an hour; the daemon holds it in memory for
//! that hour, never on disk, and asks Google's page again after it.

use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::Value;

use super::google::{self, GoogleFlow, Purpose};
use super::{Cloud, CloudError, drive};

/// What Google's page is asked for here: who the owner is, to check it is the
/// account's own Google account, and the app's hidden Drive folder.
pub const SCOPES: &str = "openid email https://www.googleapis.com/auth/drive.appdata";
/// How long Google's access lasts when it does not say.
const LASTS: Duration = Duration::from_secs(3600);
/// Let go of it this long before Google does, so no transfer starts on a
/// token about to end.
const MARGIN: Duration = Duration::from_secs(300);

/// The Drive's access, while it lasts.
pub struct Held {
    token: String,
    until: Instant,
}

impl Cloud {
    /// Holds Google's access to the Drive for as long as it lasts.
    pub(crate) fn hold_drive(&self, token: &str, expires_in: Option<u64>) {
        let lasts = expires_in.map_or(LASTS, Duration::from_secs);
        *self.drive_held() = Some(Held {
            token: token.to_owned(),
            until: Instant::now() + lasts.saturating_sub(MARGIN),
        });
    }

    /// The Drive's access; `needs_google` when there is none or it ended.
    pub(crate) fn drive_token(&self) -> Result<String, CloudError> {
        let mut held = self.drive_held();
        match held.as_ref() {
            Some(access) if Instant::now() < access.until => Ok(access.token.clone()),
            _ => {
                held.take();
                Err(CloudError::needs_google())
            }
        }
    }

    /// Google refused the access: it was revoked, or ended early.
    pub(crate) fn drop_drive(&self) {
        self.drive_held().take();
    }

    /// Google's page for the Drive of the account `email`, coming back to the
    /// daemon on `port`.
    pub fn start_drive(
        &self,
        port: u16,
        locale: String,
        email: &str,
    ) -> Result<String, CloudError> {
        self.start_flow(port, locale, Purpose::Drive, Some(email))
    }

    fn drive_held(&self) -> std::sync::MutexGuard<'_, Option<Held>> {
        self.drive
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Google's code for the Drive's access, held if it is the account's own
/// Google account (`account`) and the owner let Botloft use the Drive.
pub async fn finish(
    cloud: &Cloud,
    flow: &GoogleFlow,
    code: &str,
    account: &str,
) -> Result<(), CloudError> {
    let tokens = google::exchange(&cloud.settings.google, flow, code).await?;
    if !drive::granted(tokens.scope.as_deref()) {
        return Err(CloudError::no_drive());
    }
    let same = email_of(&tokens.id_token).is_some_and(|email| email.eq_ignore_ascii_case(account));
    if !same {
        return Err(CloudError::other_google_account());
    }
    let token = tokens.access_token.ok_or_else(CloudError::no_drive)?;
    cloud.hold_drive(&token, tokens.expires_in);
    Ok(())
}

/// The e-mail in an ID token that came straight from Google's token address
/// over TLS: read, not checked again.
fn email_of(id_token: &str) -> Option<String> {
    let payload = id_token.split('.').nth(1)?;
    let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
    claims["email"].as_str().map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cloud::{CloudSettings, GoogleSettings};

    fn cloud() -> Cloud {
        Cloud::new(CloudSettings {
            url: "https://cloud.example.org".into(),
            google: GoogleSettings {
                client_id: "app.apps.googleusercontent.com".into(),
                client_secret: "not-a-secret".into(),
                ..GoogleSettings::default()
            },
            ..CloudSettings::default()
        })
    }

    #[test]
    fn the_access_is_held_until_shortly_before_google_ends_it() {
        let cloud = cloud();
        assert_eq!(
            cloud.drive_token().err().map(|err| err.reason),
            Some("needs_google")
        );
        cloud.hold_drive("ya29.a", Some(3599));
        assert_eq!(cloud.drive_token().expect("held"), "ya29.a");
        // Less than the margin: not worth starting anything on.
        cloud.hold_drive("ya29.b", Some(60));
        assert!(cloud.drive_token().is_err());
        cloud.hold_drive("ya29.c", None);
        cloud.drop_drive();
        assert!(cloud.drive_token().is_err());
    }

    #[test]
    fn the_page_asks_for_the_accounts_own_google_account_and_its_drive() {
        let cloud = cloud();
        let url = cloud
            .start_drive(45710, "en".into(), "ana@exemplo.com")
            .expect("url");
        let url = reqwest::Url::parse(&url).expect("parse");
        let get = |name: &str| {
            url.query_pairs()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.into_owned())
        };
        assert_eq!(get("login_hint").as_deref(), Some("ana@exemplo.com"));
        assert_eq!(get("scope").as_deref(), Some(SCOPES));
        assert_eq!(get("prompt"), None, "no account chooser: the hint picks it");
        let flow = cloud
            .take_google(&get("state").expect("state"))
            .expect("flow");
        assert_eq!(flow.purpose, Purpose::Drive);
    }

    #[test]
    fn the_email_is_read_from_the_id_token() {
        let claims = URL_SAFE_NO_PAD.encode(r#"{"email":"ana@exemplo.com"}"#);
        assert_eq!(
            email_of(&format!("e30.{claims}.sig")).as_deref(),
            Some("ana@exemplo.com")
        );
        assert_eq!(email_of("not-a-token"), None);
    }
}
