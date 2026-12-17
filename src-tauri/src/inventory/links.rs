use super::{label, Location, Scanner};
use percent_encoding::percent_decode_str;
use pulldown_cmark::{Event, Parser, Tag};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs, io,
    path::{Component, Path, PathBuf},
};

#[derive(Serialize)]
pub(super) struct Broken {
    name: String,
    provider: &'static str,
    workspace: Option<String>,
    source: &'static str,
    path: String,
    target: Option<String>,
    reason: &'static str,
}

fn missing(error: &io::Error) -> bool {
    #[cfg(unix)]
    if error.raw_os_error() == Some(libc::ELOOP) {
        return true;
    }
    matches!(
        error.kind(),
        io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
    )
}

// Only resolve files inside this skill. Ignore protocols, anchors, absolute
// paths and templates, and never fetch a link while reading a manifest.
fn local_path(dest: &str) -> Option<PathBuf> {
    let raw = dest.split(['#', '?']).next()?;
    let decoded = percent_decode_str(raw).decode_utf8().ok()?;
    if decoded.is_empty()
        || decoded.starts_with('~')
        || decoded.contains([':', '$', '{', '}', '\\', '\0'])
    {
        return None;
    }
    let mut path = PathBuf::new();
    for part in Path::new(decoded.as_ref()).components() {
        match part {
            Component::Normal(segment) => path.push(segment),
            Component::CurDir => (),
            Component::ParentDir if path.pop() => (),
            _ => return None,
        }
    }
    Some(path)
}

impl Scanner<'_> {
    fn broken(
        &mut self,
        loc: Location<'_>,
        name: &str,
        path: &Path,
        target: Option<String>,
        reason: &'static str,
    ) {
        self.result.broken.push(Broken {
            name: name.to_owned(),
            provider: loc.provider,
            workspace: loc.workspace.map(str::to_owned),
            source: loc.source,
            path: label(self.home, path),
            target,
            reason,
        });
    }

    pub(super) fn root_error(&mut self, root: &Path, loc: Location<'_>, err: io::Error) {
        if missing(&err) && root.is_symlink() {
            self.broken(
                loc,
                "Skills folder",
                root,
                fs::read_link(root).ok().map(|p| label(self.home, &p)),
                "Broken folder link",
            );
        } else if err.kind() != io::ErrorKind::NotFound {
            self.warn(root, err);
        }
    }

    // Do not count a damaged entry as an installed skill. Keep a separate
    // finding even when the other OpenBot mirror is still available.
    pub(super) fn manifest(&mut self, dir: &Path, loc: Location<'_>) -> Option<PathBuf> {
        let name = dir.file_name()?.to_string_lossy();
        let file = dir.join("SKILL.md");
        for (path, folder) in [(dir, true), (file.as_path(), false)] {
            let meta = match fs::metadata(path) {
                Ok(meta) => meta,
                Err(err) if missing(&err) => {
                    let target = fs::read_link(path).ok().map(|p| label(self.home, &p));
                    let reason = match (target.is_some(), folder) {
                        (true, true) => "Broken folder link",
                        (true, false) => "Broken SKILL.md link",
                        (false, true) => "Missing skill folder",
                        (false, false) => "Missing SKILL.md",
                    };
                    self.broken(loc, &name, path, target, reason);
                    return None;
                }
                Err(err) => {
                    self.warn(path, err);
                    return None;
                }
            };
            if (folder && !meta.is_dir()) || (!folder && !meta.is_file()) {
                let reason = if folder {
                    "Expected a skill folder"
                } else {
                    "Expected a SKILL.md file"
                };
                self.broken(
                    loc,
                    &name,
                    path,
                    fs::read_link(path).ok().map(|p| label(self.home, &p)),
                    reason,
                );
                return None;
            }
        }
        if file.is_symlink() {
            match file.canonicalize() {
                Ok(p) if p.extension().is_some_and(|v| v.eq_ignore_ascii_case("md")) => {
                    return Some(p)
                }
                Ok(_) => self.warn(&file, "Skipped a link to a non-Markdown file"),
                Err(err) => self.warn(&file, err),
            }
            return None;
        }
        Some(file)
    }

    pub(super) fn markdown(&mut self, dir: &Path, loc: Location<'_>, name: &str, body: &str) {
        let mut seen = HashSet::new();
        for event in Parser::new(body) {
            let Event::Start(Tag::Link { dest_url, .. } | Tag::Image { dest_url, .. }) = event
            else {
                continue;
            };
            let Some(path) = local_path(&dest_url) else {
                continue;
            };
            if !seen.insert(path.clone()) {
                continue;
            }
            if seen.len() > 512 {
                self.warn(
                    &dir.join("SKILL.md"),
                    "Stopped after checking 512 local links",
                );
                break;
            }
            let target = dir.join(path);
            match fs::metadata(&target) {
                Err(e) if missing(&e) => self.broken(
                    loc,
                    name,
                    &dir.join("SKILL.md"),
                    Some(label(self.home, &target)),
                    "Missing linked file",
                ),
                Err(e) => self.warn(&target, e),
                Ok(_) => (),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::inventory::scan;
    fn scan_home(home: &Path) -> super::super::Inventory {
        scan(home, &home.join(".codex"), &home.join(".claude"))
    }

    #[test]
    fn checks_relative_markdown_only_and_deduplicates_missing_targets() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        let dir = home.join(".codex/skills/example");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("valid file.md"), "").unwrap();
        fs::write(
            dir.join("SKILL.md"),
            r#"
[valid](valid%20file.md#here) [external](https://example.org) [jump](#section)
[one](docs/lost.md?x=2) [same](./docs/lost.md#top) ![photo](image.png)
[ref][missing] [outside](../elsewhere) [absolute](/not-local)
[link](file:///tmp/link) [template](${ROOT}/foo)

[missing]: missing.md

`[inline](skip.md)`

```markdown
[code](ignore.md)
```
"#,
        )
        .unwrap();
        let result = scan_home(home);
        assert_eq!(result.records.len(), 1);
        assert_eq!(result.broken.len(), 3);
        assert!(result.warnings.is_empty());
        fs::create_dir_all(dir.join("docs")).unwrap();
        for filename in ["docs/lost.md", "image.png", "missing.md"] {
            fs::write(dir.join(filename), "").unwrap();
        }
        assert!(scan_home(home).broken.is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn dangling_roots_folders_files_and_cycles_do_not_pollute_inventory() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        let base = home.join(".codex/skills");
        for d in ["missing", "empty", "linked", "valid"] {
            fs::create_dir_all(base.join(d)).unwrap();
        }
        fs::create_dir(home.join(".claude")).unwrap();
        symlink("gone", home.join(".claude/skills")).unwrap();
        symlink("gone", base.join("dangling")).unwrap();
        symlink("loop", base.join("loop")).unwrap();
        symlink("gone.md", base.join("missing/SKILL.md")).unwrap();
        fs::write(base.join("valid/SKILL.md"), "valid").unwrap();
        symlink("../valid/SKILL.md", base.join("linked/SKILL.md")).unwrap();
        let inv = scan_home(home);
        assert_eq!(inv.broken.len(), 5);
        assert_eq!(inv.records.len(), 2);
        assert_eq!(inv.records[0].file_key, inv.records[1].file_key);
        assert!(inv
            .broken
            .iter()
            .any(|b| b.reason == "Broken SKILL.md link" && b.target.as_deref() == Some("gone.md")));
        assert!(inv.warnings.is_empty());
    }
}
