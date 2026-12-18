//! Read file metadata only. A file can belong to several installations via
//! hard links or overlapping folders. Group by membership before sending data
//! to the UI so a filtered total needs neither a second walk nor file paths.
use super::label;
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap},
    fs,
    path::{Path, PathBuf},
};

const MAX_PER_FOLDER: usize = 100_000;
const MAX_PER_SCAN: usize = 500_000;

#[derive(Serialize)]
pub(super) struct Folder {
    id: usize,
    path: String,
    pub(super) partial: bool,
    pub(super) open_id: Option<u64>,
}

#[derive(Serialize, Default)]
pub(super) struct Usage {
    folders: Vec<usize>,
    bytes: u64,
    logical: u64,
    files: u64,
}

#[cfg(unix)]
type Identity = (u64, u64);
#[cfg(not(unix))]
type Identity = String;

#[cfg(unix)]
fn identity(_: &Path, meta: &fs::Metadata) -> (Identity, u64) {
    use std::os::unix::fs::MetadataExt;
    ((meta.dev(), meta.ino()), meta.blocks().saturating_mul(512))
}

#[cfg(not(unix))]
fn identity(path: &Path, meta: &fs::Metadata) -> (Identity, u64) {
    (
        super::file_key(path).unwrap_or_else(|| path.to_string_lossy().into_owned()),
        meta.len(),
    )
}

#[derive(Default)]
pub(super) struct Meter {
    roots: HashMap<PathBuf, (usize, bool)>,
    files: HashMap<Identity, Usage>,
    visited: usize,
}

impl Meter {
    pub(super) fn measure(&mut self, home: &Path, dir: &Path, manifest: &Path) -> Folder {
        // A top-level skill can itself be a symlink shared by multiple agents.
        let root = dir.canonicalize().unwrap_or_else(|_| dir.to_owned());
        let (id, partial) = if let Some(&cached) = self.roots.get(&root) {
            cached
        } else {
            let id = self.roots.len();
            let partial = self.walk(&root, manifest, id);
            self.roots.insert(root, (id, partial));
            (id, partial)
        };
        Folder {
            id,
            path: label(home, dir),
            partial,
            open_id: None,
        }
    }

    fn walk(&mut self, root: &Path, manifest: &Path, id: usize) -> bool {
        let mut pending = vec![root.to_owned()];
        let mut partial = false;
        let start = self.visited;
        while let Some(dir) = pending.pop() {
            let Ok(entries) = fs::read_dir(&dir) else {
                partial = true;
                continue;
            };
            for entry in entries {
                if self.visited >= MAX_PER_SCAN || self.visited - start >= MAX_PER_FOLDER {
                    return true;
                }
                self.visited += 1;
                let Ok(entry) = entry else {
                    partial = true;
                    continue;
                };
                let mut path = entry.path();
                // Only the scanner's validated SKILL.md target may be external.
                // Never follow arbitrary symlinks found beneath the skill.
                if dir == root && entry.file_name() == "SKILL.md" {
                    path = manifest.to_owned();
                }
                let Ok(meta) = fs::symlink_metadata(&path) else {
                    partial = true;
                    continue;
                };
                #[cfg(windows)]
                if crate::win::reparse(&meta) {
                    continue;
                }
                if meta.is_dir() {
                    pending.push(path);
                } else if meta.is_file() {
                    let (key, bytes) = identity(&path, &meta);
                    let usage = self.files.entry(key).or_insert_with(|| Usage {
                        bytes,
                        logical: meta.len(),
                        files: 1,
                        folders: vec![],
                    });
                    // Each root is traversed once, in order.
                    if usage.folders.last() != Some(&id) {
                        usage.folders.push(id);
                    }
                }
            }
        }
        partial
    }

    pub(super) fn finish(self) -> Vec<Usage> {
        let mut groups = BTreeMap::<Vec<usize>, Usage>::new();
        for file in self.files.into_values() {
            let group = groups.entry(file.folders).or_default();
            group.bytes = group.bytes.saturating_add(file.bytes);
            group.logical = group.logical.saturating_add(file.logical);
            group.files += 1;
        }
        groups
            .into_iter()
            .map(|(folders, usage)| Usage { folders, ..usage })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn nested_files_hidden_files_and_independent_copies_count_once_per_inode() {
        use std::os::unix::fs::{symlink, MetadataExt};
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        let a = home.join("a");
        let b = home.join("b");
        fs::create_dir_all(a.join("data")).unwrap();
        fs::create_dir(&b).unwrap();
        fs::write(a.join("SKILL.md"), "skill").unwrap();
        fs::write(b.join("SKILL.md"), "skill").unwrap();
        fs::write(a.join("data/.hidden"), "asset").unwrap();
        fs::hard_link(a.join("data/.hidden"), a.join("second")).unwrap();
        fs::hard_link(a.join("data/.hidden"), b.join("shared")).unwrap();
        fs::write(home.join("outside"), "skip").unwrap();
        symlink("../outside", a.join("ignored")).unwrap();
        symlink("..", a.join("data/loop")).unwrap();
        symlink("a", home.join("alias")).unwrap();
        let mut meter = Meter::default();
        let first = meter.measure(home, &a, &a.join("SKILL.md"));
        let alias = meter.measure(home, &home.join("alias"), &home.join("alias/SKILL.md"));
        let second = meter.measure(home, &b, &b.join("SKILL.md"));
        assert_eq!(first.id, alias.id);
        assert_ne!(first.id, second.id);
        assert!(!first.partial && !second.partial);
        let groups = meter.finish();
        assert_eq!(groups.iter().map(|g| g.files).sum::<u64>(), 3);
        assert_eq!(groups.iter().map(|g| g.logical).sum::<u64>(), 15);
        let actual = [
            a.join("SKILL.md"),
            b.join("SKILL.md"),
            a.join("data/.hidden"),
        ]
        .iter()
        .map(|p| fs::metadata(p).unwrap().blocks() * 512)
        .sum::<u64>();
        assert_eq!(groups.iter().map(|g| g.bytes).sum::<u64>(), actual);
        assert_eq!(
            groups.iter().find(|g| g.folders.len() == 2).unwrap().files,
            1
        );
    }

    #[test]
    fn rescan_recalculates_sizes_and_failures_are_partial() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        let manifest = home.join("SKILL.md");
        for contents in ["a", "longer"] {
            fs::write(&manifest, contents).unwrap();
            let mut meter = Meter::default();
            assert!(!meter.measure(home, home, &manifest).partial);
            assert_eq!(meter.finish()[0].logical, contents.len() as u64);
        }
        let mut meter = Meter::default();
        assert!(meter.measure(home, &home.join("gone"), &manifest).partial);
        fs::write(&manifest, "x").unwrap();
        meter.visited = MAX_PER_SCAN;
        assert!(meter.measure(home, home, &manifest).partial);
    }
}
