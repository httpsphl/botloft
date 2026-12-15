use super::*;

/// A schema as an earlier build left it, and two later ones: one whose
/// last migration fails after the one before it has run.
const OLD: &[(u32, &str)] = &[(
    1,
    "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL);",
)];
const PINNED: (u32, &str) = (
    2,
    "ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;",
);
const NEWER: &[(u32, &str)] = &[OLD[0], PINNED];
const BROKEN: &[(u32, &str)] = &[OLD[0], PINNED, (3, "INSERT INTO nowhere VALUES (1);")];

fn version(conn: &Connection) -> u32 {
    conn.pragma_query_value(None, "user_version", |row| row.get(0))
        .expect("version")
}

fn has_pinned(conn: &Connection) -> bool {
    conn.prepare("SELECT pinned FROM notes").is_ok()
}

fn notes(conn: &Connection) -> Vec<String> {
    conn.prepare("SELECT body FROM notes ORDER BY id")
        .expect("query")
        .query_map([], |row| row.get(0))
        .expect("rows")
        .collect::<rusqlite::Result<_>>()
        .expect("notes")
}

/// A database file at `OLD` with one note in it.
fn old_database(dir: &Path) -> PathBuf {
    let db = dir.join("botloft.db");
    let store = Store::init_with(Connection::open(&db).expect("open"), None, OLD).expect("old");
    store
        .conn
        .execute("INSERT INTO notes (body) VALUES ('kept')", [])
        .expect("note");
    db
}

fn open(db: &Path, copies: &CopiesBefore<'_>, migrations: &[(u32, &str)]) -> Result<Store> {
    Store::init_with(
        Connection::open(db).expect("open"),
        Some(copies),
        migrations,
    )
}

fn copies_in(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .map(|entry| {
            entry
                .expect("entry")
                .file_name()
                .into_string()
                .expect("name")
        })
        .collect();
    names.sort();
    names
}

fn at<'a>(dir: &'a Path, stamp: &'a str, keep: usize) -> CopiesBefore<'a> {
    CopiesBefore { dir, stamp, keep }
}

#[test]
fn a_migration_that_fails_takes_the_earlier_ones_back() {
    let mut conn = Connection::open_in_memory().expect("open");
    migrate::apply(&mut conn, OLD).expect("old");
    conn.execute("INSERT INTO notes (body) VALUES ('kept')", [])
        .expect("note");

    let failed = migrate::apply(&mut conn, BROKEN).expect_err("the last migration fails");
    assert!(
        matches!(failed, StoreError::Migration { version: 3, .. }),
        "{failed}"
    );
    assert_eq!(version(&conn), 1, "as the earlier build wrote it");
    assert!(!has_pinned(&conn), "migration 2 went back with 3");
    assert_eq!(notes(&conn), ["kept"]);
    // The build that wrote it still opens it.
    migrate::apply(&mut conn, OLD).expect("old build");
}

#[test]
fn a_database_with_data_is_copied_before_its_schema_changes() {
    let home = tempfile::tempdir().expect("home");
    let db = old_database(home.path());
    let dir = home.path().join("before-update");

    let store = open(&db, &at(&dir, "2026-12-12-031500", 2), NEWER).expect("update");
    assert_eq!(version(&store.conn), 2);
    assert!(has_pinned(&store.conn));

    assert_eq!(copies_in(&dir), ["botloft-v1-2026-12-12-031500.db"]);
    let copy = Connection::open(dir.join("botloft-v1-2026-12-12-031500.db")).expect("copy");
    assert_eq!(version(&copy), 1, "the copy is from before");
    assert!(!has_pinned(&copy));
    assert_eq!(notes(&copy), ["kept"]);
}

#[test]
fn a_new_database_and_one_up_to_date_get_no_copy() {
    let home = tempfile::tempdir().expect("home");
    let db = home.path().join("botloft.db");
    let dir = home.path().join("before-update");
    open(&db, &at(&dir, "a", 2), NEWER).expect("new");
    open(&db, &at(&dir, "b", 2), NEWER).expect("again");
    assert!(!dir.exists(), "nothing to copy, so no folder either");

    // The same through the door the daemon uses.
    let real = home.path().join("real.db");
    Store::open_keeping_copy(&real, &at(&dir, "c", 2)).expect("new");
    Store::open_keeping_copy(&real, &at(&dir, "d", 2)).expect("again");
    assert!(!dir.exists());
}

#[test]
fn a_failed_update_leaves_the_copy_and_the_database_as_it_was() {
    let home = tempfile::tempdir().expect("home");
    let db = old_database(home.path());
    let dir = home.path().join("before-update");

    let Err(failed) = open(&db, &at(&dir, "one", 2), BROKEN) else {
        panic!("the update fails");
    };
    let StoreError::Migration {
        version: 3,
        copy: Some(copy),
        ..
    } = failed
    else {
        panic!("{failed}");
    };
    assert_eq!(copy, dir.join("botloft-v1-one.db"));
    assert_eq!(notes(&Connection::open(&copy).expect("copy")), ["kept"]);

    // Trying again keeps one copy of that schema, the newest.
    assert!(open(&db, &at(&dir, "two", 2), BROKEN).is_err());
    assert_eq!(copies_in(&dir), ["botloft-v1-two.db"]);

    let store = Store::init_with(Connection::open(&db).expect("open"), None, OLD)
        .expect("the earlier build opens it");
    assert_eq!(version(&store.conn), 1);
    assert_eq!(notes(&store.conn), ["kept"]);
}

#[test]
fn a_real_database_whose_update_fails_says_where_the_copy_is() {
    let home = tempfile::tempdir().expect("home");
    let db = home.path().join("botloft.db");
    let dir = home.path().join("before-update");
    let last = migrate::LATEST_VERSION;
    {
        let store = Store::open(&db).expect("store");
        // As if the last migration had not run: running it again fails.
        store
            .conn
            .pragma_update(None, "user_version", last - 1)
            .expect("version");
    }
    let Err(failed) = Store::open_keeping_copy(&db, &at(&dir, "now", 2)) else {
        panic!("the update fails");
    };
    let StoreError::Migration { version, copy, .. } = failed else {
        panic!("{failed}");
    };
    assert_eq!(version, last);
    let copy = copy.expect("a copy was made");
    assert_eq!(copy, dir.join(format!("botloft-v{}-now.db", last - 1)));
    assert!(copy.exists());
    let after = Connection::open(&db).expect("open");
    assert_eq!(self::version(&after), last - 1, "nothing changed");
}

#[test]
fn the_newest_copy_of_the_last_versions_stays() {
    let home = tempfile::tempdir().expect("home");
    let db = old_database(home.path());
    let dir = home.path().join("before-update");
    fs::create_dir_all(&dir).expect("dir");
    fs::write(dir.join("notes.txt"), b"mine").expect("the owner's file");
    fs::write(dir.join("botloft-vX-old.db"), b"not a copy").expect("file");

    let third: (u32, &str) = (3, "CREATE TABLE tags (id INTEGER PRIMARY KEY);");
    let fourth: (u32, &str) = (4, "CREATE TABLE marks (id INTEGER PRIMARY KEY);");
    open(&db, &at(&dir, "2026-01-01", 2), NEWER).expect("to 2");
    open(&db, &at(&dir, "2026-02-01", 2), &[OLD[0], PINNED, third]).expect("to 3");
    assert_eq!(
        copies_in(&dir),
        [
            "botloft-v1-2026-01-01.db",
            "botloft-v2-2026-02-01.db",
            "botloft-vX-old.db",
            "notes.txt"
        ]
    );
    // A clock set back: the copy just made still stays, and the oldest goes.
    open(
        &db,
        &at(&dir, "2025-12-31", 2),
        &[OLD[0], PINNED, third, fourth],
    )
    .expect("to 4");
    assert_eq!(
        copies_in(&dir),
        [
            "botloft-v2-2026-02-01.db",
            "botloft-v3-2025-12-31.db",
            "botloft-vX-old.db",
            "notes.txt"
        ]
    );
}

#[test]
fn two_copies_in_the_same_moment_do_not_collide() {
    let home = tempfile::tempdir().expect("home");
    let db = old_database(home.path());
    let dir = home.path().join("before-update");
    fs::create_dir_all(&dir).expect("dir");
    fs::write(dir.join("botloft-v1-now.db"), b"").expect("taken");
    let Err(StoreError::Migration {
        copy: Some(copy), ..
    }) = open(&db, &at(&dir, "now", 2), BROKEN)
    else {
        panic!("the update fails after its copy");
    };
    assert_eq!(copy, dir.join("botloft-v1-now-2.db"));
    assert_eq!(notes(&Connection::open(&copy).expect("copy")), ["kept"]);
}

#[test]
fn without_the_copy_nothing_changes() {
    let home = tempfile::tempdir().expect("home");
    let db = old_database(home.path());
    // A file where the folder should be: the copy cannot be made.
    let dir = home.path().join("before-update");
    fs::write(&dir, b"in the way").expect("file");

    let Err(failed) = open(&db, &at(&dir, "now", 2), NEWER) else {
        panic!("no copy, no update");
    };
    assert!(matches!(failed, StoreError::CopyBefore(_)), "{failed}");
    let after = Connection::open(&db).expect("open");
    assert_eq!(version(&after), 1);
    assert!(!has_pinned(&after));
}
