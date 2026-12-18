//! Everything the agents made, in one list (spec 51): the files of every
//! crew, each once and with the agent that made it when that is known, and
//! the documents shown in the chats. The app could ask for each agent's
//! files, but agents of one crew share its work folder: it would be walked
//! once per agent, and every file in it would come back as many times.

use std::collections::HashMap;
use std::collections::hash_map::Entry;
use std::path::{Path, PathBuf};

use botloft_core::protocol::{
    ChatItem, Crew, LIBRARY_DOCUMENTS_MAX, Library, LibraryFile, MAKER_CREW,
};
use botloft_store::{BotRecord, Store};

use super::scan::{Found, key, keys, media_type, millis, walk};
use super::{Places, WORKSPACE_SKIP, describe, file_name, places};
use crate::service::{ApiError, ApiResult};
use crate::state::Daemon;

/// The newest files of one crew that its agents made and an owner opens:
/// pictures, documents, sheets, sound, video, pages.
const OPENED_MAX: usize = 150;
/// The newest of each other sort: source, settings and unknown types, which a
/// crew that works on code changes by the hundred, and what nobody is known
/// to have made. They never push out the files above.
const REST_MAX: usize = 50;

type Files = HashMap<String, LibraryFile>;

/// `library.list`.
pub fn library(daemon: &Daemon) -> ApiResult<Library> {
    let (crews, bots) = {
        let store = daemon.store();
        (store.crews(false)?, store.bots(None, false)?)
    };
    let mut documents = documents(daemon)?;
    documents.sort_by_key(|item| std::cmp::Reverse(item.updated_at));
    let mut found = Files::new();
    for crew in &crews {
        // The Maker's crew is no place of the owner's (spec 36.2).
        if crew.system.as_deref() == Some(MAKER_CREW) {
            continue;
        }
        let members: Vec<&BotRecord> = bots.iter().filter(|bot| bot.crew_id == crew.id).collect();
        crew_files(daemon, crew, &members, &mut found)?;
    }
    let mut files: Vec<LibraryFile> = found.into_values().collect();
    files.sort_by(|a, b| {
        b.file
            .modified_at
            .cmp(&a.file.modified_at)
            .then_with(|| a.file.path.cmp(&b.file.path))
    });
    Ok(Library {
        documents,
        files: newest_of_each(files),
    })
}

/// The documents of every agent. On a connection of its own: with few of them
/// it reads every chat, and the whole daemon would wait for it; on the store
/// itself only in memory (the tests).
fn documents(daemon: &Daemon) -> ApiResult<Vec<ChatItem>> {
    let file = daemon.store().file();
    Ok(match file {
        Some(db) => Store::open_read_only(&db)?.all_documents(LIBRARY_DOCUMENTS_MAX)?,
        None => daemon.store().all_documents(LIBRARY_DOCUMENTS_MAX)?,
    })
}

/// Adds what `members` made to `found`, the crew's work folder read once.
fn crew_files(
    daemon: &Daemon,
    crew: &Crew,
    members: &[&BotRecord],
    found: &mut Files,
) -> ApiResult<()> {
    let mut theirs = Vec::with_capacity(members.len());
    for bot in members {
        match places(daemon, &bot.id) {
            Ok((bot, places)) => theirs.push((bot, places)),
            // Deleted since the list was read.
            Err(ApiError::NotFound(_)) => {}
            Err(err) => return Err(err),
        }
    }
    let Some((reader, first)) = theirs.first() else {
        return Ok(());
    };
    let since = theirs.iter().map(|(bot, _)| bot.created_at).min();
    for file in walk(&first.work_root(), since.unwrap_or(crew.created_at)) {
        // A folder of the owner's may be a whole project: what nobody here is
        // known to have written counts only if it is something to open.
        if crew.work_folder_chosen && !opened(media_type(&file_name(&file.path))) {
            continue;
        }
        add(found, crew, reader, first, file, Made::Unknown);
    }
    for (bot, places) in &theirs {
        let wrote = keys(&places.written);
        for file in walk(&places.workspace_root(), bot.created_at) {
            let made = if wrote.contains(&key(&file.path)) {
                Made::Wrote
            } else {
                Made::InItsFolder
            };
            add(found, crew, bot, places, file, made);
        }
        for path in places.written.iter().map(PathBuf::from) {
            if let Some(file) = written(places, path) {
                add(found, crew, bot, places, file, Made::Wrote);
            }
        }
    }
    Ok(())
}

/// A file the bot's own calls wrote, if it is still there, not behind a
/// fence, and not its memory or rules.
fn written(places: &Places, path: PathBuf) -> Option<Found> {
    if kept(&places.workspace, &path) {
        return None;
    }
    let meta = std::fs::metadata(&path)
        .ok()
        .filter(std::fs::Metadata::is_file)?;
    let real = path.canonicalize().ok()?;
    places.wrote(&real).then(|| Found {
        size: meta.len(),
        modified_at: millis(&meta),
        path,
    })
}

/// What the bot keeps in its own folder to work, as the walk leaves it out:
/// its memory, its rules and hidden folders.
fn kept(workspace: &Path, path: &Path) -> bool {
    let (root, path) = (key(workspace), key(path));
    let Some(rest) = path
        .strip_prefix(&root)
        .and_then(|rest| rest.strip_prefix('/'))
    else {
        return false;
    };
    let top = rest.split('/').next().unwrap_or_default();
    WORKSPACE_SKIP
        .iter()
        .any(|name| top.eq_ignore_ascii_case(name))
        || rest.split('/').any(|part| part.starts_with('.'))
}

/// How a file is known to be an agent's.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Made {
    /// Its own calls wrote it.
    Wrote,
    /// It is in the agent's own folder.
    InItsFolder,
    /// In the crew's work folder, and nobody is known to have written it.
    Unknown,
}

/// One entry per file: the agent known to have made it wins over the crew,
/// and two crews on one folder do not list it twice.
fn add(found: &mut Files, crew: &Crew, bot: &BotRecord, places: &Places, file: Found, made: Made) {
    let own = made != Made::Unknown;
    let entry = match found.entry(key(&file.path)) {
        Entry::Occupied(entry) if !own || entry.get().own => return,
        entry => entry,
    };
    let folders = [places.work.as_path(), places.workspace.as_path()];
    entry.insert_entry(LibraryFile {
        crew_id: crew.id.clone(),
        bot_id: bot.id.clone(),
        own,
        file: describe(file, made == Made::Wrote, &folders),
    });
}

/// `files`, newest first, with at most so many of each crew.
fn newest_of_each(files: Vec<LibraryFile>) -> Vec<LibraryFile> {
    let mut counts = HashMap::new();
    files
        .into_iter()
        .filter(|entry| {
            let opened = opened(&entry.file.media_type);
            let count = counts
                .entry((entry.crew_id.clone(), opened, entry.own))
                .or_insert(0_usize);
            *count += 1;
            *count
                <= if opened && entry.own {
                    OPENED_MAX
                } else {
                    REST_MAX
                }
        })
        .collect()
}

/// Whether an owner opens files of this type, as opposed to source and
/// settings, which read as plain text, and types nobody knows.
fn opened(media_type: &str) -> bool {
    !matches!(
        media_type,
        "text/plain"
            | "application/json"
            | "application/xml"
            | "application/yaml"
            | "application/octet-stream"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use botloft_core::ids::{BotId, CrewId};
    use botloft_core::protocol::BotFile;

    fn file(crew: &CrewId, name: &str, media_type: &str) -> LibraryFile {
        LibraryFile {
            crew_id: crew.clone(),
            bot_id: BotId::generate(),
            own: true,
            file: BotFile {
                path: name.to_owned(),
                name: name.to_owned(),
                folder: String::new(),
                media_type: media_type.to_owned(),
                size: 1,
                modified_at: 0,
                written_by_bot: true,
            },
        }
    }

    #[test]
    fn source_does_not_push_out_what_the_owner_opens() {
        let (code, blog) = (CrewId::generate(), CrewId::generate());
        let mut files: Vec<_> = (0..500)
            .map(|n| file(&code, &format!("{n}.rs"), "text/plain"))
            .collect();
        files.push(file(&code, "report.pdf", "application/pdf"));
        files.push(file(&blog, "notes.txt", "text/plain"));
        let kept = newest_of_each(files);
        assert_eq!(kept.len(), REST_MAX + 2);
        assert_eq!(kept[0].file.name, "0.rs", "the newest stay");
        assert!(kept.iter().any(|entry| entry.file.name == "report.pdf"));
        assert!(kept.iter().any(|entry| entry.file.name == "notes.txt"));
    }

    #[test]
    fn memory_rules_and_hidden_files_are_kept_out() {
        let root = Path::new("/crews/ops/scout");
        for path in [
            "CLAUDE.md",
            "AGENTS.md",
            "memory/clients.md",
            ".claude/rules/a.md",
            "attachments/x.png",
        ] {
            assert!(kept(root, &root.join(path)), "{path}");
        }
        for path in ["report.md", "notes/CLAUDE.md", "site/memory/x.md"] {
            assert!(!kept(root, &root.join(path)), "{path}");
        }
        assert!(!kept(root, Path::new("/crews/ops/scout-2/CLAUDE.md")));
    }
}
