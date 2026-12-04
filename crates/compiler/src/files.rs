use crate::{err, Outcome};
use audivren_media::{project_path, read_bounded};
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
pub struct OwnedDirectory(pub PathBuf);
impl Drop for OwnedDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
pub fn unique(parent: &Path, label: &str) -> PathBuf {
    parent.join(format!(
        ".{label}-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ))
}
pub fn bytes(file: &Path, data: &[u8]) -> Outcome<()> {
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(file)
        .map_err(|_| err("WRITE_FAILED"))?;
    f.write_all(data)
        .and_then(|()| f.sync_all())
        .map_err(|_| err("WRITE_FAILED"))
}
/// Replace only a confined regular file; rename is atomic on a single filesystem.
pub fn atomic(root: &Path, directory: &str, name: &str, data: &[u8]) -> Outcome<()> {
    if name.contains(['/', '\\']) || name.starts_with('.') {
        return Err(err("INVALID_PATH"));
    }
    let parent = project_path(root, directory, true).map_err(|_| err("INVALID_PATH"))?;
    let target = parent.join(name);
    if fs::symlink_metadata(&target).is_ok_and(|m| !m.is_file() || m.file_type().is_symlink()) {
        return Err(err("INVALID_PATH"));
    }
    replace(&parent, &target, data)
}
pub fn atomic_existing(root: &Path, name: &str, data: &[u8]) -> Outcome<()> {
    let target = project_path(root, name, false).map_err(|_| err("INVALID_PATH"))?;
    if !target.is_file() {
        return Err(err("INVALID_PATH"));
    }
    let parent = target.parent().ok_or_else(|| err("INVALID_PATH"))?;
    replace(parent, &target, data)
}
fn replace(parent: &Path, target: &Path, data: &[u8]) -> Outcome<()> {
    let temp = unique(parent, "write");
    bytes(&temp, data)?;
    if fs::rename(&temp, target).is_err() {
        let _ = fs::remove_file(&temp);
        return Err(err("ATOMIC_RENAME_FAILED"));
    }
    #[cfg(unix)]
    File::open(parent)
        .and_then(|f| f.sync_all())
        .map_err(|_| err("DIRECTORY_SYNC_FAILED"))?;
    Ok(())
}
pub fn checked_read(root: &Path, path: &str, max: u64) -> Outcome<Vec<u8>> {
    let file = project_path(root, path, false).map_err(|_| err("INVALID_PATH"))?;
    read_bounded(&file, max).map_err(|_| err("READ_FAILED"))
}
