//! A backup made on a Mac and restored on Windows (spec 14.2): the files keep
//! their names where Windows takes them and get names it takes otherwise,
//! the chat's attachments follow, and the crew keeps the folder the Mac had
//! chosen for the owner to choose again.

mod common;

use std::fs::{self, File};
use std::io::{self, Cursor, Write};
use std::path::{Path, PathBuf};

use botloft_core::ids::AttachmentId;
use botloft_store::Store;
use botloftd::backup::restore;
use botloftd::backup::seal::{self, Lock};
use botloftd::paths::Paths;
use common::TestDaemon;
use serde_json::json;
use zip::ZipArchive;
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

const PASSPHRASE: &str = "correct horse";
const MAC_FOLDER: &str = "/Users/chefe/Projetos/site";

/// Files an agent on a Mac may well leave: a time in the name, a name
/// Windows keeps for a device, a folder ending in a dot.
const MAC_FILES: [(&str, &str); 3] = [
    ("workspaces/ops/scout/notas 10:30.md", "meeting notes"),
    ("workspaces/ops/scout/con.md", "the contract"),
    (
        "workspaces/ops/scout/Rascunho final./resumo?.md",
        "the summary",
    ),
];

/// `sealed`, rewritten as a Mac would have made it: the crew's chosen folder
/// is a Mac path, the attachment's name has a colon, and `MAC_FILES` are in.
fn as_from_a_mac(sealed: &Path, out: &Path, scratch: &Path) {
    let mut plain = Vec::new();
    seal::open(
        &mut File::open(sealed).expect("sealed"),
        &mut plain,
        PASSPHRASE,
    )
    .expect("open");
    let mut zip = ZipArchive::new(Cursor::new(plain)).expect("zip");

    let db = scratch.join("botloft.db");
    io::copy(
        &mut zip.by_name("botloft.db").expect("database"),
        &mut File::create(&db).expect("db file"),
    )
    .expect("copy db");
    {
        let store = Store::open(&db).expect("open the Mac's database");
        let mut crew = store.crews(true).expect("crews").remove(0);
        crew.work_folder = MAC_FOLDER.to_owned();
        crew.work_folder_chosen = true;
        store.update_crew(&crew).expect("crew");
        let renamed = store
            .fit_attachment_paths(|path| Some(path.replace("foto.png", "foto 10:30.png")))
            .expect("attachment");
        assert_eq!(renamed, 1);
    }

    let options = SimpleFileOptions::default();
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).expect("entry");
        let name = entry.name().replace("foto.png", "foto 10:30.png");
        if name == "botloft.db" {
            continue;
        }
        if entry.is_dir() {
            writer.add_directory(name, options).expect("dir");
            continue;
        }
        writer.start_file(name, options).expect("file");
        io::copy(&mut entry, &mut writer).expect("copy");
    }
    writer.start_file("botloft.db", options).expect("db entry");
    io::copy(&mut File::open(&db).expect("db"), &mut writer).expect("copy db");
    for (name, text) in MAC_FILES {
        writer.start_file(name, options).expect("mac file");
        writer.write_all(text.as_bytes()).expect("write");
    }
    let plain = writer.finish().expect("finish").into_inner();
    seal::seal(
        &mut Cursor::new(plain),
        &mut File::create(out).expect("out"),
        PASSPHRASE,
    )
    .expect("seal");
}

/// Where a file of `MAC_FILES` lands: Windows refuses `:`, `?`, device names
/// and names ending in a dot; other systems take them as they are.
fn landed(workspaces: &Path, mac: &str, windows: &str) -> PathBuf {
    let relative = if cfg!(windows) { windows } else { mac };
    workspaces.join(relative)
}

#[tokio::test]
async fn a_backup_from_a_mac_opens_on_windows() {
    // The Mac.
    let t = TestDaemon::start().await;
    let mut app = t.session().await;
    let crew = app
        .call("crews.create", json!({ "name": "Ops" }))
        .await
        .expect("crew");
    let bot = json!({ "crewId": crew["id"], "name": "Scout", "role": "Finds", "instructions": "" });
    let bot = app.call("bots.create", bot).await.expect("bot");
    let sent = json!({ "botId": bot["id"], "body": "the photo", "attachments": [
        { "name": "foto.png", "mediaType": "image/png", "data": "cG5n" },
    ] });
    let message = app.call("messages.send", sent).await.expect("message");
    let attachment = message["attachments"][0]["id"]
        .as_str()
        .expect("attachment")
        .to_owned();
    let exported = app
        .call("backup.export", json!({ "passphrase": PASSPHRASE }))
        .await
        .expect("export");
    let scratch = tempfile::tempdir().expect("scratch");
    let from_mac = scratch.path().join("from-mac.botloft");
    as_from_a_mac(
        Path::new(exported["path"].as_str().expect("path")),
        &from_mac,
        scratch.path(),
    );

    // The PC.
    let pc = tempfile::tempdir().expect("pc");
    let paths = Paths::new(pc.path().join("Data"), pc.path().join("Bots"));
    fs::create_dir_all(&paths.home).expect("home");
    drop(Store::open(&paths.db()).expect("its own database"));
    let manifest = restore::stage(&paths, &from_mac, Lock::Passphrase(PASSPHRASE)).expect("stage");
    assert_eq!(manifest.crews[0].name, "Ops");
    restore::confirm(&paths).expect("confirm");
    restore::apply_pending(&paths, "t1")
        .expect("the Mac's backup goes in")
        .expect("applied");

    let root = &paths.workspaces_root;
    for ((mac, text), windows) in MAC_FILES.into_iter().zip([
        "ops/scout/notas 10_30.md",
        "ops/scout/_con.md",
        "ops/scout/Rascunho final/resumo_.md",
    ]) {
        let mac = mac.trim_start_matches("workspaces/");
        let path = landed(root, mac, windows);
        assert_eq!(
            fs::read_to_string(&path).unwrap_or_default(),
            text,
            "{} holds the Mac's file",
            path.display()
        );
    }

    let store = Store::open(&paths.db()).expect("restored database");
    let (stored, _) = store
        .attachment(&attachment.parse::<AttachmentId>().expect("id"))
        .expect("read")
        .expect("the attachment");
    let expected = if cfg!(windows) {
        "foto 10_30.png"
    } else {
        "foto 10:30.png"
    };
    assert!(stored.path.ends_with(expected), "{}", stored.path);
    let file = paths.crew_dir("ops").join("scout").join(&stored.path);
    assert_eq!(fs::read(&file).expect("the attachment's file"), b"png");

    // The Mac's folder stays chosen, for the owner to choose again here.
    let crew = store.crews(true).expect("crews").remove(0);
    assert!(crew.work_folder_chosen);
    assert_eq!(crew.work_folder, MAC_FOLDER);
}
