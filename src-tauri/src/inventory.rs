//! File discovery only. Skill text is untrusted and never executed.
pub(crate) mod access;
mod links;
mod origin;
mod storage;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::{self, Read},
    path::{Component, Path, PathBuf},
};

pub(crate) const DISABLED: &str = ".skillmallow-disabled";
const MAX_SKILL: u64 = 1024 * 1024;
const MAX_LOCK: u64 = 8 * MAX_SKILL;

#[derive(Serialize, Default)]
pub struct Inventory {
    pub records: Vec<Record>,
    pub warnings: Vec<String>,
    broken: Vec<links::Broken>,
    storage: Vec<storage::Usage>,
    #[serde(skip)]
    pub(crate) targets: access::Targets,
}

#[derive(Serialize)]
pub struct Record {
    pub name: String,
    pub description: String,
    pub hash: String,
    pub tokens: usize,
    file_key: Option<String>,
    pub path: String,
    folders: Vec<storage::Folder>,
    remove_kind: Option<&'static str>,
    pub provider: &'static str,
    pub source: &'static str,
    origin: origin::Origin,
    pub workspace: Option<String>,
    pub disabled: bool,
    pub version: Option<String>,
    pub assignment_version: Option<String>,
    pub excerpt: String,
    pub skill_id: Option<String>,
}

#[derive(Deserialize, Default)]
struct Header {
    #[serde(default)]
    name: String,
    #[serde(default)]
    description: String,
    #[serde(skip)]
    version: Option<String>,
    #[serde(flatten)]
    extra: serde_json::Value,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Workspace {
    name: String,
    workspace_path: PathBuf,
}
#[derive(Deserialize)]
struct Lock {
    version: u32,
    skills: BTreeMap<String, Assignment>,
}
#[derive(Deserialize)]
struct Assignment {
    slug: String,
    enabled: Option<bool>,
    version: Option<serde_json::Value>,
    #[serde(flatten)]
    extra: serde_json::Value,
}
#[derive(Clone, Copy)]
struct Location<'a> {
    provider: &'static str,
    source: &'static str,
    workspace: Option<&'a str>,
    assignment: Option<(&'a str, &'a Assignment)>,
}

pub(crate) fn label(home: &Path, file: &Path) -> String {
    #[cfg(windows)]
    {
        let _ = home;
        dunce::simplified(file).to_string_lossy().replace('/', "\\")
    }
    #[cfg(not(windows))]
    file.strip_prefix(home)
        .map(|p| format!("~/{}", p.display()))
        .unwrap_or_else(|_| file.display().to_string())
}

pub(crate) fn read_text(path: &Path, limit: u64) -> io::Result<String> {
    let meta = fs::symlink_metadata(path)?;
    if !meta.is_file() || meta.len() > limit {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Expected a regular, size-limited file",
        ));
    }
    let mut text = String::new();
    fs::File::open(path)?
        .take(limit + 1)
        .read_to_string(&mut text)?;
    if text.len() as u64 > limit {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "File grew during scan",
        ));
    }
    Ok(text)
}

// On macOS both hard links and symlinks can expose the same file at
// multiple paths. Keep this scan-only identity separate from saved sources.
#[cfg(unix)]
fn file_key(file: &Path) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    let meta = fs::metadata(file).ok()?;
    Some(format!("{}:{}", meta.dev(), meta.ino()))
}
#[cfg(windows)]
fn file_key(file: &Path) -> Option<String> {
    let (volume, id) = crate::win::identity(&file.canonicalize().ok()?)?;
    Some(format!("{volume}:{id}"))
}
#[cfg(not(any(unix, windows)))]
fn file_key(file: &Path) -> Option<String> {
    file.canonicalize()
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

fn version_label(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(s) => {
            let s = s.trim();
            (!s.is_empty() && s.len() <= 128 && !s.chars().any(char::is_control))
                .then(|| s.to_owned())
        }
        serde_json::Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn declared_version(yaml: &str, extra: &serde_json::Value) -> Option<String> {
    // YAML's numeric conversion loses significant trailing zeroes in 1.10.
    // Only reread floating-point scalars as text.
    #[derive(Deserialize)]
    struct Version {
        version: String,
    }
    #[derive(Deserialize)]
    struct Nested {
        metadata: Version,
    }
    let top = &extra["version"];
    let nested = &extra["metadata"]["version"];
    if top.is_f64() {
        return serde_saphyr::from_str::<Version>(yaml)
            .ok()
            .map(|v| v.version);
    }
    version_label(top).or_else(|| {
        if nested.is_f64() {
            serde_saphyr::from_str::<Nested>(yaml)
                .ok()
                .map(|v| v.metadata.version)
        } else {
            version_label(nested)
        }
    })
}

pub(crate) fn tokens(text: &str) -> usize {
    tiktoken_rs::o200k_base_singleton().count_ordinary(text)
}

pub(crate) fn manifest_name(text: &str) -> Option<String> {
    let (header, _) = parse_skill(&text.replace("\r\n", "\n"));
    (!header.name.trim().is_empty()).then(|| header.name.trim().to_owned())
}

fn parse_skill(text: &str) -> (Header, &str) {
    let text = text.trim_start_matches('\u{feff}');
    if let Some(rest) = text.strip_prefix("---\n") {
        if let Some((yaml, body)) = rest.split_once("\n---\n") {
            let mut header: Header = serde_saphyr::from_str(yaml).unwrap_or_default();
            header.version = declared_version(yaml, &header.extra);
            return (header, body.trim());
        }
    }
    (Header::default(), text)
}

struct Scanner<'a> {
    home: &'a Path,
    result: Inventory,
    meter: storage::Meter,
    token_counts: BTreeMap<String, usize>,
    sources: BTreeMap<PathBuf, serde_json::Value>,
}
impl Scanner<'_> {
    fn warn(&mut self, path: &Path, issue: impl std::fmt::Display) {
        self.result
            .warnings
            .push(format!("{} — {issue}", label(self.home, path)));
    }

    fn read_skill(&mut self, dir: &Path, loc: Location<'_>) {
        if let Some(file) = self.manifest(dir, loc) {
            self.read_manifest(dir, &file, loc, None);
        }
    }

    fn read_manifest(
        &mut self,
        dir: &Path,
        resolved: &Path,
        loc: Location<'_>,
        mirror: Option<(&Path, &Path)>,
    ) {
        let file = dir.join("SKILL.md");
        let original = match read_text(resolved, MAX_SKILL) {
            Ok(value) => value,
            Err(e) => {
                self.warn(&file, e);
                return;
            }
        };
        let text = original.replace("\r\n", "\n");
        let (header, body) = parse_skill(&text);
        let fallback = dir.file_name().unwrap_or_default().to_string_lossy();
        let name = if header.name.trim().is_empty() {
            fallback.trim()
        } else {
            header.name.trim()
        };
        self.markdown(dir, loc, name, body);
        let description = if header.description.trim().is_empty() {
            body.lines()
                .find(|line| !line.is_empty() && !line.starts_with('#'))
                .unwrap_or("")
        } else {
            &header.description
        };
        let assignment_version = loc
            .assignment
            .and_then(|(_, a)| a.version.as_ref())
            .and_then(version_label);
        let mut folders = Vec::new();
        for (root, manifest) in std::iter::once((dir, resolved)).chain(mirror) {
            let mut folder = self.meter.measure(self.home, root, manifest);
            folder.open_id = self.result.targets.register(root);
            if folder.partial {
                self.warn(root, "Partial storage size. Some entries were unreadable or the scan limit was reached.");
            }
            folders.push(folder);
        }
        let hash = format!("{:x}", Sha256::digest(original.as_bytes()));
        #[cfg(any(target_os = "macos", windows))]
        let remove_kind = if matches!(loc.source, "Personal" | "Shared folder")
            && loc.workspace.is_none()
            && loc.assignment.is_none()
            && mirror.is_none()
        {
            folders[0]
                .open_id
                .and_then(|id| self.result.targets.enable_removal(id, &hash))
        } else {
            None
        };
        self.result.records.push(Record {
            name: name.to_string(),
            description: description.split_whitespace().collect::<Vec<_>>().join(" "),
            tokens: *self
                .token_counts
                .entry(hash.clone())
                .or_insert_with(|| tokens(&original)),
            hash,
            #[cfg(any(target_os = "macos", windows))]
            remove_kind,
            #[cfg(not(any(target_os = "macos", windows)))]
            remove_kind: None,
            file_key: file_key(&file),
            path: label(self.home, &file),
            folders,
            provider: loc.provider,
            source: loc.source,
            origin: origin::lookup(dir, loc, &header.extra, &self.sources),
            workspace: loc.workspace.map(str::to_owned),
            disabled: dir
                .parent()
                .and_then(Path::file_name)
                .is_some_and(|v| v == DISABLED)
                || loc
                    .assignment
                    .is_some_and(|(_, a)| a.enabled == Some(false)),
            version: header.version,
            assignment_version,
            excerpt: body.chars().take(3200).collect(),
            skill_id: loc.assignment.map(|(id, _)| id.to_string()),
        });
    }

    fn children(&mut self, root: &Path, loc: Location<'_>) -> Vec<PathBuf> {
        let listing = match fs::read_dir(root) {
            Ok(entries) => entries,
            Err(e) => {
                self.root_error(root, loc, e);
                return vec![];
            }
        };
        let mut paths = Vec::new();
        for entry in listing {
            match entry {
                Ok(e) if !e.file_name().to_string_lossy().starts_with('.') => match e.file_type() {
                    Ok(t) if t.is_dir() || t.is_symlink() => paths.push(e.path()),
                    Err(err) => self.warn(&e.path(), err),
                    _ => (),
                },
                Err(e) => self.warn(root, e),
                _ => {}
            }
        }
        paths.sort();
        paths
    }

    fn folder(&mut self, path: &Path, provider: &'static str, source: &'static str) {
        let loc = Location {
            provider,
            source,
            workspace: None,
            assignment: None,
        };
        for dir in self.children(path, loc) {
            self.read_skill(&dir, loc);
        }
        if matches!(source, "Personal" | "Shared folder") {
            let disabled = path.with_file_name(DISABLED);
            if crate::install::safe_root(&disabled, false).is_ok() {
                for dir in self.children(&disabled, loc) {
                    self.read_skill(&dir, loc);
                }
            }
        }
    }

    fn openbot(&mut self, db: &Path) {
        if !db.try_exists().unwrap_or(true) {
            return;
        }
        if let Err(err) = self.workspaces(db) {
            self.warn(db, err);
        }
    }

    fn workspaces(&mut self, db: &Path) -> rusqlite::Result<()> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let read = |path: &Path, mode| -> rusqlite::Result<Vec<String>> {
            let conn = Connection::open_with_flags(path, mode)?;
            let mut query = conn.prepare("SELECT agent_json FROM projection_agents")?;
            let rows = query.query_map([], |row| row.get::<_, String>(0))?;
            rows.collect()
        };
        // With OpenBot closed, a WAL-mode database may have no sidecar files.
        // SQLite cannot recreate them through a read-only connection. Only use
        // immutable mode for a stationary database without a pending journal.
        let stationary = || {
            for suffix in ["-wal", "-shm", "-journal"] {
                let mut path = db.as_os_str().to_owned();
                path.push(suffix);
                if Path::new(&path).try_exists().ok()? {
                    return None;
                }
            }
            let info = fs::metadata(db).ok()?;
            Some((info.len(), info.modified().ok()?))
        };
        let rows = match (stationary(), tauri::Url::from_file_path(db)) {
            (Some(before), Ok(mut url)) => {
                url.set_query(Some("mode=ro&immutable=1"));
                let result = read(Path::new(url.as_str()), flags | OpenFlags::SQLITE_OPEN_URI);
                if stationary() == Some(before) {
                    result?
                } else {
                    read(db, flags)?
                }
            }
            _ => read(db, flags)?,
        };
        let mut seen = HashSet::new();
        for row in rows {
            match serde_json::from_str::<Workspace>(&row) {
                Ok(w) if w.workspace_path.is_absolute() => {
                    if seen.insert(w.workspace_path.clone()) {
                        self.workspace(&w);
                    }
                }
                _ => self.warn(db, "Unrecognized OpenBot workspace"),
            }
        }
        Ok(())
    }

    fn workspace(&mut self, w: &Workspace) {
        let root = &w.workspace_path;
        let lock_path = root.join(".openbot/skills-lock.json");
        let mut seen = HashSet::new();
        let mut assigned = Location {
            provider: "openbot",
            source: "Workspace",
            workspace: Some(&w.name),
            assignment: None,
        };
        let lock = match read_text(&lock_path, MAX_LOCK) {
            Ok(text) => match serde_json::from_str::<Lock>(&text) {
                Ok(l) if l.version == 1 => l.skills,
                _ => {
                    self.warn(&lock_path, "Unsupported OpenBot lockfile");
                    return;
                }
            },
            Err(err) if err.kind() == io::ErrorKind::NotFound => BTreeMap::new(),
            Err(err) => {
                self.warn(&lock_path, err);
                return;
            }
        };
        for (id, a) in &lock {
            let mut parts = Path::new(&a.slug).components();
            if !matches!(parts.next(), Some(Component::Normal(_)))
                || parts.next().is_some()
                || a.slug.contains('/')
            {
                self.warn(&lock_path, "Invalid skill folder name");
                continue;
            }
            seen.insert(a.slug.clone());
            let loc = Location {
                assignment: Some((id, a)),
                source: if id.starts_with("local-skill-") {
                    "Local"
                } else {
                    "Marketplace"
                },
                ..assigned
            };
            if a.enabled == Some(false) {
                self.read_skill(&root.join(".openbot/skills-disabled").join(&a.slug), loc);
            } else {
                let primary = root.join(".agents/skills").join(&a.slug);
                let mirror = root.join(".claude/skills").join(&a.slug);
                let first = self.manifest(&primary, loc);
                let second = self.manifest(&mirror, loc);
                if let Some(path) = first {
                    self.read_manifest(
                        &primary,
                        &path,
                        loc,
                        second.as_deref().map(|file| (mirror.as_path(), file)),
                    );
                } else if let Some(path) = second {
                    self.read_manifest(&mirror, &path, loc, None);
                }
            }
        }
        // Provider folders mirror each other. Include unlocked skills once per workspace.
        for folder in [".agents/skills", ".claude/skills"] {
            for dir in self.children(&root.join(folder), assigned) {
                let slug = dir
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();
                if seen.contains(&slug) {
                    continue;
                }
                assigned.source = if dir.join(".openbot-managed.json").exists() {
                    "Built-in"
                } else {
                    "Workspace"
                };
                if let Some(path) = self.manifest(&dir, assigned) {
                    let mirror = root.join(".claude/skills").join(&slug);
                    let second = if folder == ".agents/skills" && mirror.is_dir() {
                        self.manifest(&mirror, assigned)
                    } else {
                        None
                    };
                    seen.insert(slug);
                    self.read_manifest(
                        &dir,
                        &path,
                        assigned,
                        second.as_deref().map(|file| (mirror.as_path(), file)),
                    );
                }
            }
        }
    }
}

fn openbot_path(home: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        home.join("AppData/Roaming/OpenBot/openbot.db")
    }
    #[cfg(not(windows))]
    {
        home.join("Library/Application Support/OpenBot/openbot.db")
    }
}

pub fn scan(home: &Path, codex: &Path, claude: &Path) -> Inventory {
    let mut reader = Scanner {
        home,
        result: Inventory::default(),
        meter: storage::Meter::default(),
        token_counts: BTreeMap::new(),
        sources: origin::shared_sources(home),
    };
    reader.folder(&codex.join("skills"), "codex", "Personal");
    reader.folder(&codex.join("skills/.system"), "codex", "Built-in");
    reader.folder(&claude.join("skills"), "claude", "Personal");
    for path in [
        ".gemini/antigravity/skills",
        ".gemini/config/skills",
        ".gemini/skills",
    ] {
        reader.folder(
            &home.join(path),
            "antigravity",
            if path == ".gemini/skills" {
                "Gemini"
            } else {
                "Personal"
            },
        );
    }
    reader.folder(
        &home.join(".gemini/antigravity/builtin/skills"),
        "antigravity",
        "Built-in",
    );
    for provider in ["codex", "openbot"] {
        reader.folder(&home.join(".agents/skills"), provider, "Shared folder");
    }
    reader.openbot(&openbot_path(home));
    reader.result.storage = reader.meter.finish();
    reader.result
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(root: &Path, name: &str, content: &str) {
        let file = root.join(name);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, content).unwrap();
    }

    #[test]
    fn version_fields_preserve_release_numbers_and_ignore_invalid_values() {
        for (fields, expected) in [
            ("version: 1.10", Some("1.10")),
            ("metadata:\n  version: 2.30", Some("2.30")),
            ("version: 3", Some("3")),
            (
                "version: ' v1.0-rc.1 '\nmetadata:\n  version: 4",
                Some("v1.0-rc.1"),
            ),
            (
                "version: false\nmetadata:\n  version: '1.9.3'",
                Some("1.9.3"),
            ),
            ("version: [2, 3]", None),
            ("version: ' '", None),
        ] {
            let text = format!("---\nname: sample\n{fields}\n---\nBody");
            let (header, _) = parse_skill(&text);
            assert_eq!(header.version.as_deref(), expected, "{fields}");
        }
    }

    #[test]
    fn counts_the_whole_manifest_locally_and_treats_special_text_as_ordinary() {
        assert_eq!(tokens(""), 0);
        assert_eq!(tokens("Hello world"), 2);
        assert!(tokens("<|endoftext|>") > 1);
        assert!(tokens("説明 🛠️") > 0);
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        let text = format!("---\nname: example\n---\n{}", " hello".repeat(3900));
        fixture(home, ".codex/skills/long/SKILL.md", &text);
        let inv = scan(home, &home.join(".codex"), &home.join(".claude"));
        assert_eq!(inv.records[0].tokens, tokens(&text));
        assert!(inv.records[0].tokens > tokens(&inv.records[0].excerpt));
    }

    #[test]
    fn scan_variants_and_sources() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let md =
            "---\r\nname: sample\r\ndescription: >-\r\n  Line one\r\n  and two.\r\n---\r\nBody";
        for p in [
            ".codex/skills/a/SKILL.md",
            ".gemini/config/skills/a/SKILL.md",
            ".codex/skills/.system/a/SKILL.md",
            ".claude/skills/a/SKILL.md",
        ] {
            fixture(root, p, md);
        }
        let inv = scan(root, &root.join(".codex"), &root.join(".claude"));
        assert_eq!(inv.records.len(), 4);
        assert!(inv.warnings.is_empty());
        assert_eq!(inv.records[1].source, "Built-in");
        assert!(inv
            .records
            .iter()
            .all(|r| r.description == "Line one and two."
                && r.name == "sample"
                && r.excerpt == "Body"));
        assert!(!root.join("Library").exists());
    }

    #[test]
    fn openbot_does_not_double_count_mirrors() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let db = openbot_path(root);
        fs::create_dir_all(db.parent().unwrap()).unwrap();
        let conn = Connection::open(&db).unwrap();
        conn.execute_batch("CREATE TABLE projection_agents(agent_json TEXT)")
            .unwrap();
        let w = root.join("custom-location");
        let agent = serde_json::json!({"name":"Test","workspacePath":w});
        conn.execute(
            "INSERT INTO projection_agents VALUES (?1)",
            [agent.to_string()],
        )
        .unwrap();
        drop(conn);
        fixture(
            &w,
            ".openbot/skills-lock.json",
            r#"{"version":1,"skills":{"local-skill-a":{"slug":"a","version":2,"sourceUrl":"https://example.org/assigned"},"b":{"slug":"b","enabled":false},"bad":{"slug":"../private"}}}"#,
        );
        for file in [
            ".agents/skills/a/SKILL.md",
            ".claude/skills/a/SKILL.md",
            ".openbot/skills-disabled/b/SKILL.md",
        ] {
            fixture(&w, file, "---\nversion: '3.1.0'\n---\n# Simple");
        }
        let inv = scan(root, &root.join(".codex"), &root.join(".claude"));
        assert_eq!(inv.records.len(), 2);
        assert!(inv.records.iter().all(|r| r.remove_kind.is_none()));
        assert!(inv.broken.is_empty());
        fs::remove_file(w.join(".agents/skills/a/SKILL.md")).unwrap();
        let damaged = scan(root, &root.join(".codex"), &root.join(".claude"));
        assert_eq!(damaged.records.len(), 2);
        assert_eq!(damaged.broken.len(), 1);
        let a = inv.records.iter().find(|r| !r.disabled).unwrap();
        assert_eq!(a.folders.len(), 2);
        assert_eq!(
            inv.records
                .iter()
                .find(|r| r.disabled)
                .unwrap()
                .folders
                .len(),
            1
        );
        assert_eq!(
            damaged
                .records
                .iter()
                .find(|r| !r.disabled)
                .unwrap()
                .folders
                .len(),
            1
        );
        assert_eq!(
            a.origin.url.as_deref(),
            Some("https://example.org/assigned")
        );
        assert_eq!(a.origin.evidence, "OpenBot assignment");
        assert_eq!(inv.warnings.len(), 1);
        assert_eq!(inv.records.iter().filter(|r| r.disabled).count(), 1);
        assert_eq!(a.version.as_deref(), Some("3.1.0"));
        assert_eq!(a.assignment_version.as_deref(), Some("2"));
    }

    #[test]
    fn git_metadata_and_body_have_distinct_meanings() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        let skill="---\nname: link\ndescription: Example\nmetadata:\n  homepage: https://example.org/docs\n  version: '2.1'\n  author: Example\n---\nTry https://example.org/other";
        fixture(home, ".codex/skills/declared/SKILL.md", skill);
        fixture(home, ".codex/skills/repository/SKILL.md", skill);
        fixture(
            home,
            ".codex/skills/repository/.git/config",
            "[remote \"origin\"]\n url = git@github.com:team/repo.git",
        );
        fixture(
            home,
            ".codex/skills/unrecorded/SKILL.md",
            "Read https://example.org/not-a-source",
        );
        let inv = scan(home, &home.join(".codex"), &home.join(".claude"));
        let declared = &inv.records[0];
        assert_eq!(
            declared.origin.url.as_deref(),
            Some("https://example.org/docs")
        );
        assert_eq!(declared.origin.author.as_deref(), Some("Example"));
        assert_eq!(declared.version.as_deref(), Some("2.1"));
        let repo = &inv.records[1];
        assert_eq!(
            repo.origin.url.as_deref(),
            Some("https://github.com/team/repo")
        );
        assert_ne!(repo.origin.key, declared.origin.key);
        assert!(inv.records[2].origin.url.is_none());
    }

    #[cfg(unix)]
    #[test]
    fn installer_records_follow_links_but_not_namesakes() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        fixture(
            home,
            ".agents/.skill-lock.json",
            r#"{"skills":{"x":{"source":"team/project","sourceType":"github","installedAt":"2026-01-01","gitCommit":"abc123"}}}"#,
        );
        fixture(home, ".agents/skills/x/SKILL.md", "body");
        fixture(home, ".codex/skills/x/SKILL.md", "body");
        fs::create_dir_all(home.join(".claude/skills")).unwrap();
        std::os::unix::fs::symlink(
            home.join(".agents/skills/x"),
            home.join(".claude/skills/renamed"),
        )
        .unwrap();
        let load = || scan(home, &home.join(".codex"), &home.join(".claude"));
        let inv = load();
        let local = &inv.records[0];
        assert!(local.origin.url.is_none());
        let linked = &inv.records[1];
        assert_eq!(
            linked.origin.url.as_deref(),
            Some("https://github.com/team/project")
        );
        assert_eq!(linked.origin.revision.as_deref(), Some("abc123"));
        assert_eq!(linked.origin.key, inv.records[2].origin.key);
        fixture(home, ".agents/skills/x/SKILL.md", "updated");
        let changed = load();
        assert_eq!(changed.records[1].origin.key, linked.origin.key);
        assert_ne!(changed.records[1].hash, linked.hash);
    }

    #[cfg(unix)]
    #[test]
    fn links_share_file_identity_but_copies_do_not() {
        let temp = tempfile::tempdir().unwrap();
        let home = temp.path();
        let base = home.join(".codex/skills");
        fixture(&base, "a/SKILL.md", "same");
        fixture(&base, "b/SKILL.md", "same");
        fs::create_dir(base.join("c")).unwrap();
        fs::hard_link(base.join("a/SKILL.md"), base.join("c/SKILL.md")).unwrap();
        std::os::unix::fs::symlink("a", base.join("d")).unwrap();
        let records = scan(home, &home.join(".codex"), &home.join(".claude")).records;
        assert_eq!(records.len(), 4);
        assert!(records
            .iter()
            .all(|r| r.hash == records[0].hash && r.file_key.is_some()));
        assert_ne!(records[0].file_key, records[1].file_key);
        assert_eq!(records[0].file_key, records[2].file_key);
        assert_eq!(records[0].file_key, records[3].file_key);
    }

    #[test]
    fn unknown_lock_is_reported() {
        let temp = tempfile::tempdir().unwrap();
        fixture(
            temp.path(),
            ".openbot/skills-lock.json",
            r#"{"version":2,"skills":{}}"#,
        );
        let mut reader = Scanner {
            home: temp.path(),
            result: Inventory::default(),
            meter: storage::Meter::default(),
            token_counts: BTreeMap::new(),
            sources: BTreeMap::new(),
        };
        reader.workspace(&Workspace {
            name: "Test".into(),
            workspace_path: temp.path().to_owned(),
        });
        assert_eq!(reader.result.warnings.len(), 1);
        assert!(reader.result.records.is_empty());
    }

    #[test]
    #[ignore = "Local read-only inventory smoke test, prints counts only"]
    fn this_mac() {
        let home = std::env::home_dir().unwrap();
        let inv = scan(&home, &home.join(".codex"), &home.join(".claude"));
        let mut totals = BTreeMap::<&str, HashSet<&str>>::new();
        for r in &inv.records {
            if r.source != "Built-in" {
                totals.entry(r.provider).or_default().insert(&r.hash);
                totals.entry("all").or_default().insert(&r.hash);
            }
        }
        let mut evidence = BTreeMap::<&str, HashSet<&str>>::new();
        for r in inv.records.iter().filter(|r| r.source != "Built-in") {
            evidence
                .entry(r.origin.evidence)
                .or_default()
                .insert(&r.hash);
        }
        for (kind, hashes) in evidence {
            println!("{kind} {}", hashes.len());
        }
        for (name, hashes) in totals {
            println!("{name} {}", hashes.len());
        }
        println!(
            "assignments {} disabled {} warnings {}",
            inv.records.iter().filter(|r| r.skill_id.is_some()).count(),
            inv.records.iter().filter(|r| r.disabled).count(),
            inv.warnings.len()
        );
        assert!(inv.warnings.is_empty(), "{}", inv.warnings.join(", "));
        assert!(!inv.records.is_empty());
    }
}
