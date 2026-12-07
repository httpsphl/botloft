//! The Google sign-in's page and flow (spec 47.3).

use super::*;
use crate::cloud::CloudSettings;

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
fn the_page_asks_for_a_code_this_flow_alone_can_use() {
    let cloud = cloud();
    let url = Url::parse(&cloud.start_google(45710, "pt-BR".into()).expect("url")).expect("parse");
    let get = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .unwrap_or_default()
    };
    assert_eq!(url.host_str(), Some("accounts.google.com"));
    assert_eq!(get("redirect_uri"), "http://127.0.0.1:45710/google/done");
    assert_eq!(get("code_challenge_method"), "S256");
    assert_eq!(get("scope"), SCOPES);
    assert!(cloud.is_pending());

    assert!(cloud.take_google("someone-elses-state").is_none());
    assert!(cloud.is_pending(), "a wrong state does not drop the flow");
    let flow = cloud.take_google(&get("state")).expect("flow");
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(flow.verifier.as_bytes()));
    assert_eq!(get("code_challenge"), challenge);
    assert!(cloud.take_google(&get("state")).is_none(), "once only");
    assert!(!cloud.is_pending());
}

#[test]
fn without_a_client_there_is_no_google() {
    let cloud = Cloud::new(CloudSettings {
        url: "https://cloud.example.org".into(),
        ..CloudSettings::default()
    });
    let refused = cloud.start_google(45710, "en".into());
    assert_eq!(refused.err().map(|err| err.reason), Some("no_google"));

    // A build without the secret: Google's token page would refuse it.
    let no_secret = Cloud::new(CloudSettings {
        url: "https://cloud.example.org".into(),
        google: GoogleSettings {
            client_id: "app.apps.googleusercontent.com".into(),
            ..GoogleSettings::default()
        },
        ..CloudSettings::default()
    });
    let refused = no_secret.start_google(45710, "en".into());
    assert_eq!(refused.err().map(|err| err.reason), Some("no_google"));
}

#[test]
fn cancelling_drops_the_google_flow() {
    let cloud = cloud();
    cloud.start_google(45710, "en".into()).expect("url");
    cloud.cancel_signin();
    assert!(!cloud.is_pending());
}
