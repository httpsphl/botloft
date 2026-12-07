//! Access to the owner's Google Drive for the full backup (spec 47.11). Google's
//! page gives an access token for an hour; the daemon holds it in memory for
//! that hour, never on disk, and asks Google's page again after it. The Drive
//! is any Google account the owner picks there, not only the account's own.

use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::Value;

use super::google::{self, GoogleFlow, Purpose};
use super::{Cloud, CloudError, drive};

/// What Google's page is asked for here: which Google account the owner
/// picked, to remember whose Drive keeps the backups, and the app's hidden
/// Drive folder.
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
    /// The Google account whose Drive it opens.
    google: String,
}

impl Cloud {
    /// Holds Google's access to `google`'s Drive for as long as it lasts.
    pub(crate) fn hold_drive(&self, token: &str, expires_in: Option<u64>, google: &str) {
        let lasts = expires_in.map_or(LASTS, Duration::from_secs);
        *self.drive_held() = Some(Held {
            token: token.to_owned(),
            until: Instant::now() + lasts.saturating_sub(MARGIN),
            google: google.to_owned(),
        });
    }

    /// The access to the Drive of the Google account `wanted`; `needs_google`
    /// when there is none, it ended or it opens another Google account's
    /// Drive (one left from an account signed out of, say).
    pub(crate) fn drive_token(&self, wanted: &str) -> Result<String, CloudError> {
        let mut held = self.drive_held();
        let usable = held.as_ref().is_some_and(|access| {
            Instant::now() < access.until && wanted.eq_ignore_ascii_case(&access.google)
        });
        match held.as_ref() {
            Some(access) if usable => Ok(access.token.clone()),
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

    /// Google's page for a Drive, coming back to the daemon on `port`: the
    /// Google account `hint` without a chooser, or Google's chooser.
    pub fn start_drive(
        &self,
        port: u16,
        locale: String,
        hint: Option<&str>,
    ) -> Result<String, CloudError> {
        self.start_flow(port, locale, Purpose::Drive, hint)
    }

    fn drive_held(&self) -> std::sync::MutexGuard<'_, Option<Held>> {
        self.drive
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Google's code for the Drive's access, held if the owner let Botloft use
/// the Drive. Answers with the Google account picked on Google's page: any,
/// the account's own or another (47.11).
pub async fn finish(cloud: &Cloud, flow: &GoogleFlow, code: &str) -> Result<String, CloudError> {
    let tokens = google::exchange(&cloud.settings.google, flow, code).await?;
    if !drive::granted(tokens.scope.as_deref()) {
        return Err(CloudError::no_drive());
    }
    let google = email_of(&tokens.id_token)
        .ok_or_else(|| CloudError::google_failed("Google's answer named no account"))?;
    let token = tokens.access_token.ok_or_else(CloudError::no_drive)?;
    cloud.hold_drive(&token, tokens.expires_in, &google);
    Ok(google)
}

/// The e-mail in an ID token that came straight from Google's token address
/// over TLS: read, not checked again.
pub(super) fn email_of(id_token: &str) -> Option<String> {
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
        let ana = "ana@exemplo.com";
        assert_eq!(
            cloud.drive_token(ana).err().map(|err| err.reason),
            Some("needs_google")
        );
        cloud.hold_drive("ya29.a", Some(3599), ana);
        assert_eq!(cloud.drive_token(ana).expect("held"), "ya29.a");
        assert_eq!(
            cloud.drive_token("ANA@exemplo.com").expect("same"),
            "ya29.a"
        );
        // Less than the margin: not worth starting anything on.
        cloud.hold_drive("ya29.b", Some(60), ana);
        assert!(cloud.drive_token(ana).is_err());
        cloud.hold_drive("ya29.c", None, ana);
        cloud.drop_drive();
        assert!(cloud.drive_token(ana).is_err());
    }

    #[test]
    fn the_access_to_one_google_accounts_drive_does_not_open_anothers() {
        let cloud = cloud();
        let ana = "ana@exemplo.com";
        cloud.hold_drive("ya29.a", None, ana);
        assert!(cloud.drive_token("ana.backup@gmail.example").is_err());
        // Let go: the next call goes to Google's page.
        assert!(cloud.drive_token(ana).is_err());
    }

    fn page(cloud: &Cloud, hint: Option<&str>) -> reqwest::Url {
        let url = cloud.start_drive(45710, "en".into(), hint).expect("url");
        reqwest::Url::parse(&url).expect("parse")
    }

    fn get(url: &reqwest::Url, name: &str) -> Option<String> {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
    }

    #[test]
    fn the_page_goes_straight_to_the_backups_google_account_and_its_drive() {
        let cloud = cloud();
        let url = page(&cloud, Some("ana@exemplo.com"));
        assert_eq!(get(&url, "login_hint").as_deref(), Some("ana@exemplo.com"));
        assert_eq!(get(&url, "scope").as_deref(), Some(SCOPES));
        assert_eq!(
            get(&url, "prompt"),
            None,
            "no account chooser: the hint picks it"
        );
        let flow = cloud
            .take_google(&get(&url, "state").expect("state"))
            .expect("flow");
        assert_eq!(flow.purpose, Purpose::Drive);
    }

    #[test]
    fn without_a_google_account_yet_the_page_lets_the_owner_choose() {
        let cloud = cloud();
        let url = page(&cloud, None);
        assert_eq!(get(&url, "login_hint"), None);
        assert_eq!(get(&url, "prompt").as_deref(), Some("select_account"));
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
