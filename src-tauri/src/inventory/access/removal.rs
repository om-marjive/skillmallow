//! Uninstall one scanned installation through the operating system.
use super::{Target, Targets, MAX_SKILL, STALE};
use crate::{
    install::{publish, safe_root},
    inventory::{read_text, DISABLED},
};
#[cfg(target_os = "macos")]
use objc2_foundation::{NSFileManager, NSString, NSURL};
use sha2::{Digest, Sha256};
use std::{fs, io::ErrorKind, path::Path};

#[cfg(windows)]
use std::os::windows::fs::MetadataExt;
#[cfg(target_os = "macos")]
use std::{os::unix::fs::MetadataExt, path::PathBuf};

const LINKED: &str =
    "Another installation depends on this folder. Uninstall the link first, then rescan.";
const PROTECTED: &str =
    "This location is managed by another agent. Check its settings or rescan the library.";

#[derive(Clone, PartialEq)]
pub struct Removal {
    target: Target,
    kind: &'static str,
    // Identify the entry itself, even for a symlink with an unchanged destination.
    identity: (u64, u64, i64, i64),
    hash: String,
}

impl Targets {
    pub(in crate::inventory) fn enable_removal(
        &mut self,
        id: u64,
        hash: &str,
    ) -> Option<&'static str> {
        let removal = Removal::capture(self.entries.get(&id)?, hash)?;
        let kind = removal.kind;
        self.removals.insert(id, removal);
        Some(kind)
    }

    pub fn removal(&self, id: u64) -> Result<Removal, &'static str> {
        let removal = self.removals.get(&id).ok_or(STALE)?;
        let dir = &removal.target.dir;
        let physical = removal.target.entry.parent().ok_or(STALE)?;
        for (other_id, other) in &self.entries {
            // A shared skill appears once for each reader of the same path.
            if &other.dir == dir {
                if !self.removals.contains_key(other_id) {
                    return Err(PROTECTED);
                }
            } else if removal.kind == "folder"
                && (other.entry.starts_with(physical)
                    || other.resolved.starts_with(physical)
                    || other.dir.starts_with(dir))
            {
                return Err(LINKED);
            }
        }
        Ok(removal.clone())
    }
}

impl Removal {
    fn capture(target: &Target, hash: &str) -> Option<Self> {
        let dir = &target.dir;
        let root = dir.parent()?;
        if (root.file_name()? != "skills" && root.file_name()? != DISABLED)
            || dir.file_name()?.to_str()?.starts_with('.')
            || dir.to_str()?.chars().any(char::is_control)
        {
            return None;
        }
        safe_root(root, false).ok()?;
        let meta = fs::symlink_metadata(dir).ok()?;
        #[cfg(windows)]
        if crate::win::reparse(&meta) {
            return None;
        }
        let kind = if meta.is_symlink() {
            "link"
        } else if meta.is_dir()
            && matches!(fs::symlink_metadata(dir.join(".openbot-managed.json")),
            Err(e) if e.kind() == ErrorKind::NotFound)
        {
            "folder"
        } else {
            return None;
        };
        Some(Self {
            target: target.clone(),
            kind,
            #[cfg(windows)]
            identity: {
                let (volume, id) = crate::win::identity(dir)?;
                (
                    volume,
                    id,
                    meta.creation_time() as i64,
                    meta.last_write_time() as i64,
                )
            },
            #[cfg(target_os = "macos")]
            identity: (meta.dev(), meta.ino(), meta.ctime(), meta.ctime_nsec()),
            hash: hash.to_owned(),
        })
    }

    pub(crate) fn checked_path(&self) -> Result<&Path, &'static str> {
        let current = Target::capture(&self.target.dir).ok_or(STALE)?;
        if current != self.target {
            return Err(STALE);
        }
        let text = read_text(&current.resolved, MAX_SKILL).map_err(|_| STALE)?;
        let hash = format!("{:x}", Sha256::digest(text.as_bytes()));
        if Self::capture(&current, &hash).as_ref() != Some(self) {
            return Err(STALE);
        }
        Ok(&self.target.dir)
    }

    #[cfg(target_os = "macos")]
    fn move_to_trash(&self) -> Result<Option<PathBuf>, &'static str> {
        let path = NSString::from_str(self.checked_path()?.to_str().ok_or(STALE)?);
        // A trailing slash could cause a directory link to be followed.
        let url = NSURL::fileURLWithPath_isDirectory(&path, false);
        let mut moved = None;
        NSFileManager::defaultManager()
            .trashItemAtURL_resultingItemURL_error(&url, Some(&mut moved))
            .map_err(|_| {
                "Couldn’t move this installation to Trash. Check permissions and try again."
            })?;
        Ok(moved
            .and_then(|url| url.path())
            .map(|s| PathBuf::from(s.to_string())))
    }

    pub fn set_enabled(self, enabled: bool) -> Result<(), &'static str> {
        let dir = self.checked_path()?;
        let root = dir.parent().ok_or(STALE)?;
        let was_disabled = root.file_name().is_some_and(|n| n == DISABLED);
        if was_disabled != enabled || self.kind != "folder" || self.target.entry.is_symlink() {
            return Err(STALE);
        }
        let destination = root.with_file_name(if enabled { "skills" } else { DISABLED });
        safe_root(&destination, true)?;
        let to = destination.join(dir.file_name().ok_or(STALE)?);
        if !matches!(fs::symlink_metadata(&to),Err(e) if e.kind()==ErrorKind::NotFound) {
            return Err("Another copy already exists at the destination. Nothing was moved.");
        }
        publish(self.checked_path()?, &to)
    }

    pub fn trash(self) -> Result<(), &'static str> {
        #[cfg(windows)]
        {
            crate::win::recycle(self.checked_path()?)
        }
        #[cfg(target_os = "macos")]
        self.move_to_trash().map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::inventory::{scan, Inventory};
    #[cfg(unix)]
    use std::os::unix::fs::symlink;

    fn library(home: &Path) -> Inventory {
        scan(home, &home.join(".codex"), &home.join(".claude"))
    }

    fn skill(dir: &Path) {
        fs::create_dir_all(dir).unwrap();
        fs::write(dir.join("SKILL.md"), "# Sample skill\n").unwrap();
    }

    #[cfg(unix)]
    fn id(inv: &Inventory, path: &str) -> u64 {
        inv.records
            .iter()
            .find(|r| r.path == format!("~/{path}/SKILL.md"))
            .unwrap()
            .folders[0]
            .open_id
            .unwrap()
    }

    #[test]
    fn toggle_preserves_local_files_rechecks_ids_and_never_overwrites() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().canonicalize().unwrap();
        let active = home.join(".agents/skills/demo");
        skill(&active);
        fs::write(active.join("notes.txt"), "my notes").unwrap();
        let scan_entry = |disabled| {
            let inv = library(&home);
            let records: Vec<_> = inv
                .records
                .iter()
                .filter(|r| r.disabled == disabled)
                .collect();
            assert_eq!(records.len(), 2);
            inv.targets
                .removal(records[0].folders[0].open_id.unwrap())
                .unwrap()
        };
        let entry = scan_entry(false);
        assert!(entry.clone().set_enabled(true).is_err());
        entry.clone().set_enabled(false).unwrap();
        assert!(!active.exists());
        assert!(entry.set_enabled(false).is_err());
        let paused = scan_entry(true);
        fs::create_dir(&active).unwrap();
        assert!(paused.clone().set_enabled(true).is_err());
        fs::remove_dir(&active).unwrap();
        paused.set_enabled(true).unwrap();
        assert_eq!(
            fs::read_to_string(active.join("notes.txt")).unwrap(),
            "my notes"
        );
        scan_entry(false);
    }

    #[test]
    fn shared_entry_is_recoverable_builtins_and_managed_copies_are_protected() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().canonicalize().unwrap();
        let shared = home.join(".agents/skills/shared");
        skill(&shared);
        skill(&home.join(".codex/skills/.system/builtin"));
        let managed = home.join(".claude/skills/managed");
        skill(&managed);
        fs::write(managed.join(".openbot-managed.json"), "{}").unwrap();
        let inv = library(&home);
        assert_eq!(inv.records.len(), 4);
        for r in &inv.records {
            let selection = inv.targets.removal(r.folders[0].open_id.unwrap());
            if r.source == "Shared folder" {
                assert_eq!(r.remove_kind, Some("folder"));
                assert_eq!(selection.unwrap().checked_path(), Ok(shared.as_path()));
            } else {
                assert_eq!(r.remove_kind, None);
                assert!(selection.is_err());
            }
        }
        assert!(inv.targets.removal(0).is_err());
    }

    #[test]
    #[cfg(unix)]
    fn allows_link_only_and_rejects_replaced_links_and_changed_files() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().canonicalize().unwrap();
        let original = home.join(".codex/skills/one");
        let link = home.join(".claude/skills/one");
        skill(&original);
        fs::create_dir_all(link.parent().unwrap()).unwrap();
        symlink(&original, &link).unwrap();
        let inv = library(&home);
        assert!(matches!(
            inv.targets.removal(id(&inv, ".codex/skills/one")),
            Err(LINKED)
        ));
        let removal = inv.targets.removal(id(&inv, ".claude/skills/one")).unwrap();
        assert_eq!(removal.kind, "link");
        assert_eq!(removal.checked_path(), Ok(link.as_path()));
        fs::rename(&link, home.join("saved-link")).unwrap();
        symlink(&original, &link).unwrap();
        assert_eq!(removal.checked_path(), Err(STALE));
        fs::remove_file(&link).unwrap();
        let inv = library(&home);
        let selected = inv.targets.removal(id(&inv, ".codex/skills/one")).unwrap();
        fs::write(original.join("SKILL.md"), "# Changed locally").unwrap();
        assert_eq!(selected.checked_path(), Err(STALE));
    }

    #[test]
    #[cfg(unix)]
    fn linked_skill_roots_and_late_folder_swaps_are_rejected() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().canonicalize().unwrap();
        let dir = home.join(".codex/skills/one");
        skill(&dir);
        let inv = library(&home);
        let selected = inv.targets.removal(id(&inv, ".codex/skills/one")).unwrap();
        fs::rename(home.join(".codex/skills"), home.join("backup")).unwrap();
        symlink(home.join("backup"), home.join(".codex/skills")).unwrap();
        assert_eq!(selected.checked_path(), Err(STALE));
        assert_eq!(library(&home).records[0].remove_kind, None);
    }

    #[test]
    #[ignore = "moves two disposable entries to macOS Trash and restores them"]
    #[cfg(unix)]
    fn live_trash_round_trip() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path().canonicalize().unwrap();
        let name = format!(
            "skillmallow-test-{}",
            home.file_name().unwrap().to_string_lossy()
        );
        let original = home.join(".codex/skills").join(&name);
        let link = home.join(".claude/skills").join(&name);
        skill(&original);
        fs::write(original.join("notes.txt"), "local edits").unwrap();
        fs::create_dir_all(link.parent().unwrap()).unwrap();
        symlink(&original, &link).unwrap();
        for (provider, path) in [(".claude", &link), (".codex", &original)] {
            let inv = library(&home);
            let selected = inv
                .targets
                .removal(id(&inv, &format!("{provider}/skills/{name}")))
                .unwrap();
            let before = fs::symlink_metadata(path).unwrap();
            let moved = selected.move_to_trash().unwrap().unwrap();
            assert!(fs::symlink_metadata(path).is_err());
            let after = fs::symlink_metadata(&moved).unwrap();
            assert_eq!((before.dev(), before.ino()), (after.dev(), after.ino()));
            assert!(selected.checked_path().is_err());
            if path == &link {
                assert!(after.is_symlink());
                assert!(original.join("SKILL.md").is_file());
                fs::rename(moved, home.join("restored-link")).unwrap();
                assert_eq!(library(&home).records.len(), 1);
            } else {
                assert!(library(&home).records.is_empty());
                fs::rename(moved, path).unwrap();
                assert_eq!(
                    fs::read_to_string(path.join("notes.txt")).unwrap(),
                    "local edits"
                );
                assert_eq!(library(&home).records.len(), 1);
            }
        }
    }
}
