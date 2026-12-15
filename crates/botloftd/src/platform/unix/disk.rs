//! The free and total bytes of a disk (the "Disk space" page): `statvfs`.

use std::ffi::CString;
use std::os::unix::ffi::OsStrExt;
use std::path::Path;

/// `(free, total)` bytes of the file system that holds `path`, free as an
/// unprivileged user may use it; `None` when the system cannot say.
// The field types differ between Linux and macOS (u64 against u32), so the
// same conversion is a no-op on one of them.
#[allow(clippy::useless_conversion)]
pub fn disk_space(path: &Path) -> Option<(u64, u64)> {
    let path = CString::new(path.as_os_str().as_bytes()).ok()?;
    // SAFETY: `statvfs` is a plain struct that the call fills in.
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: a NUL-terminated path and a pointer to a live struct.
    if unsafe { libc::statvfs(path.as_ptr(), &raw mut stat) } != 0 {
        return None;
    }
    let unit = u64::from(stat.f_frsize);
    let free = u64::from(stat.f_bavail).saturating_mul(unit);
    let total = u64::from(stat.f_blocks).saturating_mul(unit);
    (total > 0).then_some((free, total))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_disk_of_the_temporary_folder_has_a_size() {
        let dir = tempfile::tempdir().expect("dir");
        let (free, total) = disk_space(dir.path()).expect("disk");
        assert!(total > 0 && free <= total, "{free} of {total}");
    }

    #[test]
    fn a_missing_folder_says_nothing() {
        let dir = tempfile::tempdir().expect("dir");
        assert_eq!(disk_space(&dir.path().join("missing")), None);
    }
}
