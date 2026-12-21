//! Taking one note out of the memory file (spec 8.14), and nothing else:
//! the other lines, and how they end, stay as they were.

use std::fs;
use std::io;
use std::path::Path;

/// The biggest memory file the daemon reads, as for its history (8.10).
const MAX_BYTES: u64 = 256 * 1024;

/// The memory as it is now, from a plain file in the bot's folder: a link
/// the bot left would take the owner's change somewhere else. `None` when
/// there is no file.
pub(super) fn read(path: &Path) -> io::Result<Option<String>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if !meta.is_file() => Err(io::Error::other("the memory is not a plain file")),
        Ok(meta) if meta.len() > MAX_BYTES => Err(io::Error::other("the memory is too big")),
        Ok(_) => fs::read_to_string(path).map(Some),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err),
    }
}

/// `text` without its first line that is `line`, with no line break.
/// `None` when no line is.
pub(super) fn without(text: &str, line: &str) -> Option<String> {
    let mut gone = false;
    let kept: String = text
        .split_inclusive('\n')
        .filter(|piece| {
            let bare = piece.strip_suffix('\n').unwrap_or(piece);
            let bare = bare.strip_suffix('\r').unwrap_or(bare);
            if !gone && bare == line {
                gone = true;
                return false;
            }
            true
        })
        .collect();
    gone.then_some(kept)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_first_line_that_is_the_note_goes() {
        let text = "# Memory\r\n- a\r\n- b\r\n- a\r\n- c";
        assert_eq!(
            without(text, "- a").as_deref(),
            Some("# Memory\r\n- b\r\n- a\r\n- c")
        );
        assert_eq!(
            without(text, "- c").as_deref(),
            Some("# Memory\r\n- a\r\n- b\r\n- a\r\n")
        );
        assert_eq!(without(text, "- d"), None);
        assert_eq!(without(text, "- a\r"), None, "the line has no line break");
    }

    #[test]
    fn the_memory_is_read_only_from_a_plain_file() {
        let dir = tempfile::tempdir().expect("dir");
        let path = dir.path().join("CLAUDE.md");
        assert_eq!(read(&path).expect("no file"), None);
        fs::write(&path, "- a\n").expect("write");
        assert_eq!(read(&path).expect("file").as_deref(), Some("- a\n"));
        fs::remove_file(&path).expect("remove");
        fs::create_dir(&path).expect("a folder in its place");
        assert!(read(&path).is_err());
    }
}
