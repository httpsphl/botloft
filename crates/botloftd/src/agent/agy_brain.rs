//! The folder of an Antigravity conversation (spec 30.3), where the pictures
//! its helpers make land and where they report back: what is new in it, and
//! which picture asked for each new thing is about.

use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde_json::Value;

/// The kind of helper that makes pictures.
pub(super) const HELPER: &str = "image-generator";
/// Where a conversation keeps what its helpers report.
const REPORTS: &str = ".system_generated/messages";
/// Longer than any report of a helper.
const REPORT_MAX: u64 = 256 * 1024;

/// A picture the agent asked for.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Asked {
    pub(super) id: String,
    pub(super) prompt: String,
    /// What the agent calls the helper; a report names it.
    pub(super) role: String,
    /// The shape, when the call says it.
    pub(super) ratio: Option<String>,
}

/// What a look into the folder found.
#[derive(Debug, PartialEq)]
pub(super) enum Found {
    /// The picture of the call `id`, in a file.
    Picture { id: String, file: PathBuf },
    /// One no call asked for: the agent wrote to a helper it already had.
    More(PathBuf),
    /// The helper of the call `id` gave up, and why.
    Refused { id: String, why: String },
}

#[derive(Default)]
pub(super) struct State {
    /// The conversation's folder.
    pub(super) folder: Option<PathBuf>,
    /// The files already dealt with, by name.
    pub(super) known: HashSet<String>,
    /// How big a new picture was at the last look: it is there once it stops
    /// growing.
    sizes: HashMap<String, u64>,
    pub(super) asked: Vec<Asked>,
    pub(super) watching: bool,
}

impl State {
    /// From now on it looks into `folder`: what is there was made before.
    pub(super) fn follow(&mut self, folder: PathBuf) {
        if self.folder.as_ref() == Some(&folder) {
            return;
        }
        self.known = files(&folder, is_picture)
            .into_iter()
            .chain(files(&folder.join(REPORTS), is_report))
            .map(|file| file.name)
            .collect();
        self.folder = Some(folder);
    }

    /// What came since the last look. The `last` one takes a picture as it is.
    pub(super) fn found(&mut self, last: bool) -> Vec<Found> {
        let Some(folder) = self.folder.clone() else {
            return Vec::new();
        };
        let mut found = Vec::new();
        let mut pictures = files(&folder, is_picture);
        pictures.sort_by_key(|file| file.modified);
        let mut unasked = Vec::new();
        for file in &pictures {
            let before = self.sizes.insert(file.name.clone(), file.size);
            let whole = file.size > 0 && (last || before == Some(file.size));
            if !whole || self.known.contains(&file.name) {
                continue;
            }
            let Some(at) = whose(&self.asked, &file.name) else {
                unasked.push(file);
                continue;
            };
            self.known.insert(file.name.clone());
            let id = self.asked.remove(at).id;
            let file = folder.join(&file.name);
            found.push(Found::Picture { id, file });
        }
        for report in files(&folder.join(REPORTS), is_report) {
            if self.known.contains(&report.name) || report.size > REPORT_MAX {
                continue;
            }
            // Half written, it is read at the next look.
            let path = folder.join(REPORTS).join(&report.name);
            let json = std::fs::read(path).ok();
            let Some(json) = json.and_then(|json| serde_json::from_slice(&json).ok()) else {
                continue;
            };
            let Some((role, text)) = of_helper(&json) else {
                self.known.insert(report.name);
                continue;
            };
            let about = pictures.iter().any(|file| text.contains(&file.name));
            if !about {
                if let Some(at) = self.asked.iter().position(|asked| asked.role == role) {
                    let id = self.asked.remove(at).id;
                    found.push(Found::Refused { id, why: text });
                }
                self.known.insert(report.name);
                continue;
            }
            // The helper says which file is a picture of its own; others may
            // be a page the agent looked at.
            let more = unasked.iter().filter(|file| text.contains(&file.name));
            for file in more {
                self.known.insert(file.name.clone());
                found.push(Found::More(folder.join(&file.name)));
            }
            let waits = pictures
                .iter()
                .any(|file| text.contains(&file.name) && !self.known.contains(&file.name));
            if !waits {
                self.known.insert(report.name);
            }
        }
        found
    }
}

/// Which of the pictures asked for is `file`: `agy` names it by what it
/// shows, so the one whose prompt has most of its words; the oldest if
/// nothing tells.
fn whose(asked: &[Asked], file: &str) -> Option<usize> {
    let file = file.to_lowercase();
    let words: Vec<&str> = file
        .split(|ch: char| !ch.is_alphabetic())
        .filter(|word| word.len() > 2)
        .collect();
    let has = |asked: &Asked| {
        let prompt = asked.prompt.to_lowercase();
        words.iter().filter(|word| prompt.contains(**word)).count()
    };
    (0..asked.len()).max_by_key(|at| (has(&asked[*at]), Reverse(*at)))
}

/// The role of the helper that wrote a report, and what it says; `None` for
/// one that makes no pictures.
fn of_helper(report: &Value) -> Option<(String, String)> {
    let title = report["renderDetails"]["messageTitle"].as_str()?;
    let from = title.strip_suffix(&format!(" ({HELPER})"))?;
    let role = from.strip_prefix("Message from ").unwrap_or(from);
    Some((role.to_owned(), report["content"].as_str()?.to_owned()))
}

struct File {
    name: String,
    size: u64,
    modified: Option<std::time::SystemTime>,
}

/// The plain files of `folder` whose name passes; a link is none.
fn files(folder: &Path, passes: fn(&str) -> bool) -> Vec<File> {
    let entries = std::fs::read_dir(folder).into_iter().flatten().flatten();
    entries
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let meta = entry.metadata().ok()?;
            (meta.is_file() && passes(&name)).then(|| File {
                name,
                size: meta.len(),
                modified: meta.modified().ok(),
            })
        })
        .collect()
}

fn is_picture(name: &str) -> bool {
    let extension = Path::new(name).extension().and_then(|ext| ext.to_str());
    extension.is_some_and(|ext| {
        ["png", "jpg", "jpeg", "webp"]
            .iter()
            .any(|known| ext.eq_ignore_ascii_case(known))
    })
}

fn is_report(name: &str) -> bool {
    name.ends_with(".json") && name != "read.json"
}

#[cfg(test)]
#[path = "agy_brain_tests.rs"]
mod tests;
