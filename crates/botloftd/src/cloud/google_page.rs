//! `GET /google/done` (spec 47.3): where Google's page sends the browser back,
//! on the daemon's own 127.0.0.1 address. It finishes the sign-in and shows a
//! page that sends the owner back to the app. Nothing on it runs a script.

use std::sync::Arc;

use axum::extract::{Query, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE};
use axum::response::{IntoResponse, Response};
use botloft_core::protocol::{CloudSigninFailed, DriveConnected};
use serde::Deserialize;

use super::google::{self, Finish, GoogleFlow, Purpose};
use crate::state::{Daemon, Event};

#[derive(Deserialize)]
pub struct Back {
    #[serde(default)]
    state: Option<String>,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    error: Option<String>,
}

/// What the page says.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Said {
    Done,
    /// Google's page for the Drive (47.11).
    DriveDone,
    Refused,
    Failed,
    Gone,
}

pub async fn done(State(daemon): State<Arc<Daemon>>, Query(back): Query<Back>) -> Response {
    let flow = back
        .state
        .as_deref()
        .and_then(|state| daemon.cloud.take_google(state));
    let Some(flow) = flow else {
        // No flow to say which language: the app's.
        return page(&daemon.desktop.locale(), Said::Gone);
    };
    let failed = |reason: &str| {
        let event = match flow.purpose {
            Purpose::SignIn => Event::CloudSigninFailed(CloudSigninFailed {
                reason: reason.to_owned(),
            }),
            Purpose::Drive => Event::DriveConnected(DriveConnected {
                ok: false,
                reason: Some(reason.to_owned()),
            }),
        };
        let _ = daemon.events().send(event);
    };
    let code = match (back.error.as_deref(), back.code.as_deref()) {
        (None, Some(code)) if !code.is_empty() => code.to_owned(),
        (Some("access_denied"), _) => {
            failed("google_refused");
            return page(&flow.locale, Said::Refused);
        }
        _ => {
            failed("google_failed");
            return page(&flow.locale, Said::Failed);
        }
    };
    if flow.purpose == Purpose::Drive {
        return drive_done(&daemon, &flow, &code).await;
    }
    let finish = Finish {
        secrets: daemon.paths.secrets(),
        events: daemon.events(),
    };
    match google::finish(&daemon.cloud, &flow, &code, finish).await {
        Ok(_) => page(&flow.locale, Said::Done),
        Err(err) => {
            tracing::warn!("google sign-in: {}", err.reason);
            failed(err.reason);
            page(&flow.locale, Said::Failed)
        }
    }
}

/// The Drive's access for the account's own Google account (47.11).
async fn drive_done(daemon: &Daemon, flow: &GoogleFlow, code: &str) -> Response {
    let account = daemon
        .cloud
        .credentials(&daemon.paths.secrets())
        .map(|credentials| credentials.email)
        .unwrap_or_default();
    let done = super::drive_access::finish(&daemon.cloud, flow, code, &account).await;
    let reason = done.as_ref().err().map(|err| err.reason.to_owned());
    if let Some(reason) = &reason {
        tracing::warn!("google drive access: {reason}");
    }
    let _ = daemon.events().send(Event::DriveConnected(DriveConnected {
        ok: done.is_ok(),
        reason,
    }));
    page(
        &flow.locale,
        if done.is_ok() {
            Said::DriveDone
        } else {
            Said::Failed
        },
    )
}

/// The title and the line of each page, in the app's three languages.
fn words(locale: &str, said: Said) -> (&'static str, &'static str) {
    let language = locale.split('-').next().unwrap_or_default();
    match (language, said) {
        ("pt", Said::Done) => ("Pronto", "Você entrou no Botloft. Pode fechar esta aba."),
        ("pt", Said::DriveDone) => (
            "Pronto",
            "O Botloft já pode usar o seu Google Drive. Pode fechar esta aba.",
        ),
        ("pt", Said::Refused) => ("Login cancelado", "Volte ao Botloft para tentar de novo."),
        ("pt", Said::Failed) => ("Não deu para entrar", "Volte ao Botloft e tente de novo."),
        ("pt", Said::Gone) => (
            "Este login não vale mais",
            "Volte ao Botloft e comece de novo.",
        ),
        ("es", Said::Done) => ("Listo", "Entraste en Botloft. Puedes cerrar esta pestaña."),
        ("es", Said::DriveDone) => (
            "Listo",
            "Botloft ya puede usar tu Google Drive. Puedes cerrar esta pestaña.",
        ),
        ("es", Said::Refused) => (
            "Inicio cancelado",
            "Vuelve a Botloft para intentarlo de nuevo.",
        ),
        ("es", Said::Failed) => (
            "No se pudo entrar",
            "Vuelve a Botloft e inténtalo de nuevo.",
        ),
        ("es", Said::Gone) => (
            "Este inicio ya no vale",
            "Vuelve a Botloft y empieza de nuevo.",
        ),
        (_, Said::Done) => (
            "All set",
            "You are signed in to Botloft. You can close this tab.",
        ),
        (_, Said::DriveDone) => (
            "All set",
            "Botloft can use your Google Drive now. You can close this tab.",
        ),
        (_, Said::Refused) => ("Sign-in cancelled", "Go back to Botloft to try again."),
        (_, Said::Failed) => ("Could not sign in", "Go back to Botloft and try again."),
        (_, Said::Gone) => (
            "This sign-in is no longer valid",
            "Go back to Botloft and start again.",
        ),
    }
}

fn page(locale: &str, said: Said) -> Response {
    let (title, line) = words(locale, said);
    let lang = if locale.is_empty() { "en" } else { locale };
    let html = format!(
        "<!doctype html><html lang=\"{lang}\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width\"><title>{title}</title>\
         <style>body{{font-family:system-ui,sans-serif;display:grid;place-items:center;\
         min-height:90vh;margin:0;color:#1c1917;background:#fafaf9}}\
         @media(prefers-color-scheme:dark){{body{{color:#e7e5e4;background:#1c1917}}}}\
         main{{text-align:center;padding:24px}}h1{{font-size:22px;margin:0 0 8px}}\
         p{{margin:0;opacity:.75}}</style></head>\
         <body><main><h1>{title}</h1><p>{line}</p></main></body></html>"
    );
    (
        [
            (CONTENT_TYPE, "text/html; charset=utf-8"),
            (CACHE_CONTROL, "no-store"),
            (
                CONTENT_SECURITY_POLICY,
                "default-src 'none'; style-src 'unsafe-inline'",
            ),
        ],
        html,
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_page_speaks_the_apps_languages() {
        for said in [
            Said::Done,
            Said::DriveDone,
            Said::Refused,
            Said::Failed,
            Said::Gone,
        ] {
            assert_ne!(words("pt-BR", said), words("en", said), "{said:?}");
            assert_ne!(words("es", said), words("en", said), "{said:?}");
            assert_eq!(words("fr", said), words("en", said));
        }
    }
}
