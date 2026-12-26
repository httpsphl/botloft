//! What a look into the folder of an Antigravity conversation finds, with
//! the files as `agy` 1.6.4 leaves them there.

use serde_json::json;

use super::*;

struct Folder(tempfile::TempDir);

impl Folder {
    fn new() -> (Self, State) {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::create_dir_all(dir.path().join(REPORTS)).expect("dir");
        let state = State {
            folder: Some(dir.path().to_owned()),
            ..State::default()
        };
        (Self(dir), state)
    }

    fn write(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let path = self.0.path().join(name);
        std::fs::write(&path, bytes).expect("file");
        path
    }

    fn report(&self, id: &str, role: &str, kind: &str, text: &str) {
        let title = format!("Message from {role} ({kind})");
        let report = json!({ "renderDetails": { "messageTitle": title }, "content": text });
        self.write(
            &format!("{REPORTS}/{id}.json"),
            report.to_string().as_bytes(),
        );
    }
}

fn wanted(id: &str, role: &str, prompt: &str) -> Asked {
    Asked {
        id: id.into(),
        prompt: prompt.into(),
        role: role.into(),
        ratio: None,
    }
}

fn picture(id: &str, file: PathBuf) -> Found {
    Found::Picture {
        id: id.into(),
        file,
    }
}

#[test]
fn a_picture_is_there_once_it_stops_growing() {
    let (folder, mut state) = Folder::new();
    state.asked = vec![wanted("c-1", "Artist", "A kitten")];
    assert_eq!(state.found(false), []);
    folder.write("kitten_1.jpg", b"");
    assert_eq!(state.found(false), []);
    folder.write("kitten_1.jpg", b"half");
    assert_eq!(state.found(false), []);
    let file = folder.write("kitten_1.jpg", b"the whole");
    assert_eq!(state.found(false), []);
    assert_eq!(state.found(false), [picture("c-1", file)]);
    // Once is enough, also when its helper reports.
    folder.report(
        "m-1",
        "Artist",
        HELPER,
        r"C:\brain\s\kitten_1.jpg: a kitten",
    );
    assert_eq!(state.found(false), []);
    assert_eq!(state.found(true), []);
}

#[test]
fn each_of_several_pictures_goes_to_the_call_it_fits() {
    let (folder, mut state) = Folder::new();
    state.asked = vec![
        wanted("bread", "A", "A bread coming out of the oven"),
        wanted("sweets", "B", "A bakery display case with sweets"),
        wanted("coffee", "C", "Coffee with a croissant"),
    ];
    let coffee = folder.write("coffee_croissant_17983.jpg", b"1");
    assert_eq!(state.found(true), [picture("coffee", coffee)]);
    let sweets = folder.write("bakery_display_case_17984.jpg", b"2");
    assert_eq!(state.found(true), [picture("sweets", sweets)]);
    // A name that says nothing: the oldest still waiting.
    let left = folder.write("img_17985.png", b"3");
    assert_eq!(state.found(true), [picture("bread", left)]);
}

#[test]
fn a_helper_that_gives_up_ends_its_own_wait() {
    let (folder, mut state) = Folder::new();
    state.asked = vec![
        wanted("c-1", "Bread", "A bread"),
        wanted("c-2", "Sweets", "Sweets"),
    ];
    folder.report("m-0", "Reader", "research", "Nothing found.");
    folder.report("m-1", "Sweets", HELPER, "No capacity (HTTP 503).");
    let refused = Found::Refused {
        id: "c-2".into(),
        why: "No capacity (HTTP 503).".into(),
    };
    assert_eq!(state.found(false), [refused]);
    assert_eq!(state.found(false), []);
    assert_eq!(state.asked.len(), 1);
    // Half written, a report waits.
    folder.write(&format!("{REPORTS}/m-2.json"), b"{\"content\":");
    assert_eq!(state.found(false), []);
    folder.report("m-2", "Bread", HELPER, "No capacity.");
    assert_eq!(state.found(false).len(), 1);
}

#[test]
fn a_picture_nobody_asked_for_shows_when_a_helper_says_it_made_it() {
    let (folder, mut state) = Folder::new();
    let page = folder.write("screenshot_1.png", b"a page");
    assert_eq!(state.found(true), []);
    let blue = folder.write("kitten_blue_2.jpg", b"a kitten");
    assert_eq!(state.found(true), []);
    folder.report(
        "m-1",
        "Artist",
        HELPER,
        "Saved at brain/s/kitten_blue_2.jpg",
    );
    assert_eq!(state.found(true), [Found::More(blue)]);
    assert_eq!(state.found(true), []);
    assert!(page.exists());
}
