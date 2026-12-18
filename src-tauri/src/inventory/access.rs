//! Native file actions are limited to locations in the current scan.
//! The webview can request an ID and an action. It cannot supply a path or app.
#[cfg(any(target_os = "macos", windows))]
pub(crate) mod removal;

use super::{file_key, MAX_SKILL};
use serde::Deserialize;
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
};

pub const STALE: &str =
    "This location changed or is unavailable. Rescan the library and try again.";
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Instructions,
    Reveal,
}

#[derive(Default)]
pub struct Targets {
    entries: HashMap<u64, Target>,
    #[cfg(any(target_os = "macos", windows))]
    removals: HashMap<u64, removal::Removal>,
}

impl Targets {
    pub(super) fn register(&mut self, dir: &Path) -> Option<u64> {
        let target = Target::capture(dir)?;
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        self.entries.insert(id, target);
        Some(id)
    }

    pub fn get(&self, id: u64) -> Result<Target, &'static str> {
        self.entries.get(&id).cloned().ok_or(STALE)
    }
}

#[derive(Clone, PartialEq)]
pub struct Target {
    dir: PathBuf,
    entry: PathBuf,
    resolved: PathBuf,
    identity: String,
}

impl Target {
    fn capture(dir: &Path) -> Option<Self> {
        let entry = dir.canonicalize().ok()?.join("SKILL.md");
        let resolved = entry.canonicalize().ok()?;
        let meta = fs::symlink_metadata(&resolved).ok()?;
        if !meta.is_file()
            || meta.len() > MAX_SKILL
            || !resolved.extension()?.eq_ignore_ascii_case("md")
        {
            return None;
        }
        let identity = file_key(&resolved)?;
        Some(Self {
            dir: dir.to_owned(),
            entry,
            resolved,
            identity,
        })
    }

    pub(crate) fn checked_files(&self) -> Result<(&Path, &Path), &'static str> {
        if Self::capture(&self.dir).as_ref() != Some(self) {
            return Err(STALE);
        }
        Ok((self.entry.parent().ok_or(STALE)?, &self.resolved))
    }

    fn command(&self, action: Action) -> Result<Command, &'static str> {
        // Recheck the directory and file links as well as the physical file.
        if Self::capture(&self.dir).as_ref() != Some(self) {
            return Err(STALE);
        }
        #[cfg(windows)]
        {
            let mut command = match action {
                Action::Instructions => crate::win::system("notepad.exe"),
                Action::Reveal => crate::win::system("explorer.exe"),
            };
            match action {
                Action::Instructions => command.arg(dunce::simplified(&self.resolved)),
                Action::Reveal => command.arg("/select,").arg(dunce::simplified(&self.entry)),
            };
            Ok(command)
        }
        #[cfg(not(windows))]
        {
            let mut command = Command::new("/usr/bin/open");
            match action {
                // Force a text editor, including for executable Markdown files.
                Action::Instructions => command.arg("-t").arg(&self.resolved),
                // Reveal the installed entry, even if only SKILL.md is a symlink.
                Action::Reveal => command.arg("-R").arg(&self.entry),
            };
            Ok(command)
        }
    }

    pub fn open(self, action: Action) -> Result<(), String> {
        #[cfg(windows)]
        {
            self.command(action)?
                .spawn()
                .map_err(|_| "Couldn’t open this location. Try rescanning.")?;
            Ok(())
        }
        #[cfg(not(windows))]
        {
            let output = self.command(action)?.output();
            if output.is_ok_and(|out| out.status.success()) {
                return Ok(());
            }
            let message = match action {
                Action::Instructions => {
                    "macOS couldn’t open SKILL.md in a text editor. Try Show in Finder."
                }
                Action::Reveal => {
                    "Finder couldn’t show this file. Copy the path or rescan the library."
                }
            };
            Err(message.to_owned())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::inventory::scan;
    use std::ffi::OsStr;

    fn fixture(dir: &Path) {
        fs::create_dir_all(dir).unwrap();
        fs::write(dir.join("SKILL.md"), "---\nname: same\n---\nExample").unwrap();
    }

    fn assert_opens(target: &Target, action: Action, flag: &str, path: &Path) {
        let command = target.command(action).unwrap();
        #[cfg(windows)]
        {
            let _ = flag;
            let mut args = command.get_args();
            let program = Path::new(command.get_program());
            match action {
                Action::Instructions => assert!(program.ends_with("notepad.exe")),
                Action::Reveal => {
                    assert!(program.ends_with("explorer.exe"));
                    assert_eq!(args.next(), Some(OsStr::new("/select,")));
                }
            }
            assert_eq!(
                args.collect::<Vec<_>>(),
                [dunce::simplified(path).as_os_str()]
            );
        }
        #[cfg(not(windows))]
        {
            assert_eq!(command.get_program(), OsStr::new("/usr/bin/open"));
            assert_eq!(
                command.get_args().collect::<Vec<_>>(),
                [OsStr::new(flag), path.as_os_str()]
            );
        }
    }

    #[test]
    fn identical_copies_are_addressed_individually_and_old_ids_expire() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        let codex = home.join(".codex");
        let claude = home.join(".claude");
        let a = codex.join("skills/one with spaces & $name");
        let b = claude.join("skills/another");
        fixture(&a);
        fixture(&b);
        let inventory = scan(home, &codex, &claude);
        assert_eq!(inventory.records.len(), 2);
        let ids: Vec<_> = inventory
            .records
            .iter()
            .map(|r| r.folders[0].open_id.unwrap())
            .collect();
        assert_ne!(ids[0], ids[1]);
        for (id, dir) in ids.iter().zip([a, b]) {
            let target = inventory.targets.get(*id).unwrap();
            let file = dir.canonicalize().unwrap().join("SKILL.md");
            assert_opens(&target, Action::Instructions, "-t", &file);
            assert_opens(&target, Action::Reveal, "-R", &file);
        }
        assert!(inventory.targets.get(0).is_err());
        let next = scan(home, &codex, &claude);
        assert!(next.targets.get(ids[0]).is_err());
        assert!(serde_json::from_str::<Action>(r#""run""#).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn editor_uses_the_link_target_and_finder_selects_the_installed_link() {
        use std::os::unix::fs::symlink;
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        let dir = root.join("shared");
        fs::create_dir(&dir).unwrap();
        let doc = root.join("other.md");
        fs::write(&doc, "Instructions").unwrap();
        let link = dir.join("SKILL.md");
        symlink(&doc, &link).unwrap();
        let alias = root.join("alias");
        symlink(&dir, &alias).unwrap();
        let target = Target::capture(&alias).unwrap();
        assert_opens(&target, Action::Instructions, "-t", &doc);
        assert_opens(&target, Action::Reveal, "-R", &link);
        fs::remove_file(&link).unwrap();
        fs::write(root.join("new.md"), "Different copy").unwrap();
        symlink("../new.md", &link).unwrap();
        assert!(target.command(Action::Instructions).is_err());
        assert!(target.command(Action::Reveal).is_err());
        fs::remove_file(&link).unwrap();
        fs::write(root.join("script.sh"), "Not Markdown").unwrap();
        symlink("../script.sh", &link).unwrap();
        assert!(Target::capture(&dir).is_none());
    }

    #[test]
    fn missing_files_replacements_and_oversized_files_are_rejected() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        fixture(root);
        let target = Target::capture(root).unwrap();
        let file = root.join("SKILL.md");
        fs::rename(&file, root.join("backup.md")).unwrap();
        assert!(target.command(Action::Reveal).is_err());
        fixture(root);
        #[cfg(unix)]
        assert!(target.command(Action::Instructions).is_err());
        fs::File::create(&file)
            .unwrap()
            .set_len(MAX_SKILL + 1)
            .unwrap();
        assert!(Target::capture(root).is_none());
        fs::remove_file(&file).unwrap();
        fs::create_dir(file).unwrap();
        assert!(Target::capture(root).is_none());
    }
}
