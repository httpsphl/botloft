//! Choosing in a classic Win32 combo box by its own messages (spec 24.5):
//! the option is set and its app told, as when the arrow keys choose, with
//! the window behind others and the list closed. Accessibility has only
//! the option's default action for that, and Windows does it with a real
//! click of the mouse: it moves the owner's cursor, and is lost, with no
//! error, when something on the computer keeps the click from the list.

use windows::Win32::Foundation::{
    ERROR_ACCESS_DENIED, ERROR_INVALID_WINDOW_HANDLE, HWND, LPARAM, WPARAM,
};
use windows::Win32::UI::Accessibility::IUIAutomationElement;
use windows::Win32::UI::WindowsAndMessaging::{
    CB_FINDSTRINGEXACT, CB_GETCURSEL, CB_GETDROPPEDSTATE, CB_GETLBTEXT, CB_GETLBTEXTLEN,
    CB_SETCURSEL, CB_SHOWDROPDOWN, CBN_SELCHANGE, CBN_SELENDOK, CBS_HASSTRINGS, CBS_OWNERDRAWFIXED,
    CBS_OWNERDRAWVARIABLE, GA_PARENT, GWL_STYLE, GetAncestor, GetDlgCtrlID, GetWindowLongPtrW,
    RealGetWindowClassW, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_COMMAND,
};

use super::super::DesktopError;
use super::act::{TIMEOUT, called};
use super::uia::CALL_MS;

/// A combo box's "none"; for a search, "before the first option".
const NONE: i32 = -1;

/// A combo box of Windows' own class, also under another name, as the ones
/// of Windows Forms and Delphi are.
pub(super) struct ComboBox(HWND);

impl ComboBox {
    /// The combo box behind `element`, when it is one of these.
    pub(super) fn of(element: &IUIAutomationElement) -> Option<Self> {
        // SAFETY: a COM call on a live element, then a plain query on the
        // window it names, into a buffer valid for its length.
        unsafe {
            let hwnd = element.CurrentNativeWindowHandle().ok()?;
            let mut class = [0u16; 32];
            let copied = RealGetWindowClassW(hwnd, &mut class) as usize;
            String::from_utf16_lossy(&class[..copied])
                .eq_ignore_ascii_case("ComboBox")
                .then_some(Self(hwnd))
        }
    }

    /// Chooses `option`. The list opens, for a moment, only when the option
    /// is not found with it closed: some apps fill it as it opens, and some
    /// draw the options themselves, with the text known to accessibility
    /// alone, whose place for the option `place` tells.
    pub(super) fn choose(
        &self,
        option: &str,
        place: impl FnOnce() -> Option<i32>,
    ) -> Result<(), DesktopError> {
        let mut index = self.find(option)?;
        if index.is_none() {
            self.show(true)?;
            index = self.find(option)?;
            if index.is_none() && self.draws() {
                index = place();
            }
        }
        // An open list takes back what is chosen under it as it closes.
        if self.ask(CB_GETDROPPEDSTATE, 0, 0)? != 0 {
            self.show(false)?;
        }
        let index = index.ok_or_else(|| DesktopError::NoOption(option.to_owned()))?;
        if self.ask(CB_GETCURSEL, 0, 0)? == index {
            return Ok(());
        }
        if self.ask(CB_SETCURSEL, index, 0)? != index {
            return Err(DesktopError::Cannot("chosen"));
        }
        // The combo box tells its app only of what a person chooses.
        self.tell(CBN_SELENDOK)?;
        self.tell(CBN_SELCHANGE)
    }

    /// Where the option with exactly this text is. The combo box's own
    /// search takes capitals and small letters as the same.
    fn find(&self, option: &str) -> Result<Option<i32>, DesktopError> {
        let text: Vec<u16> = option.encode_utf16().chain(Some(0)).collect();
        let after = |index| self.ask(CB_FINDSTRINGEXACT, index, text.as_ptr() as isize);
        let mut index = after(NONE)?;
        while index != NONE {
            if self.text(index)? == option {
                return Ok(Some(index));
            }
            let next = after(index)?;
            // Past the last one it starts over.
            if next <= index {
                break;
            }
            index = next;
        }
        Ok(None)
    }

    fn text(&self, index: i32) -> Result<String, DesktopError> {
        let length = usize::try_from(self.ask(CB_GETLBTEXTLEN, index, 0)?).unwrap_or(0);
        let mut buffer = vec![0u16; length + 1];
        let copied = self.ask(CB_GETLBTEXT, index, buffer.as_mut_ptr() as isize)?;
        let copied = usize::try_from(copied).unwrap_or(0).min(length);
        Ok(String::from_utf16_lossy(&buffer[..copied]))
    }

    /// Whether it draws its options itself and holds no text of theirs.
    fn draws(&self) -> bool {
        // SAFETY: a plain query on a window handle.
        let style = unsafe { GetWindowLongPtrW(self.0, GWL_STYLE) } as i32;
        style & (CBS_OWNERDRAWFIXED | CBS_OWNERDRAWVARIABLE) != 0 && style & CBS_HASSTRINGS == 0
    }

    fn show(&self, open: bool) -> Result<(), DesktopError> {
        self.ask(CB_SHOWDROPDOWN, i32::from(open), 0).map(|_| ())
    }

    /// Its answers are whole numbers of 32 bits, also from a 32-bit app.
    fn ask(&self, message: u32, wparam: i32, lparam: isize) -> Result<i32, DesktopError> {
        send(self.0, message, wparam as usize, lparam).map(|answer| answer as i32)
    }

    /// Tells the window the combo box is in what happened to it.
    fn tell(&self, what: u32) -> Result<(), DesktopError> {
        // SAFETY: plain queries on a window handle.
        let (parent, id) = unsafe { (GetAncestor(self.0, GA_PARENT), GetDlgCtrlID(self.0)) };
        let wparam = (what as usize) << 16 | (id as usize & 0xFFFF);
        send(parent, WM_COMMAND, wparam, self.0.0 as isize).map(|_| ())
    }
}

/// Sends a message and waits for its answer, as long as any call to an app
/// may take: one that opens a dialog only answers once it closes.
fn send(hwnd: HWND, message: u32, wparam: usize, lparam: isize) -> Result<usize, DesktopError> {
    let mut answer = 0usize;
    // SAFETY: messages of Windows' own controls, whose texts Windows copies
    // between programs; the caller's buffers live through the call.
    let sent = unsafe {
        SendMessageTimeoutW(
            hwnd,
            message,
            WPARAM(wparam),
            LPARAM(lparam),
            SMTO_ABORTIFHUNG,
            CALL_MS,
            Some(&mut answer),
        )
    };
    if sent.0 != 0 {
        return Ok(answer);
    }
    let why = windows::core::Error::from_thread();
    if why.code() == ERROR_INVALID_WINDOW_HANDLE.to_hresult() {
        return Err(DesktopError::NotThere);
    }
    let late = why.code() != ERROR_ACCESS_DENIED.to_hresult();
    let why = if late { TIMEOUT.into() } else { why };
    called(Err(why)).map(|()| answer)
}
