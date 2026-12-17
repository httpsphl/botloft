//! How the window was when its page was lost, to be the same again. One
//! that was not in front must not take the keyboard from what the owner is
//! doing, nor cover it: they may be in a game.

use tauri::{AppHandle, Manager as _, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetClassNameW, GetForegroundWindow, GetWindowLongPtrW, GetWindowThreadProcessId,
    SET_WINDOW_POS_FLAGS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW,
    SetWindowPos, WS_EX_TOPMOST,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowWas {
    InFront,
    Behind,
    Minimized,
    Hidden,
}

impl WindowWas {
    pub const ALL: [Self; 4] = [Self::InFront, Self::Behind, Self::Minimized, Self::Hidden];

    /// What the next copy of the app reads on its command line.
    pub fn name(self) -> &'static str {
        match self {
            Self::InFront => "front",
            Self::Behind => "behind",
            Self::Minimized => "minimized",
            Self::Hidden => "hidden",
        }
    }

    pub fn named(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|was| was.name() == name)
    }

    pub fn of(window: &WebviewWindow) -> Self {
        if !window.is_visible().unwrap_or(true) {
            Self::Hidden
        } else if window.is_minimized().unwrap_or(false) {
            Self::Minimized
        } else {
            let mut owner = 0;
            // SAFETY: a plain handle, and `owner` outlives the call. The
            // owner may be in a dialog of ours, a window of its own.
            unsafe { GetWindowThreadProcessId(in_front(), Some(&mut owner)) };
            if owner == std::process::id() {
                Self::InFront
            } else {
                Self::Behind
            }
        }
    }

    /// Before the window is made. Showing it later always takes the
    /// keyboard; made visible and without the focus, it does not.
    pub fn prepare(self, config: &mut tauri::Config) {
        if self == Self::InFront {
            return;
        }
        for window in &mut config.app.windows {
            window.focus = false;
            window.visible = self == Self::Behind;
        }
    }

    /// Once the window is made.
    pub fn restore(self, app: &AppHandle) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        match self {
            Self::InFront => crate::window::bring_forward(app),
            Self::Behind => {
                if let Ok(own) = window.hwnd() {
                    put_behind(own, in_front());
                }
            }
            Self::Minimized => {
                let _ = window.minimize();
                // `show` would hand it the keyboard, minimized and all. On a
                // window already there it changes nothing, but Tauri has to
                // know that this one is.
                if let Ok(own) = window.hwnd() {
                    arrange(own, None, SWP_SHOWWINDOW | SWP_NOZORDER);
                }
                let _ = window.show();
            }
            Self::Hidden => {}
        }
    }
}

fn in_front() -> HWND {
    // SAFETY: no arguments; it answers with a handle or null.
    unsafe { GetForegroundWindow() }
}

/// A new window is made above the others, even without the focus. It goes
/// under the one in use, except where that would go wrong: under the desktop
/// nobody sees it, and next to a window that is always on top it would
/// become one too.
fn put_behind(own: HWND, front: HWND) {
    if front.is_invalid() || front == own || is_desktop(front) || is_always_on_top(front) {
        return;
    }
    arrange(own, Some(front), SET_WINDOW_POS_FLAGS(0));
}

/// Changes only what `flags` say, never the place, the size or the focus.
fn arrange(own: HWND, after: Option<HWND>, flags: SET_WINDOW_POS_FLAGS) {
    let flags = flags | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE;
    // SAFETY: plain handles; one that is gone by now is only an error.
    let _ = unsafe { SetWindowPos(own, after, 0, 0, 0, 0, flags) };
}

fn is_always_on_top(window: HWND) -> bool {
    // SAFETY: a plain handle; a window that is gone answers 0.
    let style = unsafe { GetWindowLongPtrW(window, GWL_EXSTYLE) };
    style & WS_EX_TOPMOST.0 as isize != 0
}

fn is_desktop(window: HWND) -> bool {
    let mut name = [0; 16];
    // SAFETY: the buffer is live for the call, which is told its length.
    let length = unsafe { GetClassNameW(window, &mut name) };
    let name = String::from_utf16_lossy(&name[..usize::try_from(length).unwrap_or(0)]);
    matches!(name.as_str(), "Progman" | "WorkerW")
}
