//! An empty window where Chromium would show a page, for the tests' window.

use std::sync::Once;

use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, RegisterClassW, WINDOW_EX_STYLE, WNDCLASSW, WS_CHILD,
    WS_VISIBLE,
};
use windows::core::{PCWSTR, w};

use super::chromium::PAGE_HOST;

unsafe extern "system" fn page_procedure(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // SAFETY: as Windows does by default.
    unsafe { DefWindowProcW(hwnd, message, wparam, lparam) }
}

/// A child of `parent` with the class of the window Chromium shows a page
/// in, empty, as a page Chromium has not built for readers yet.
///
/// # Safety
///
/// `parent` is a window of this thread.
pub unsafe fn page_host(parent: HWND) {
    static PAGE_ONCE: Once = Once::new();
    let class: Vec<u16> = PAGE_HOST.encode_utf16().chain(Some(0)).collect();
    PAGE_ONCE.call_once(|| {
        // SAFETY: a window class with a procedure of its own; the name is
        // copied.
        unsafe {
            let page = WNDCLASSW {
                lpfnWndProc: Some(page_procedure),
                hInstance: GetModuleHandleW(None).expect("module").into(),
                lpszClassName: PCWSTR(class.as_ptr()),
                ..Default::default()
            };
            assert_ne!(RegisterClassW(&page), 0, "register the page class");
        }
    });
    // SAFETY: a child of `parent`, on its thread, right of the controls.
    unsafe {
        CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            PCWSTR(class.as_ptr()),
            w!(""),
            WS_CHILD | WS_VISIBLE,
            300,
            10,
            90,
            60,
            Some(parent),
            None,
            None,
            None,
        )
        .expect("a page host");
    }
}
