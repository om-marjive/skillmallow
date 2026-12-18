use super::*;
#[cfg(unix)]
use std::os::unix::fs::symlink;

#[test]
fn windows_device_names_and_aliases_are_rejected() {
    for name in [
        "cOn.md",
        "f.",
        "bad ",
        "dir:stream",
        "lpt9",
        "Com¹.txt",
        "NUL .md",
        "what?",
    ] {
        assert!(!windows_name(name));
    }
    assert!(windows_name("console.md"));
}

const DOC: &str = "---\nname: demo\ndescription: Test skill\n---\nReview this.";
fn blob(path: &str) -> Entry {
    Entry {
        sha: "a".repeat(40),
        path: path.into(),
        mode: "100644".into(),
        kind: "blob".into(),
        size: Some(if path.ends_with("SKILL.md") {
            DOC.len() as u64
        } else {
            3
        }),
    }
}
fn tree(extra: &str) -> Tree {
    Tree {
        truncated: false,
        tree: vec![
            blob("another/SKILL.md"),
            blob("skills/demo/SKILL.md"),
            blob(&format!("skills/demo/{extra}")),
        ],
    }
}
fn plan(home: &Path) -> Review {
    Review {
        id: 1,
        source: "sample/skills".into(),
        commit: "a".repeat(40),
        folder: "skills/demo".into(),
        slug: "demo".into(),
        name: "demo".into(),
        files: files(tree("notes/help.txt"), "skills/demo").unwrap(),
        tokens: inventory::tokens(DOC),
        security: crate::security::instructions(DOC),
        instructions: DOC.into(),
        destinations: destinations(home, "demo"),
    }
}

#[test]
fn requires_exact_complete_skill_and_safe_regular_files() {
    for name in ["..", ".system", "ab/c", "a\\b", "SYNCED", "a:", "", "x."] {
        assert!(!slug_ok(name));
    }
    let mut many = tree("ok");
    many.tree.push(blob("test/demo/SKILL.md"));
    assert_eq!(
        candidates(&many, "org/tools", "DEMO").unwrap(),
        ["skills/demo", "test/demo"]
    );
    assert!(candidates(&many, "org/tools", "unknown").is_err());
    many.truncated = true;
    assert!(candidates(&many, "org/tools", "demo").is_err());
    let root = Tree {
        truncated: false,
        tree: vec![
            blob("SKILL.md"),
            blob(".skillmallow.json"),
            blob("readme.md"),
        ],
    };
    assert_eq!(candidates(&root, "org/demo", "demo").unwrap(), [""]);
    assert_eq!(files(root, "").unwrap().len(), 2);
    for path in [
        "../exit",
        "/absolute",
        "dir//x",
        "f\\bad",
        "dir/./x",
        "a:b",
        "demo/SKILL.md",
        "skill.md",
    ] {
        assert!(files(tree(path), "skills/demo").is_err(), "{path}")
    }
    for mode in ["120000", "160000"] {
        let mut t = tree("trap");
        t.tree[2].mode = mode.into();
        assert!(files(t, "skills/demo").is_err())
    }
    let mut t = tree("big");
    t.tree[2].size = Some(u64::MAX);
    assert!(files(t, "skills/demo").is_err());
}

#[test]
fn interrupted_or_mismatched_download_never_publishes() {
    let tmp = tempfile::tempdir().unwrap();
    let home = tmp.path().canonicalize().unwrap();
    let root = home.join(".agents/skills");
    assert!(apply(plan(&home), "shared", |_| Err(FETCH)).is_err());
    assert!(apply(plan(&home), "shared", |_| Ok(vec![])).is_err());
    assert!(apply(plan(&home), "../other", |_| Ok(vec![0; 3])).is_err());
    assert!(!root.exists() || fs::read_dir(root).unwrap().count() == 0);
}

#[test]
#[cfg(unix)]
fn links_and_late_collisions_cannot_replace_existing_files() {
    let tmp = tempfile::tempdir().unwrap();
    let home = tmp.path().canonicalize().unwrap();
    let root = home.join(".agents/skills");
    let original = plan(&home);
    fs::create_dir_all(&root).unwrap();
    let dest = root.join("demo");
    symlink("missing", &dest).unwrap();
    assert!(apply(original.clone(), "shared", |_| Ok(vec![1; 3])).is_err());
    assert!(dest.is_symlink());
    fs::remove_file(&dest).unwrap();
    let staged = home.join("staged");
    fs::create_dir(&staged).unwrap();
    fs::create_dir(&dest).unwrap();
    assert!(publish(&staged, &dest).is_err());
    assert!(staged.exists());
    fs::rename(&root, home.join("unrelated")).unwrap();
    symlink(home.join("unrelated"), &root).unwrap();
    assert!(apply(original, "shared", |_| Ok(vec![1; 3])).is_err());
}

#[test]
fn isolated_install_preserves_contents_and_reports_provenance() {
    let tmp = tempfile::tempdir().unwrap();
    let home = tmp.path().canonicalize().unwrap();
    let root = home.join(".agents/skills/demo");
    apply(plan(&home), "shared", |file| {
        assert_eq!(file.path, "notes/help.txt");
        Ok(b"abc".to_vec())
    })
    .unwrap();
    assert_eq!(fs::read_to_string(root.join("SKILL.md")).unwrap(), DOC);
    assert_eq!(fs::read(root.join("notes/help.txt")).unwrap(), b"abc");
    assert!(apply(plan(&home), "shared", |_| unreachable!()).is_err());
    let inv = inventory::scan(&home, &home.join(".codex"), &home.join(".claude"));
    assert_eq!(inv.records.len(), 2);
    let record = serde_json::to_value(&inv.records[0]).unwrap();
    assert_eq!(record["origin"]["url"], "https://github.com/sample/skills");
    assert_eq!(record["origin"]["revision"], "a".repeat(40));
}

#[test]
#[ignore = "Fetch a public skill, install only inside a temporary home and never run it"]
fn live_install_in_temporary_home() {
    let tmp = tempfile::tempdir().unwrap();
    let home = tmp.path().canonicalize().unwrap();
    let Preview::Ready(mut item) = review(
        "anthropics/skills".into(),
        "frontend-design".into(),
        None,
        1,
    )
    .unwrap() else {
        panic!("Expected one skill")
    };
    item.destinations = vec![Destination {
        id: "test",
        root: home.join(".claude/skills"),
        path: "test".into(),
        blocked: None,
    }];
    println!("Reviewed {} files at {}", item.files.len(), item.commit);
    let files = item.files.clone();
    install(*item, "test").unwrap();
    updates::clean(&home.join(".claude/skills/frontend-design"), &files).unwrap();
    let inv = inventory::scan(&home, &home.join(".codex"), &home.join(".claude"));
    assert_eq!(inv.records.len(), 1);
    assert_eq!(inv.records[0].name, "frontend-design");
}
