//! Review the tracked skill folder, not the whole repository. A write must match
//! the reviewed revision and an unmodified copy of the original Git tree.
use super::*;
use crate::{
    inventory::access::{removal::Removal, STALE},
    Locations,
};
use sha1::{Digest, Sha1};
use std::{collections::BTreeMap, io::Read};

const EDITS: &str =
    "This copy has local changes or extra files. Keep it and install the new version elsewhere.";
const CHANGED: &str = "The repository changed since your preview. Close it and check again.";
const RECEIPT: &str =
    "The installation receipt is missing or invalid. Reinstall from Marketplace to track updates.";

#[derive(Deserialize, PartialEq)]
struct Receipt {
    source: String,
    folder: String,
    commit: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    current: String,
    latest: String,
    changes: Vec<String>,
    tokens: usize,
    security: crate::security::Report,
    instructions: String,
    blocked: Option<&'static str>,
    backup: Option<String>,
}

fn receipt(dir: &Path, source: &str) -> Result<Receipt> {
    let text = inventory::read_text(&dir.join(".skillmallow.json"), 8192).map_err(|_| RECEIPT)?;
    let item: Receipt = serde_json::from_str(&text).map_err(|_| RECEIPT)?;
    if !valid_source(source)
        || item.source != source
        || !revision(&item.commit)
        || (!item.folder.is_empty() && !remote_path(&item.folder))
    {
        return Err(RECEIPT);
    }
    Ok(item)
}

fn changes(old: &[File], new: &[File]) -> Vec<String> {
    let index = |items: &[File]| {
        items
            .iter()
            .map(|f| (f.path.clone(), (f.sha.clone(), f.executable)))
            .collect::<BTreeMap<_, _>>()
    };
    let (before, after) = (index(old), index(new));
    let mut result = vec![];
    for (path, key) in &after {
        match before.get(path) {
            Some(k) if k == key => (),
            Some(_) => result.push(format!("Changed · {path}")),
            None => result.push(format!("Added · {path}")),
        }
    }
    for path in before.keys().filter(|p| !after.contains_key(*p)) {
        result.push(format!("Removed · {path}"));
    }
    result
}

pub(super) fn clean(dir: &Path, files: &[File]) -> Result<()> {
    let mut expected = HashSet::from([dir.join(".skillmallow.json")]);
    for file in files {
        let path = dir.join(&file.path);
        let mut parent = path.parent().ok_or(EDITS)?;
        while parent != dir {
            expected.insert(parent.to_owned());
            parent = parent.parent().ok_or(EDITS)?;
        }
        expected.insert(path);
    }
    let mut todo = vec![dir.to_owned()];
    while let Some(path) = todo.pop() {
        for entry in fs::read_dir(path).map_err(|_| EDITS)? {
            let path = entry.map_err(|_| EDITS)?.path();
            if !expected.remove(&path) {
                return Err(EDITS);
            }
            let meta = fs::symlink_metadata(&path).map_err(|_| EDITS)?;
            #[cfg(windows)]
            if crate::win::reparse(&meta) {
                return Err(EDITS);
            }
            if meta.is_dir() {
                todo.push(path);
            } else if !meta.is_file() {
                return Err(EDITS);
            }
        }
    }
    if !expected.is_empty() {
        return Err(EDITS);
    }
    for file in files {
        let path = dir.join(&file.path);
        let meta = fs::symlink_metadata(&path).map_err(|_| EDITS)?;
        if !meta.is_file() || meta.len() != file.size {
            return Err(EDITS);
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if (meta.permissions().mode() & 0o111 != 0) != file.executable {
                return Err(EDITS);
            }
        }
        // Git's blob identity includes a header before the exact file bytes.
        let mut hash = Sha1::new();
        hash.update(format!("blob {}\0", file.size));
        std::io::copy(
            &mut fs::File::open(path).map_err(|_| EDITS)?.take(file.size + 1),
            &mut hash,
        )
        .map_err(|_| EDITS)?;
        if format!("{:x}", hash.finalize()) != file.sha {
            return Err(EDITS);
        }
    }
    Ok(())
}

fn replace(dir: &Path, stage: tempfile::TempDir, backup_root: &Path) -> Result<PathBuf> {
    safe_root(backup_root, true)?;
    let backup = tempfile::Builder::new()
        .prefix("previous-")
        .tempdir_in(backup_root)
        .map_err(|_| WRITE)?;
    let saved = backup.path().join(dir.file_name().ok_or(STALE)?);
    publish(dir, &saved)?;
    // Never let a temporary-directory destructor delete the user's previous copy.
    let _ = backup.keep();
    if let Err(e) = publish(stage.path(), dir) {
        if publish(&saved, dir).is_err() {
            return Err("Couldn’t restore the previous folder. Find it under .skillmallow-backups beside the skills folder.");
        }
        return Err(e);
    }
    let _ = stage.keep();
    Ok(saved)
}

fn check(target: Removal, source: String, expected: Option<String>) -> Result<Report> {
    let dir = target.checked_path()?;
    let root = dir.parent().ok_or(STALE)?;
    if root.file_name().is_none_or(|n| n != "skills")
        || fs::symlink_metadata(dir).map_err(|_| STALE)?.is_symlink()
    {
        return Err(STALE);
    }
    let previous = receipt(dir, &source)?;
    let slug = dir.file_name().and_then(|s| s.to_str()).ok_or(STALE)?;
    let Preview::Ready(plan) = review(
        source.clone(),
        slug.to_string(),
        Some(previous.folder.clone()),
        0,
    )?
    else {
        return Err(RECEIPT);
    };
    if expected.as_ref().is_some_and(|sha| *sha != plan.commit) {
        return Err(CHANGED);
    }
    let mut report = Report {
        current: previous.commit.clone(),
        latest: plan.commit.clone(),
        changes: vec![],
        tokens: plan.tokens,
        security: plan.security.clone(),
        instructions: String::new(),
        blocked: None,
        backup: None,
    };
    if previous.commit == plan.commit {
        return Ok(report);
    }
    let old: Tree = get(&format!(
        "/repos/{source}/git/trees/{}?recursive=1",
        previous.commit
    ))?;
    if old.truncated {
        return Err(UNSAFE);
    }
    let old = files(old, &previous.folder)?;
    report.changes = changes(&old, &plan.files);
    if report.changes.is_empty() {
        return Ok(report);
    }
    report.instructions = plan.instructions.clone();
    report.blocked = clean(target.checked_path()?, &old).err();
    if expected.is_some() {
        if let Some(e) = report.blocked {
            return Err(e);
        }
        let staged = stage(&plan, root, |file| {
            raw(&source, &plan.commit, &plan.folder, file)
        })?;
        clean(staged.path(), &plan.files)?;
        if receipt(dir, &source)? != previous {
            return Err(STALE);
        }
        clean(target.checked_path()?, &old)?;
        let saved = replace(
            target.checked_path()?,
            staged,
            &root.with_file_name(".skillmallow-backups"),
        )?;
        report.backup = Some(inventory::label(&std::env::home_dir().ok_or(ROOT)?, &saved));
    }
    Ok(report)
}

#[tauri::command]
pub async fn skill_update(
    locations: tauri::State<'_, Locations>,
    id: u64,
    source: String,
    expected: Option<String>,
) -> std::result::Result<Report, String> {
    let target = locations.lock().map_err(|_| STALE)?.removal(id)?;
    tauri::async_runtime::spawn_blocking(move || check(target, source, expected))
        .await
        .map_err(|_| FETCH)?
        .map_err(String::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn file(text: &str) -> File {
        File {
            sha: format!("{:x}", Sha1::digest(format!("blob {}\0{text}", text.len()))),
            path: "SKILL.md".into(),
            size: text.len() as u64,
            executable: false,
        }
    }
    #[test]
    fn protects_local_edits_and_only_reports_changes_in_the_skill() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        fs::write(dir.join(".skillmallow.json"), "{}").unwrap();
        fs::write(dir.join("SKILL.md"), "abc").unwrap();
        let old = [file("abc")];
        clean(dir, &old).unwrap();
        assert!(changes(&old, &old).is_empty());
        assert_eq!(changes(&old, &[file("xyz")]), ["Changed · SKILL.md"]);
        fs::write(dir.join("local.txt"), "notes").unwrap();
        assert_eq!(clean(dir, &old), Err(EDITS));
        fs::remove_file(dir.join("local.txt")).unwrap();
        fs::write(dir.join("SKILL.md"), "xyz").unwrap();
        assert_eq!(clean(dir, &old), Err(EDITS));
        assert!(receipt(dir, "a/b").is_err());
    }
    #[test]
    #[ignore = "Uses public GitHub revisions and a disposable library"]
    fn live_update_an_older_revision_in_a_temporary_home() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().canonicalize().unwrap();
        let root = home.join(".codex/skills");
        let source = "anthropics/skills".to_owned();
        let slug = "frontend-design";
        let Preview::Ready(mut plan) = review(source.clone(), slug.into(), None, 1).unwrap() else {
            panic!("Expected one folder")
        };
        let commits: Vec<Commit> = get(&format!(
            "/repos/{source}/commits?path={}&per_page=2",
            plan.folder
        ))
        .unwrap();
        plan.commit = commits[1].sha.clone();
        let old: Tree = get(&format!(
            "/repos/{source}/git/trees/{}?recursive=1",
            plan.commit
        ))
        .unwrap();
        plan.files = files(old, &plan.folder).unwrap();
        plan.instructions =
            String::from_utf8(raw(&source, &plan.commit, &plan.folder, &plan.files[0]).unwrap())
                .unwrap();
        plan.destinations = vec![Destination {
            id: "test",
            root: root.clone(),
            path: "temporary".into(),
            blocked: None,
        }];
        install(*plan, "test").unwrap();
        let inv = inventory::scan(&home, &home.join(".codex"), &home.join(".claude"));
        let data = serde_json::to_value(&inv.records[0]).unwrap();
        let target = inv
            .targets
            .removal(data["folders"][0]["open_id"].as_u64().unwrap())
            .unwrap();
        let report = check(target.clone(), source.clone(), None).unwrap();
        assert!(report.blocked.is_none() && !report.changes.is_empty());
        let done = check(target, source.clone(), Some(report.latest.clone())).unwrap();
        assert!(done.backup.is_some());
        assert_eq!(
            receipt(&root.join(slug), &source).unwrap().commit,
            report.latest
        );
    }

    #[test]
    fn saves_the_whole_previous_folder_and_restores_after_failure() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path().canonicalize().unwrap();
        let dir = home.join("demo");
        let backups = home.join("backup");
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("SKILL.md"), "old").unwrap();
        let missing = tempfile::tempdir_in(&home).unwrap();
        fs::remove_dir(missing.path()).unwrap();
        assert!(replace(&dir, missing, &backups).is_err());
        assert_eq!(fs::read_to_string(dir.join("SKILL.md")).unwrap(), "old");
        let staged = tempfile::tempdir_in(&home).unwrap();
        fs::write(staged.path().join("SKILL.md"), "new").unwrap();
        let saved = replace(&dir, staged, &backups).unwrap();
        assert_eq!(fs::read_to_string(saved.join("SKILL.md")).unwrap(), "old");
        assert_eq!(fs::read_to_string(dir.join("SKILL.md")).unwrap(), "new");
    }
}
