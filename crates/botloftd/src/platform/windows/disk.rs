//! The free and total bytes of a disk (the "Disk space" page):
//! `GetDiskFreeSpaceExW`.

use std::path::Path;

use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
use windows::core::HSTRING;

/// `(free, total)` bytes of the disk that holds `path`, free as this user
/// may use it (a quota counts); `None` when the system cannot say.
pub fn disk_space(path: &Path) -> Option<(u64, u64)> {
    let dir = HSTRING::from(path);
    let mut free = 0u64;
    let mut total = 0u64;
    // SAFETY: both pointers are to live locals for the length of the call;
    // the third answer is not asked for.
    unsafe { GetDiskFreeSpaceExW(&dir, Some(&raw mut free), Some(&raw mut total), None) }.ok()?;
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
        assert_eq!(disk_space(&dir.path().join("missing").join("deeper")), None);
    }
}
