use std::cell::RefCell;
use std::fs;
use std::path::{Path, PathBuf};

use botloft_core::protocol::LeftoverFolder;
use botloft_store::{DbFiles, Store};

use super::clean::browser_temporary;
use super::measure::list_leftovers;
use super::walk::{self, is_temporary_name};
use super::{NO_ROOM, compact, room_to_compact};
use crate::service::ApiError;

fn file(path: &Path, bytes: usize) {
    fs::create_dir_all(path.parent().expect("parent")).expect("dirs");
    fs::write(path, vec![b'x'; bytes]).expect("write");
}

/// A link to a directory, or `None` where this user may not make one. On
/// Windows a symbolic link needs a privilege or developer mode, so a
/// junction, which needs neither, stands in for it.
fn dir_link(target: &Path, link: &Path) -> Option<()> {
    #[cfg(windows)]
    {
        if std::os::windows::fs::symlink_dir(target, link).is_ok() {
            return Some(());
        }
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .ok()?;
        made.status.success().then_some(())
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(target, link).ok()
    }
}

#[test]
fn sizes_add_up_files_and_count_a_missing_path_as_nothing() {
    let dir = tempfile::tempdir().expect("dir");
    file(&dir.path().join("a.bin"), 100);
    file(&dir.path().join("sub").join("b.bin"), 50);
    file(&dir.path().join("sub").join("deep").join("c.bin"), 25);
    assert_eq!(walk::size(dir.path(), &[]), 175);
    assert_eq!(walk::size(&dir.path().join("a.bin"), &[]), 100);
    assert_eq!(walk::size(&dir.path().join("missing"), &[]), 0);
    assert_eq!(walk::size(dir.path(), &[dir.path().join("sub")]), 100);
}

#[test]
fn a_link_is_never_followed() {
    let dir = tempfile::tempdir().expect("dir");
    let outside = dir.path().join("outside");
    file(&outside.join("big.bin"), 1000);
    let measured = dir.path().join("measured");
    file(&measured.join("small.bin"), 10);
    if dir_link(&outside, &measured.join("link")).is_none() {
        eprintln!("skipped: this user may not make links here");
        return;
    }
    assert_eq!(walk::size(&measured, &[]), 10);
    assert_eq!(walk::size(&measured.join("link"), &[]), 0);
}

#[test]
fn temporary_directories_are_found_at_two_levels_only() {
    assert!(is_temporary_name("Cache"));
    assert!(is_temporary_name("code cache"));
    assert!(is_temporary_name("GPUCache"));
    assert!(!is_temporary_name("Cookies"));
    assert!(!is_temporary_name("Network"));

    let root = tempfile::tempdir().expect("dir");
    let profile = root.path().join("bot_one");
    file(&profile.join("Default").join("Cache").join("data_1"), 300);
    file(&profile.join("GrShaderCache").join("data"), 40);
    file(&profile.join("Default").join("Network").join("Cookies"), 20);
    // Three levels down is not a profile's temporary directory.
    file(
        &profile
            .join("Default")
            .join("Extensions")
            .join("Cache")
            .join("x"),
        7,
    );
    file(&profile.join("Local State"), 3);

    let found = walk::profiles(root.path());
    let size = found["bot_one"];
    assert_eq!(size.bytes, 370);
    assert_eq!(size.temporary, 340);

    let mut dirs = walk::temporary_dirs(&profile);
    dirs.sort();
    assert_eq!(
        dirs,
        vec![
            profile.join("Default").join("Cache"),
            profile.join("GrShaderCache"),
        ]
    );
}

#[test]
fn two_levels_keeps_the_crews_and_their_agents() {
    let root = tempfile::tempdir().expect("dir");
    file(&root.path().join("site").join("writer").join("a.md"), 30);
    file(&root.path().join("site").join("shared").join("b.md"), 20);
    file(&root.path().join("site").join("notes.txt"), 5);
    let sizes = walk::two_levels(root.path());
    assert_eq!(sizes[&root.path().join("site")], 55);
    assert_eq!(sizes[&root.path().join("site").join("writer")], 30);
    assert_eq!(sizes[&root.path().join("site").join("notes.txt")], 5);
}

#[test]
fn clearing_removes_temporary_files_keeps_cookies_and_skips_open_profiles() {
    let root = tempfile::tempdir().expect("dir");
    let closed = root.path().join("bot_closed");
    file(&closed.join("Default").join("Cache").join("data_1"), 500);
    file(
        &closed
            .join("Default")
            .join("Code Cache")
            .join("js")
            .join("x"),
        100,
    );
    file(&closed.join("ShaderCache").join("y"), 50);
    file(&closed.join("Default").join("Network").join("Cookies"), 20);
    let open = root.path().join("bot_open");
    file(&open.join("Default").join("Cache").join("data_1"), 400);

    let cleared = browser_temporary(root.path(), |profile| (profile != "bot_open").then_some(()));

    assert_eq!(cleared.freed, 650);
    assert_eq!(cleared.skipped, 1);
    assert!(!closed.join("Default").join("Cache").exists());
    assert!(!closed.join("Default").join("Code Cache").exists());
    assert!(!closed.join("ShaderCache").exists());
    assert!(
        closed
            .join("Default")
            .join("Network")
            .join("Cookies")
            .is_file()
    );
    assert!(open.join("Default").join("Cache").join("data_1").is_file());
}

#[test]
fn clearing_never_goes_through_a_link() {
    let dir = tempfile::tempdir().expect("dir");
    let root = dir.path().join("browsers");
    let elsewhere = dir.path().join("elsewhere");
    file(&elsewhere.join("keep.bin"), 10);
    let profile = root.join("bot_one");
    fs::create_dir_all(profile.join("Default")).expect("profile");
    if dir_link(&elsewhere, &profile.join("Default").join("Cache")).is_none() {
        eprintln!("skipped: this user may not make links here");
        return;
    }
    let cleared = browser_temporary(&root, |_| Some(()));
    assert_eq!(cleared.freed, 0);
    assert!(elsewhere.join("keep.bin").is_file());
}

#[test]
fn a_missing_browsers_folder_clears_nothing() {
    let dir = tempfile::tempdir().expect("dir");
    let cleared = browser_temporary(&dir.path().join("none"), |_| Some(()));
    assert_eq!(cleared.freed, 0);
    assert_eq!(cleared.skipped, 0);
}

#[test]
fn compacting_waits_for_enough_free_room_unless_the_disk_cannot_say() {
    assert!(room_to_compact(Some(100), 100));
    assert!(room_to_compact(Some(101), 100));
    assert!(!room_to_compact(Some(99), 100));
    assert!(!room_to_compact(Some(0), 1));
    // The system cannot say: it runs as it always did.
    assert!(room_to_compact(None, u64::MAX));
}

#[test]
fn a_compaction_without_room_is_refused_before_it_starts() {
    let dir = tempfile::tempdir().expect("dir");
    let db = dir.path().join("botloft.db");
    let store = Store::open(&db).expect("store");
    let sizes = || {
        let files = DbFiles::of(&db);
        (files.main, files.wal, files.shm)
    };
    let before = sizes();
    let asked: RefCell<Vec<PathBuf>> = RefCell::default();

    let refused = compact(&store, Path::new("unused"), |disk| {
        asked.borrow_mut().push(disk.to_path_buf());
        Some(0)
    });
    match refused {
        Err(ApiError::Validation(why)) => assert!(why.to_string().contains(NO_ROOM), "{why}"),
        _ => panic!("a compaction with no free room must be refused"),
    }
    // The disk asked about is the one the database is on, and nothing ran.
    // SQLite gives the real path: on macOS the temporary folder under `/var`
    // is `/private/var`.
    let real = |path: &Path| path.canonicalize().expect("real path");
    let asked: Vec<PathBuf> = asked.borrow().iter().map(|disk| real(disk)).collect();
    assert_eq!(asked, [real(dir.path())]);
    assert_eq!(sizes(), before);

    // With room, or when the system cannot say, it runs.
    for free in [Some(u64::MAX), None] {
        let ran = compact(&store, Path::new("unused"), |_| free);
        assert!(matches!(ran, Ok(done) if done.settled), "{free:?}");
    }
}

#[test]
fn a_crew_made_during_the_walk_is_no_leftover() {
    let root = Path::new("agents");
    let folder = |name: &str, bytes| LeftoverFolder {
        path: root.join(name).display().to_string(),
        bytes,
    };
    let mut leftovers = vec![folder("gone", 500), folder("new-crew", 10)];
    list_leftovers(&mut leftovers, ["ops", "new-crew"]);
    assert_eq!(leftovers, vec![folder("gone", 500)]);
}

#[test]
fn the_list_is_cut_after_the_new_crews_are_dropped() {
    let root = Path::new("agents");
    let folder = |name: &str, bytes| LeftoverFolder {
        path: root.join(name).display().to_string(),
        bytes,
    };
    // Biggest first, as the measurement sorts them: the new crew on top,
    // then 21 true leftovers.
    let mut leftovers = vec![folder("new-crew", 9_000)];
    leftovers.extend((0..21_u64).map(|i| folder(&format!("gone-{i:02}"), 1_000 - i)));
    list_leftovers(&mut leftovers, ["new-crew"]);
    assert_eq!(leftovers.len(), 20);
    assert_eq!(leftovers[0], folder("gone-00", 1_000));
    assert_eq!(leftovers[19], folder("gone-19", 981));
}
