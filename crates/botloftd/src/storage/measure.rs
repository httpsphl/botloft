//! One measurement of everything Botloft keeps on disk, by kind, by agent,
//! and the folders of agents that no longer exist.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use botloft_core::protocol::{
    AgentStorage, Crew, DiskSpace, LeftoverFolder, StorageKind, StoragePart, StorageUsage,
};
use botloft_store::{BotRecord, DbFiles, compact_needs};

use super::walk;
use crate::paths::Paths;
use crate::platform;

/// The folders under the home that hold local copies.
const COPIES: &[&str] = &["before-update", "exports", "cloud-download", "restore"];
/// Where the database and settings from before a restore are kept.
const BEFORE_RESTORE: &str = "before-restore";
/// The most leftover folders listed.
const LEFTOVERS_MAX: usize = 20;

/// What a measurement reads from the store, read before the walk so the
/// store is not held meanwhile.
pub struct Known {
    pub bots: Vec<BotRecord>,
    pub crews: Vec<Crew>,
    /// The database's free pages, in bytes.
    pub free_pages: u64,
}

/// Measures everything. The browsers' profiles and the agents' folders,
/// the two big walks, run side by side.
pub fn measure(paths: &Paths, browsers: &Path, known: &Known, now: i64) -> StorageUsage {
    let root = &paths.workspaces_root;
    let (profiles, folders) = std::thread::scope(|scope| {
        let profiles = scope.spawn(|| walk::profiles(browsers));
        let folders = scope.spawn(|| walk::two_levels(root));
        (
            profiles.join().unwrap_or_default(),
            folders.join().unwrap_or_default(),
        )
    });

    let browsers_bytes = profiles.values().map(|p| p.bytes).sum::<u64>();
    let temporary = profiles.values().map(|p| p.temporary).sum::<u64>();
    let folders_bytes = folders
        .iter()
        .filter(|(path, _)| path.parent() == Some(root.as_path()))
        .map(|(_, bytes)| *bytes)
        .sum::<u64>();

    let db = DbFiles::of(&paths.db());
    let copies: Vec<PathBuf> = COPIES.iter().map(|name| paths.home.join(name)).collect();
    let copies_bytes = copies.iter().map(|dir| walk::size(dir, &[])).sum::<u64>();
    let mut restores = vec![paths.home.join(BEFORE_RESTORE)];
    restores.extend(restore_siblings(root));
    let restores_bytes = restores.iter().map(|dir| walk::size(dir, &[])).sum::<u64>();

    // The rest of the home: what the parts above did not count already.
    let mut counted = vec![browsers.to_path_buf(), root.clone()];
    let db_path = paths.db();
    counted.extend(["", "-wal", "-shm"].iter().map(|suffix| {
        let mut name = db_path.as_os_str().to_owned();
        name.push(suffix);
        PathBuf::from(name)
    }));
    counted.extend(copies);
    counted.extend(restores);
    let other = walk::size(&paths.home, &counted);

    let parts = vec![
        part(StorageKind::Browsers, browsers_bytes, temporary),
        part(StorageKind::Folders, folders_bytes, 0),
        part(
            StorageKind::Database,
            db.total(),
            known.free_pages.saturating_add(db.wal),
        ),
        part(StorageKind::Copies, copies_bytes, 0),
        part(StorageKind::Restores, restores_bytes, 0),
        part(StorageKind::Other, other, 0),
    ];

    let mut agents: Vec<AgentStorage> = known
        .bots
        .iter()
        .map(|bot| {
            let folder = known
                .crews
                .iter()
                .find(|crew| crew.id == bot.crew_id)
                .map(|crew| paths.bot_workspace(crew, &bot.slug))
                .and_then(|dir| folders.get(&dir).copied())
                .unwrap_or(0);
            AgentStorage {
                bot_id: bot.id.clone(),
                name: bot.name.clone(),
                archived: bot.archived_at.is_some(),
                folder,
                browser: profiles.get(bot.id.as_str()).map_or(0, |p| p.bytes),
            }
        })
        .collect();
    agents.sort_by(|a, b| {
        b.folder
            .saturating_add(b.browser)
            .cmp(&a.folder.saturating_add(a.browser))
            .then_with(|| a.name.cmp(&b.name))
    });

    let crews: HashSet<&str> = known.crews.iter().map(|crew| crew.slug.as_str()).collect();
    let mut leftovers: Vec<LeftoverFolder> = folders
        .iter()
        .filter(|(path, _)| path.parent() == Some(root.as_path()))
        .filter(|(path, _)| is_leftover(path, &crews))
        .map(|(path, bytes)| LeftoverFolder {
            path: path.display().to_string(),
            bytes: *bytes,
        })
        .collect();
    // All of them, biggest first: [`list_leftovers`] cuts the list after it
    // drops the crews made during the walk.
    leftovers.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.path.cmp(&b.path)));

    StorageUsage {
        measured_at: now,
        disk: platform::disk_space(&paths.home).map(|(free, total)| DiskSpace { free, total }),
        compact_needs: compact_needs(db.main, known.free_pages),
        parts,
        agents,
        leftovers,
    }
}

fn part(kind: StorageKind, bytes: u64, reclaimable: u64) -> StoragePart {
    StoragePart {
        kind,
        bytes,
        reclaimable: reclaimable.min(bytes),
    }
}

/// Takes out of `leftovers` the folders named as one of the crews' `slugs`,
/// then keeps the biggest [`LEFTOVERS_MAX`]: a crew or an assistant made
/// while the walk ran has its folder and no slug in [`Known::crews`], read
/// before. Cutting first could list fewer than there are.
pub fn list_leftovers<'a>(
    leftovers: &mut Vec<LeftoverFolder>,
    slugs: impl IntoIterator<Item = &'a str>,
) {
    let slugs: HashSet<&str> = slugs.into_iter().collect();
    leftovers.retain(|leftover| {
        Path::new(&leftover.path)
            .file_name()
            .and_then(|name| name.to_str())
            .is_none_or(|name| !slugs.contains(name))
    });
    leftovers.truncate(LEFTOVERS_MAX);
}

/// A folder directly under the agents' root that is no crew's of today.
/// Botloft's own hidden folders there (`.botloft`) are not an agent's.
fn is_leftover(path: &Path, crews: &HashSet<&str>) -> bool {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return false;
    };
    path.symlink_metadata().is_ok_and(|meta| meta.is_dir())
        && !name.starts_with('.')
        && !crews.contains(name)
}

/// The agents' folders moved aside by restores: siblings of the root named
/// `<root name>-before-restore-<time>`.
fn restore_siblings(root: &Path) -> Vec<PathBuf> {
    let (Some(parent), Some(name)) = (root.parent(), root.file_name()) else {
        return Vec::new();
    };
    let prefix = format!("{}-before-restore-", name.to_string_lossy());
    std::fs::read_dir(parent)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|entry| entry.file_name().to_string_lossy().starts_with(&prefix))
        .filter(|entry| entry.file_type().is_ok_and(|kind| !kind.is_symlink()))
        .map(|entry| entry.path())
        .collect()
}
