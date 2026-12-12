use botloft_store::LATEST_VERSION;

use super::*;

const STAMP: &str = "2026-12-12-031500";

fn paths(home: &Path) -> Paths {
    Paths::new(home.to_owned(), home.join("workspaces"))
}

/// A database of this build with the owner's data in it.
fn database(paths: &Paths) {
    let store = Store::open(&paths.db()).expect("store");
    store.set_owner_instructions("keep me").expect("data");
}

fn set_schema(paths: &Paths, version: u32) {
    rusqlite::Connection::open(paths.db())
        .expect("open")
        .pragma_update(None, "user_version", version)
        .expect("version");
}

fn kept(paths: &Paths) -> String {
    Store::open(&paths.db())
        .expect("store")
        .owner_instructions()
        .expect("read")
}

/// The failure of a start that must not open the database.
fn failed(opened: Result<Store, StartFailure>) -> StartFailure {
    match opened {
        Ok(_) => panic!("the database opened"),
        Err(failure) => failure,
    }
}

#[test]
fn a_failed_update_is_written_down_in_the_owners_words() {
    let home = tempfile::tempdir().expect("home");
    let paths = paths(home.path());
    database(&paths);
    // As if the last migration had not run: running it again fails.
    set_schema(&paths, LATEST_VERSION - 1);

    let failure = failed(open_store(&paths, STAMP, 42));
    assert_eq!(failure.reason, Reason::DataUpdateFailed);
    assert_eq!(failure.version, VERSION);
    assert_eq!(failure.at, 42);
    let copy = failure.copy.clone().expect("a copy was kept");
    assert!(
        Path::new(&copy).starts_with(home.path().join(COPIES_DIR)),
        "{copy}"
    );
    assert!(Path::new(&copy).is_file());
    assert!(failure.message.contains(&copy), "{}", failure.message);
    assert!(
        failure
            .message
            .contains(&format!("step {LATEST_VERSION} of the update failed")),
        "{}",
        failure.message
    );
    assert!(!failure.message.contains("daemon"), "plain words");

    // What `service install` and the app read.
    assert_eq!(read(home.path()), Some(failure.clone()));
    let json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(file(home.path())).expect("file"))
            .expect("json");
    assert_eq!(json["reason"], "data_update_failed");
    assert_eq!(json["copy"], copy);
    // The same Botloft would only fail again: nothing tries until asked.
    assert_eq!(settled(home.path()), Some(failure));
    assert!(waits_for_the_owner(home.path()));

    // The data is as it was, so once the update works Botloft starts and
    // the record goes.
    set_schema(&paths, LATEST_VERSION);
    drop(open_store(&paths, STAMP, 43).expect("opens"));
    assert_eq!(read(home.path()), None);
    assert!(!waits_for_the_owner(home.path()));
    assert_eq!(kept(&paths), "keep me");
}

#[test]
fn data_of_a_newer_botloft_waits_for_that_botloft() {
    let home = tempfile::tempdir().expect("home");
    let paths = paths(home.path());
    database(&paths);
    set_schema(&paths, LATEST_VERSION + 1);

    let failure = failed(open_store(&paths, STAMP, 1));
    assert_eq!(failure.reason, Reason::DataTooNew);
    assert_eq!(failure.copy, None);
    assert!(!home.path().join(COPIES_DIR).exists(), "nothing to update");
    assert!(waits_for_the_owner(home.path()));

    // Another Botloft's failure says nothing about this one.
    let mut other = failure;
    other.version = "0.0.1".to_owned();
    record(home.path(), &other);
    assert!(!waits_for_the_owner(home.path()));
}

#[test]
fn a_failure_that_may_pass_is_tried_again() {
    let home = tempfile::tempdir().expect("home");
    let paths = paths(home.path());
    database(&paths);
    set_schema(&paths, LATEST_VERSION - 1);
    // A file where the copies' folder should be: no copy, so no update.
    std::fs::write(home.path().join(COPIES_DIR), b"in the way").expect("file");
    let failure = failed(open_store(&paths, STAMP, 1));
    assert_eq!(failure.reason, Reason::DataCopyFailed);
    assert!(failure.message.contains("Nothing was changed"));
    assert_eq!(read(home.path()), Some(failure));
    assert!(
        !waits_for_the_owner(home.path()),
        "the disk may have room now"
    );

    // Not a database at all.
    let broken = tempfile::tempdir().expect("home");
    let paths = self::paths(broken.path());
    std::fs::write(paths.db(), b"this is not a database, not even close").expect("file");
    let failure = failed(open_store(&paths, STAMP, 2));
    assert_eq!(failure.reason, Reason::DataUnreadable);
    assert!(!waits_for_the_owner(broken.path()));
}

#[test]
fn a_new_data_folder_starts_with_no_copy_and_no_record() {
    let home = tempfile::tempdir().expect("home");
    let paths = paths(home.path());
    drop(open_store(&paths, STAMP, 1).expect("new"));
    drop(open_store(&paths, STAMP, 2).expect("again"));
    assert!(!home.path().join(COPIES_DIR).exists());
    assert_eq!(read(home.path()), None);
}

#[test]
fn a_long_error_is_cut_to_one_short_line() {
    let long = format!("first line\n  second {}", "x".repeat(2 * DETAIL_MAX));
    let cut = short(&long);
    assert!(cut.starts_with("first line second xxx"));
    assert!(cut.ends_with("..."));
    assert_eq!(cut.chars().count(), DETAIL_MAX + 3);
    assert_eq!(short("as it is"), "as it is");
}
