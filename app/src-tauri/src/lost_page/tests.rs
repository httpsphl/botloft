use super::*;

fn args(list: &[&str]) -> Vec<OsString> {
    list.iter().map(OsString::from).collect()
}

#[test]
fn the_next_copy_learns_how_the_window_was() {
    for was in WindowWas::ALL {
        let next = next_args(&args(&["Botloft.exe"]), was, &[5, 9]);
        assert_eq!(reopened(&next), Some((was, vec![5, 9])));
    }
}

#[test]
fn the_next_copy_was_not_opened_at_sign_in() {
    let signed_in = args(&["Botloft.exe", AUTOSTART_ARG]);
    // Opened at sign-in and brought up since: the window comes back.
    let shown = next_args(&signed_in, WindowWas::InFront, &[5]);
    assert_eq!(shown, args(&["Botloft.exe", "--reopened=front,5"]));
    let hidden = next_args(&signed_in, WindowWas::Hidden, &[5]);
    let expected = args(&["Botloft.exe", "--reopened=hidden,5"]);
    assert_eq!(hidden, expected);
    // Again and again, the arguments do not pile up.
    assert_eq!(next_args(&hidden, WindowWas::Hidden, &[5]), expected);
}

#[test]
fn only_losses_close_together_count() {
    let first = args(&["Botloft.exe"]);
    assert_eq!(recent(&first, 1_000), [1_000]);
    let second = next_args(&first, WindowWas::InFront, &[1_000]);
    assert_eq!(recent(&second, 60_000), [1_000, 60_000]);
    let third = next_args(&second, WindowWas::InFront, &[1_000, 60_000]);
    assert_eq!(recent(&third, 90_000).len(), LIMIT);
    // Two minutes on, it was an accident after all.
    assert_eq!(recent(&third, 60_000 + RECENT_MS), [60_000 + RECENT_MS]);
}

#[test]
fn an_argument_it_cannot_read_is_no_reopening() {
    for odd in ["--reopened=", "--reopened=sideways,5", "--other", "front,5"] {
        assert_eq!(reopened(&args(&["Botloft.exe", odd])), None, "{odd}");
    }
    let half = args(&["Botloft.exe", "--reopened=behind,x,7"]);
    assert_eq!(reopened(&half), Some((WindowWas::Behind, vec![7])));
}

#[test]
fn only_a_loss_just_now_decides_how_the_window_opens() {
    let next = next_args(&args(&["Botloft.exe"]), WindowWas::Behind, &[1_000, 5_000]);
    assert_eq!(reopening(&next, 6_000), Some(WindowWas::Behind));
    // An update, hours later, opens the app with the same arguments.
    assert_eq!(reopening(&next, 5_000 + RECENT_MS), None);
    assert_eq!(reopening(&args(&["Botloft.exe"]), 6_000), None);
}

#[test]
fn only_a_window_that_was_behind_is_made_visible_and_without_the_focus() {
    // What the app's own configuration says of its window.
    let made = |was: WindowWas| {
        let window = tauri::utils::config::WindowConfig {
            visible: false,
            ..Default::default()
        };
        let mut config = tauri::Config::default();
        config.app.windows = vec![window];
        was.prepare(&mut config);
        let window = &config.app.windows[0];
        (window.visible, window.focus)
    };
    assert_eq!(made(WindowWas::InFront), (false, true));
    assert_eq!(made(WindowWas::Behind), (true, false));
    assert_eq!(made(WindowWas::Minimized), (false, false));
    assert_eq!(made(WindowWas::Hidden), (false, false));
}
