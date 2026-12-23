//! The combo boxes of the tests' window. The first adds an option as its
//! list opens, as some apps do; told of a choice, the window renames itself
//! "Chosen", or "Opened and chosen" when the list opened for it. The other,
//! only when asked, draws its options itself.

use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::Controls::{
    CBEIF_TEXT, CBEM_INSERTITEMW, COMBOBOXEXITEMW, ICC_USEREX_CLASSES, INITCOMMONCONTROLSEX,
    InitCommonControlsEx,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CB_ADDSTRING, CB_GETCOUNT, CBN_DROPDOWN, CBN_SELCHANGE, CBS_DROPDOWNLIST, CreateWindowExW,
    SendMessageW, SetWindowTextW, WINDOW_EX_STYLE, WINDOW_STYLE, WS_CHILD, WS_VISIBLE,
};
use windows::core::{PWSTR, w};

use super::test_window::add;

/// The options it starts with: "large" is not "Large".
const OPTIONS: [&str; 3] = ["Small", "large", "Large"];
/// The option it has only once its list opened.
pub const LATE: &str = "Medium";
/// The options of the one that draws them.
const DRAWN: [&str; 2] = ["Red", "Blue"];

/// # Safety
///
/// `combo` is a combo box of this thread.
pub unsafe fn fill(combo: HWND) {
    for option in OPTIONS {
        // SAFETY: as this function asks.
        unsafe { add(combo, CB_ADDSTRING, option) };
    }
}

/// What `window` does when its combo box, in `lparam`, says `what`.
///
/// # Safety
///
/// `window` and the combo box are of this thread.
pub unsafe fn heard(window: HWND, what: usize, lparam: LPARAM) {
    let combo = HWND(lparam.0 as *mut std::ffi::c_void);
    // SAFETY: messages to our own combo box and window, on their thread.
    unsafe {
        let opened = SendMessageW(combo, CB_GETCOUNT, None, None).0 > OPTIONS.len() as isize;
        if what == CBN_DROPDOWN as usize && !opened {
            add(combo, CB_ADDSTRING, LATE);
        }
        if what == CBN_SELCHANGE as usize {
            let title = if opened {
                w!("Opened and chosen")
            } else {
                w!("Chosen")
            };
            let _ = SetWindowTextW(window, title);
        }
    }
}

/// Adds a combo box that draws its options itself, right of the controls:
/// it holds no text its own search could find.
///
/// # Safety
///
/// `parent` is a window of this thread.
pub unsafe fn drawn(parent: HWND) {
    let classes = INITCOMMONCONTROLSEX {
        dwSize: size_of::<INITCOMMONCONTROLSEX>() as u32,
        dwICC: ICC_USEREX_CLASSES,
    };
    // SAFETY: a child of `parent`, on its thread; the texts live through
    // the calls, which copy them.
    unsafe {
        assert!(InitCommonControlsEx(&classes).as_bool(), "the class");
        let combo = CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            w!("ComboBoxEx32"),
            w!(""),
            WS_CHILD | WS_VISIBLE | WINDOW_STYLE(CBS_DROPDOWNLIST as u32),
            200,
            10,
            160,
            120,
            Some(parent),
            None,
            None,
            None,
        )
        .expect("a combo box");
        for (index, option) in DRAWN.iter().enumerate() {
            let mut text: Vec<u16> = option.encode_utf16().chain(Some(0)).collect();
            let item = COMBOBOXEXITEMW {
                mask: CBEIF_TEXT,
                iItem: index as isize,
                pszText: PWSTR(text.as_mut_ptr()),
                ..Default::default()
            };
            let item = LPARAM(std::ptr::from_ref(&item) as isize);
            SendMessageW(combo, CBEM_INSERTITEMW, None, Some(item));
        }
    }
}
