//! Acting through accessibility on real controls (spec 24.5), in the
//! tests' own window: a click, typing, a check box, a combo box, a long
//! list scrolled, and a password field left alone.

use super::super::{Acted, Action, Control, DesktopError, Scroll, act, read, windows as listed};
use super::test_combo::LATE;
use super::test_window::{ITEMS, TestWindow};

/// The control whose line has `kind` and `name`, as a reading has it.
fn named(window: &TestWindow, kind: &str, name: &str) -> Control {
    read(window.id)
        .expect("read")
        .controls
        .into_iter()
        .find(|control| control.kind == kind && control.name == name)
        .unwrap_or_else(|| panic!("no {kind} {name:?} in the window"))
}

fn with_value(window: &TestWindow, value: &str) -> Control {
    read(window.id)
        .expect("read")
        .controls
        .into_iter()
        .find(|control| control.value.as_deref() == Some(value))
        .unwrap_or_else(|| panic!("no control with the value {value:?}"))
}

/// Whether `done` comes true within two seconds.
fn soon(done: impl Fn() -> bool) -> bool {
    for _ in 0..20 {
        if done() {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    done()
}

fn title(window: &TestWindow) -> String {
    listed()
        .expect("windows")
        .into_iter()
        .find(|found| found.id == window.id)
        .map(|found| found.title)
        .unwrap_or_default()
}

#[test]
fn a_click_reaches_the_button_without_the_mouse() {
    let window = TestWindow::open("Botloft desktop test: click");
    let save = named(&window, "button", "Save");
    assert_eq!(
        act(window.id, &save.runtime_id, &Action::Click).expect("click"),
        Acted::Done
    );
    assert_eq!(title(&window), "Saved");
}

#[test]
fn typing_replaces_a_field_and_a_check_box_toggles() {
    let window = TestWindow::open("Botloft desktop test: type");
    let field = with_value(&window, "hello");
    let typed = Action::Type("Ana Lima".to_owned());
    assert_eq!(
        act(window.id, &field.runtime_id, &typed).expect("type"),
        Acted::Done
    );
    with_value(&window, "Ana Lima");

    let remember = named(&window, "check box", "Remember");
    assert_eq!(remember.checked, Some(true));
    act(window.id, &remember.runtime_id, &Action::Click).expect("toggle");
    assert_eq!(named(&window, "check box", "Remember").checked, Some(false));
}

#[test]
fn a_password_field_is_never_typed_in() {
    let window = TestWindow::open("Botloft desktop test: password");
    let field = read(window.id)
        .expect("read")
        .controls
        .into_iter()
        .find(|control| control.password)
        .expect("the password field");
    let typed = Action::Type("hunter2".to_owned());
    assert!(matches!(
        act(window.id, &field.runtime_id, &typed),
        Err(DesktopError::Password)
    ));
}

fn combo_boxes(window: &TestWindow) -> Vec<Control> {
    let mut controls = read(window.id).expect("read").controls;
    controls.retain(|control| control.kind == "combo box");
    controls
}

/// Chooses `option` in the combo box `index` of the window, and waits for
/// it to show.
fn choose(window: &TestWindow, index: usize, option: &str) {
    let combo = combo_boxes(window).swap_remove(index);
    assert_eq!(
        act(
            window.id,
            &combo.runtime_id,
            &Action::Select(option.to_owned())
        )
        .expect("choose"),
        Acted::Done
    );
    let shown = || combo_boxes(window).swap_remove(index).value;
    assert!(soon(|| shown().as_deref() == Some(option)), "{:?}", shown());
}

#[test]
fn an_option_is_chosen_and_a_long_list_scrolls() {
    let window = TestWindow::open("Botloft desktop test: choose");
    choose(&window, 0, "Large");
    // The app heard of it, and the list never opened: no click of the real
    // mouse, which can be lost, had to land on it.
    assert_eq!(title(&window), "Chosen");
    choose(&window, 0, "large");

    let last = format!("Item {}", ITEMS - 1);
    let shown = |name: &str| {
        read(window.id)
            .expect("read")
            .controls
            .iter()
            .any(|control| control.name == name)
    };
    assert!(!shown(&last), "the end of the list starts out of sight");
    let list = read(window.id)
        .expect("read")
        .controls
        .into_iter()
        .find(|control| control.kind == "list")
        .expect("the list");
    act(window.id, &list.runtime_id, &Action::Scroll(Scroll::Bottom)).expect("scroll");
    assert!(soon(|| shown(&last)), "scrolled to its end");
}

#[test]
fn a_click_on_an_option_of_an_open_list_reaches_nothing_under_it() {
    let window = TestWindow::open("Botloft desktop test: open list");
    let combo = combo_boxes(&window).swap_remove(0);
    act(window.id, &combo.runtime_id, &Action::Click).expect("open it");
    let option = named(&window, "list item", "Large");
    let clicked = act(window.id, &option.runtime_id, &Action::Click).expect("click");
    assert_eq!(clicked, Acted::Done);

    let combo = || combo_boxes(&window).swap_remove(0);
    assert!(soon(|| combo().value.as_deref() == Some("Large")));
    assert_eq!(combo().expanded, Some(false), "its list closed");
    assert_eq!(title(&window), "Opened and chosen");
    // The long list lies under the open one: it took no click.
    let under = read(window.id).expect("read").controls;
    let picked = under.iter().find(|control| control.selected);
    assert!(
        picked.is_none(),
        "{:?}",
        picked.map(|control| &control.name)
    );
}

#[test]
fn a_control_gone_from_the_window_is_said_so() {
    let window = TestWindow::open("Botloft desktop test: gone");
    let missing = [42, 42, 42];
    assert!(matches!(
        act(window.id, &missing, &Action::Click),
        Err(DesktopError::NotThere)
    ));
}

#[test]
fn an_option_the_app_adds_as_the_list_opens_is_chosen() {
    let window = TestWindow::open("Botloft desktop test: late option");
    choose(&window, 0, LATE);
    assert_eq!(title(&window), "Opened and chosen");

    let combo = combo_boxes(&window).swap_remove(0);
    let none = Action::Select("Huge".to_owned());
    assert!(matches!(
        act(window.id, &combo.runtime_id, &none),
        Err(DesktopError::NoOption(_))
    ));
    let combo = combo_boxes(&window).swap_remove(0);
    assert_eq!(combo.value.as_deref(), Some(LATE), "as it was");
    assert_eq!(combo.expanded, Some(false), "and its list closed");
}

#[test]
fn an_option_only_accessibility_reads_is_chosen() {
    let window = TestWindow::with_drawn_combo("Botloft desktop test: drawn options");
    choose(&window, 1, "Blue");
    choose(&window, 1, "Red");
}
