//! The main window, which starts hidden (spec 15.2): shown at once when the
//! owner opens Botloft, and left near the clock when Windows opens it at
//! sign-in, unless the owner wants the window then too.

use tauri::{AppHandle, Manager as _};

/// What the app hears when Botloft is opened again while it runs, from the
/// Start menu or a notification: it may show what the notification was about.
#[cfg(not(debug_assertions))]
const REOPENED: &str = "botloft://reopened";

/// The window as Botloft opens: in front, or as it was when the app had to
/// open again by itself (`lost_page`).
pub fn open(app: &AppHandle) {
    #[cfg(windows)]
    if let Some(was) = crate::lost_page::reopened_as() {
        return was.restore(app);
    }
    if !crate::sign_in::launched_at_sign_in() {
        bring_forward(app);
    }
}

/// How the window opened, in the page's words (`OpenedAs` in `host.ts`).
pub fn opened_as() -> &'static str {
    #[cfg(windows)]
    if let Some(was) = crate::lost_page::reopened_as() {
        use crate::lost_page::WindowWas;
        return match was {
            WindowWas::InFront => "front",
            WindowWas::Behind | WindowWas::Minimized => "behind",
            WindowWas::Hidden => "hidden",
        };
    }
    if crate::sign_in::launched_at_sign_in() {
        "signIn"
    } else {
        "front"
    }
}

pub fn bring_forward(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Botloft was opened again: the running app comes forward instead. Only
/// in a release build, the only one kept to a single instance.
#[cfg(not(debug_assertions))]
pub fn reopened(app: &AppHandle) {
    use tauri::Emitter as _;
    #[cfg(windows)]
    if crate::lost_page::opened_again(app) {
        return;
    }
    bring_forward(app);
    let _ = app.emit(REOPENED, ());
}
