//! What the automatic copies remember between runs, in `autobackup.json` in
//! the data folder (spec 47.5). No secret is here: the account's key is kept
//! with the sign-in.

use std::fs;
use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};

/// Older files also say `enabled` and `every` (spec 27.10); they are ignored.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Saved {
    /// When the last copy this made went up.
    pub last_ok_at: Option<i64>,
    /// What the light copy held when it last went up (or was last seen
    /// unchanged), to tell whether there is something new to send.
    pub fingerprint: Option<String>,
    /// Not before this time; absent means as soon as it can.
    pub next_at: Option<i64>,
    /// The `reason` of the last failure; cleared by the next success.
    pub last_error: Option<String>,
    /// The copies this computer sent, by hand or by itself, oldest first
    /// (the last [`SENT_KEPT`]), so the gate never offers to bring them back.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub sent: Vec<String>,
}

/// How many of the copies this computer sent it remembers: more than the
/// server keeps for an account.
pub const SENT_KEPT: usize = 20;

/// What is stored; nothing stored, or a file that cannot be read, is a
/// fresh start.
pub fn load(file: &Path) -> Saved {
    fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn save(file: &Path, saved: &Saved) -> io::Result<()> {
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec(saved).map_err(io::Error::other)?)?;
    fs::rename(&tmp, file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_kept_and_an_old_or_broken_file_still_reads() {
        let dir = tempfile::tempdir().expect("dir");
        let file = dir.path().join("autobackup.json");
        assert_eq!(load(&file), Saved::default());
        let saved = Saved {
            last_ok_at: Some(5),
            fingerprint: Some("ab".to_owned()),
            next_at: Some(9),
            last_error: Some("offline".to_owned()),
            sent: vec!["cpy_1".to_owned()],
        };
        save(&file, &saved).expect("save");
        assert_eq!(load(&file), saved);
        fs::write(
            &file,
            r#"{"enabled":true,"every":"weekly","last_ok_at":7,"fingerprint":"cd"}"#,
        )
        .expect("write");
        assert_eq!(load(&file).last_ok_at, Some(7));
        fs::write(&file, "{not json").expect("write");
        assert_eq!(load(&file), Saved::default());
    }
}
