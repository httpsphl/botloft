//! When the web view dies under the window (spec 15.2). Windows draws the
//! page in processes of its own, and another program can bring them down: an
//! FPS counter that puts itself inside every program did it here. What is
//! left is a black window that does not even close, since the page is what
//! answers the close button. So the app ends and opens again by itself, the
//! window as it was; the agents run in the daemon and notice nothing. When
//! that happens over and over, it asks the owner instead of going in circles.

mod window_was;
mod words;

use std::ffi::OsString;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager as _};
use tauri_plugin_dialog::{DialogExt as _, MessageDialogButtons, MessageDialogKind};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
    COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SHUTTINGDOWN};

use crate::sign_in::AUTOSTART_ARG;
pub use window_was::WindowWas;
use words::Words;

/// Tells the next copy of the app how its window was and when the page was
/// lost before: `--reopened=<window>,<ms>,<ms>`.
const REOPENED_ARG: &str = "--reopened=";
/// Losing the page this many times in this long is no accident.
const LIMIT: usize = 3;
const RECENT_MS: u64 = 2 * 60 * 1000;

/// What the copy of the app that lost its page left to this one.
fn reopened(args: &[OsString]) -> Option<(WindowWas, Vec<u64>)> {
    let left = args
        .iter()
        .find_map(|arg| arg.to_str()?.strip_prefix(REOPENED_ARG))?;
    let mut parts = left.split(',');
    let was = WindowWas::named(parts.next()?)?;
    Some((was, parts.filter_map(|ms| ms.parse().ok()).collect()))
}

/// How to open the window, when the page was lost just before `now`. An
/// update opens the app again with the arguments it had, however old.
fn reopening(args: &[OsString], now: u64) -> Option<WindowWas> {
    let (was, times) = reopened(args)?;
    let last = times.into_iter().max()?;
    (now.abs_diff(last) < RECENT_MS).then_some(was)
}

/// How the window should open, when this app took the place of one that
/// just lost its page.
pub fn reopened_as() -> Option<WindowWas> {
    let args: Vec<_> = std::env::args_os().collect();
    reopening(&args, now_ms())
}

/// The losses that count at `now`, this one included.
fn recent(args: &[OsString], now: u64) -> Vec<u64> {
    let before = reopened(args).map(|(_, times)| times).unwrap_or_default();
    before
        .into_iter()
        .filter(|at| now.abs_diff(*at) < RECENT_MS)
        .chain([now])
        .collect()
}

/// The command line of the next copy: this one's, with the window as it was.
/// It was not Windows that opened it: at sign-in the page may show the
/// window, and after an update a window opened so would stay hidden.
fn next_args(args: &[OsString], was: WindowWas, times: &[u64]) -> Vec<OsString> {
    let own = |arg: &OsString| {
        arg.to_str()
            .is_some_and(|arg| arg == AUTOSTART_ARG || arg.starts_with(REOPENED_ARG))
    };
    let mut next: Vec<_> = args.iter().filter(|arg| !own(arg)).cloned().collect();
    let times = times.iter().map(|at| format!(",{at}")).collect::<String>();
    next.push(format!("{REOPENED_ARG}{}{times}", was.name()).into());
    next
}

/// What a lost page left to do.
#[derive(Default)]
enum Lost {
    #[default]
    No,
    /// The owner is being asked.
    Asking,
    /// The app ends and opens again with these arguments.
    Reopening(Vec<OsString>),
}

#[derive(Default)]
pub struct LostPage(Mutex<Lost>);

impl LostPage {
    fn set(&self, lost: Lost) {
        *self.0.lock().unwrap_or_else(|err| err.into_inner()) = lost;
    }

    fn take(&self) -> Lost {
        std::mem::take(&mut *self.0.lock().unwrap_or_else(|err| err.into_inner()))
    }

    fn happened(&self) -> bool {
        !matches!(
            *self.0.lock().unwrap_or_else(|err| err.into_inner()),
            Lost::No
        )
    }
}

/// Starts listening to the web view's processes. Call it once, from `setup`.
pub fn watch(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let app = app.clone();
    let _ = window.with_webview(move |webview| {
        let handler = ProcessFailedEventHandler::create(Box::new(move |_, args| {
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            if let Some(args) = args {
                // SAFETY: `args` is live for this call, and `kind` outlives it.
                unsafe { args.ProcessFailedKind(&mut kind) }?;
            }
            // The others come back on their own, or are an iframe's.
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
            {
                lost(&app);
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: the controller is live inside `with_webview`, on the
        // window's thread, and the web view keeps the handler.
        let _ = unsafe {
            webview
                .controller()
                .CoreWebView2()
                .and_then(|page| page.add_ProcessFailed(&handler, &mut token))
        };
    });
}

fn lost(app: &AppHandle) {
    // SAFETY: no pointers. Windows is closing everything: not a fault.
    let closing = unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) } != 0;
    let state = app.state::<LostPage>();
    if closing || state.happened() {
        return;
    }
    let was = app
        .get_webview_window("main")
        .map_or(WindowWas::InFront, |window| WindowWas::of(&window));
    let args: Vec<_> = std::env::args_os().collect();
    let times = recent(&args, now_ms());
    if times.len() < LIMIT {
        reopen(app, was, &times);
    } else {
        ask(app);
    }
}

/// Ends this app; `at_exit` opens the next one, once this one let go of
/// what keeps Botloft to a single copy.
fn reopen(app: &AppHandle, was: WindowWas, times: &[u64]) {
    let args: Vec<_> = std::env::args_os().collect();
    app.state::<LostPage>()
        .set(Lost::Reopening(next_args(&args, was, times)));
    app.exit(0);
}

fn ask(app: &AppHandle) {
    app.state::<LostPage>().set(Lost::Asking);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    let words = Words::of_the_system();
    let app = app.clone();
    app.clone()
        .dialog()
        .message(words.body)
        .title("Botloft")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            words.again.into(),
            words.close.into(),
        ))
        .show(move |again| {
            if again {
                reopen(&app, WindowWas::InFront, &[]);
            } else {
                app.exit(0);
            }
        });
}

/// Botloft was opened again while the owner is being asked: that is a yes.
/// Returns whether it was so.
#[cfg(not(debug_assertions))]
pub fn opened_again(app: &AppHandle) -> bool {
    let happened = app.state::<LostPage>().happened();
    if happened {
        reopen(app, WindowWas::InFront, &[]);
    }
    happened
}

/// The last thing this app does: opens the next one, if a lost page is why
/// it ends.
pub fn at_exit(app: &AppHandle) {
    if let Lost::Reopening(args) = app.state::<LostPage>().take() {
        let mut env = app.env();
        env.args_os = args;
        app.cleanup_before_exit();
        tauri::process::restart(&env);
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_millis() as u64)
}

#[cfg(test)]
mod tests;
