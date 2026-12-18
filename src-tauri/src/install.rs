//! Preview a single public GitHub skill and commit only that immutable revision.
//! The webview never supplies a local path, file list or download URL.
use crate::{
    config_root, inventory,
    marketplace::{github::get, request, valid_source},
};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::{ErrorKind, Write},
    path::{Component, Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};

pub(crate) mod updates;

type Result<T> = std::result::Result<T, &'static str>;
const MISSING: &str = "Couldn’t find this skill on the default branch. Search the repository on GitHub for its current folder name.";
const UNSAFE: &str =
    "This skill contains unsupported files, links or paths. Nothing was installed.";
const LIMIT: &str =
    "This skill exceeds the download limits (96 files, 4 MB per file, 16 MB total).";
const FETCH: &str = "Couldn’t download the complete skill from GitHub. Please try again.";
const EXISTS: &str = "A folder or link with this name already exists. Choose another location.";
const ROOT: &str = "This destination is linked or unavailable. Choose another location.";
const WRITE: &str = "Couldn’t save this skill. Check folder permissions and available space.";
const EXPIRED: &str = "This preview expired. Close it and review the skill again.";
const MB: u64 = 1024 * 1024;

#[derive(Deserialize)]
struct Commit {
    sha: String,
}
#[derive(Deserialize)]
struct Tree {
    tree: Vec<Entry>,
    truncated: bool,
}
#[derive(Deserialize)]
struct Entry {
    sha: String,
    path: String,
    mode: String,
    #[serde(rename = "type")]
    kind: String,
    size: Option<u64>,
}

#[derive(Clone, Serialize)]
struct File {
    #[serde(skip)]
    sha: String,
    path: String,
    size: u64,
    executable: bool,
}

#[derive(Clone, Serialize)]
struct Destination {
    id: &'static str,
    path: String,
    blocked: Option<&'static str>,
    #[serde(skip)]
    root: PathBuf,
}

#[derive(Clone, Serialize)]
pub struct Review {
    id: u64,
    source: String,
    commit: String,
    folder: String,
    slug: String,
    name: String,
    files: Vec<File>,
    tokens: usize,
    security: crate::security::Report,
    instructions: String,
    destinations: Vec<Destination>,
}

#[derive(Serialize)]
#[serde(untagged)]
pub enum Preview {
    Choose { folders: Vec<String> },
    Ready(Box<Review>),
}

#[derive(Default)]
pub struct Pending(Mutex<(u64, Option<Review>)>);

pub(crate) fn revision(value: &str) -> bool {
    value.len() == 40 && value.bytes().all(|c| c.is_ascii_hexdigit())
}

#[cfg(any(windows, test))]
fn windows_name(s: &str) -> bool {
    let stem = s
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    !s.ends_with(['.', ' '])
        && !s.contains(['<', '>', '"', ':', '|', '?', '*'])
        && !matches!(
            stem.as_str(),
            "AUX" | "CON" | "NUL" | "PRN" | "CONIN$" | "CONOUT$"
        )
        && !["COM", "LPT"].iter().any(|prefix| {
            matches!(
                stem.strip_prefix(prefix),
                Some("1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³")
            )
        })
}

fn slug_ok(s: &str) -> bool {
    #[cfg(windows)]
    if !windows_name(s) {
        return false;
    }
    (1..=128).contains(&s.len())
        && s.as_bytes()[0].is_ascii_alphanumeric()
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
        && !s.ends_with('.')
        && !s.eq_ignore_ascii_case("synced")
}

// Traverse only real directories, including when creating the first skill.
pub(crate) fn safe_root(path: &Path, create: bool) -> Result<()> {
    if !path.is_absolute() {
        return Err(ROOT);
    }
    let mut dir = PathBuf::new();
    for part in path.components() {
        match part {
            #[cfg(windows)]
            Component::Prefix(p)
                if matches!(
                    p.kind(),
                    std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
                ) =>
            {
                dir.push(part);
                continue;
            }
            Component::RootDir | Component::Normal(_) => dir.push(part),
            _ => return Err(ROOT),
        }
        match fs::symlink_metadata(&dir) {
            #[cfg(windows)]
            Ok(meta) if crate::win::reparse(&meta) => return Err(ROOT),
            Ok(meta) if meta.is_dir() => (),
            Err(e) if e.kind() == ErrorKind::NotFound => {
                if create {
                    fs::create_dir(&dir).map_err(|_| ROOT)?;
                }
            }
            _ => return Err(ROOT),
        }
    }
    Ok(())
}

fn available(root: &Path, slug: &str) -> Result<()> {
    safe_root(root, false)?;
    let disabled = root.with_file_name(crate::inventory::DISABLED);
    safe_root(&disabled, false)?;
    if !matches!(fs::symlink_metadata(disabled.join(slug)),Err(e) if e.kind()==ErrorKind::NotFound)
    {
        return Err("A disabled copy exists here. Enable it from the library.");
    }
    match fs::symlink_metadata(root.join(slug)) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Ok(_) => Err(EXISTS),
        _ => Err(ROOT),
    }
}

fn destinations(home: &Path, slug: &str) -> Vec<Destination> {
    [
        ("shared", home.join(".agents/skills")),
        (
            "codex",
            config_root(home, "CODEX_HOME", ".codex").join("skills"),
        ),
        (
            "claude",
            config_root(home, "CLAUDE_CONFIG_DIR", ".claude").join("skills"),
        ),
        ("antigravity", home.join(".gemini/config/skills")),
    ]
    .into_iter()
    .map(|(id, root)| Destination {
        id,
        path: inventory::label(home, &root.join(slug)),
        blocked: available(&root, slug).err(),
        root,
    })
    .collect()
}

fn remote_path(path: &str) -> bool {
    path.len() <= 1024
        && path.split('/').all(|part| {
            #[cfg(windows)]
            if !windows_name(part) {
                return false;
            }
            !matches!(part, "" | "." | "..")
                && part.len() <= 255
                && !part.contains(['\\', ':'])
                && !part.chars().any(|c| {
                    c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
                })
        })
}

fn candidates(tree: &Tree, source: &str, slug: &str) -> Result<Vec<String>> {
    if tree.truncated {
        return Err("GitHub returned an incomplete file list. Installation stopped.");
    }
    let mut folders = Vec::new();
    for e in &tree.tree {
        let folder = if e.path == "SKILL.md" {
            ""
        } else if let Some(s) = e.path.strip_suffix("/SKILL.md") {
            s
        } else {
            continue;
        };
        let name = if folder.is_empty() {
            source.rsplit('/').next()
        } else {
            folder.rsplit('/').next()
        };
        if name.is_some_and(|s| s.eq_ignore_ascii_case(slug)) && remote_path(&e.path) {
            folders.push(folder.to_string());
        }
    }
    if folders.is_empty() {
        return Err(MISSING);
    }
    Ok(folders)
}

fn files(tree: Tree, folder: &str) -> Result<Vec<File>> {
    let prefix = if folder.is_empty() {
        String::new()
    } else {
        format!("{folder}/")
    };
    let mut result = Vec::new();
    let mut seen = HashSet::new();
    let mut total = 0;
    for e in tree.tree {
        let Some(path) = e.path.strip_prefix(&prefix) else {
            continue;
        };
        if !remote_path(path) {
            return Err(UNSAFE);
        }
        // Never import hidden metadata, hooks, or our own provenance marker.
        if path.split('/').any(|s| s.starts_with('.')) {
            continue;
        }
        if e.kind == "tree" && e.mode == "040000" {
            continue;
        }
        if e.kind != "blob"
            || !matches!(e.mode.as_str(), "100644" | "100755")
            || !seen.insert(path.to_lowercase())
            || path.ends_with("/SKILL.md")
        {
            return Err(UNSAFE);
        }
        let size = e.size.ok_or(UNSAFE)?;
        if size > 4 * MB
            || (path == "SKILL.md" && size > MB)
            || total + size > 16 * MB
            || result.len() >= 96
        {
            return Err(LIMIT);
        }
        total += size;
        result.push(File {
            sha: e.sha,
            path: path.to_string(),
            size,
            executable: e.mode == "100755",
        });
    }
    result.sort_by_key(|f| f.path != "SKILL.md");
    if !result
        .first()
        .is_some_and(|f| f.path == "SKILL.md" && f.size > 0)
    {
        return Err(MISSING);
    }
    Ok(result)
}

fn raw(source: &str, commit: &str, folder: &str, file: &File) -> Result<Vec<u8>> {
    let path = folder
        .split('/')
        .chain(file.path.split('/'))
        .filter(|s| !s.is_empty())
        .map(|s| utf8_percent_encode(s, NON_ALPHANUMERIC).to_string())
        .collect::<Vec<_>>()
        .join("/");
    let url = format!("https://raw.githubusercontent.com/{source}/{commit}/{path}");
    match request(&url, "18") {
        Ok((200, data))
            if data.len() as u64 == file.size
                && !data.starts_with(b"version https://git-lfs.github.com/spec/") =>
        {
            Ok(data)
        }
        _ => Err(FETCH),
    }
}

fn review(source: String, slug: String, folder: Option<String>, id: u64) -> Result<Preview> {
    if !valid_source(&source) || !slug_ok(&slug) {
        return Err("Unsupported repository or skill name.");
    }
    let commits: Vec<Commit> = get(&format!("/repos/{source}/commits?per_page=1"))?;
    let commit = commits
        .into_iter()
        .next()
        .filter(|c| revision(&c.sha))
        .ok_or(MISSING)?
        .sha;
    let tree: Tree = get(&format!("/repos/{source}/git/trees/{commit}?recursive=1"))?;
    let folders = candidates(&tree, &source, &slug)?;
    let folder = match folder {
        Some(s) if folders.contains(&s) => s,
        Some(_) => return Err(MISSING),
        None if folders.len() == 1 => folders[0].clone(),
        None => return Ok(Preview::Choose { folders }),
    };
    let files = files(tree, &folder)?;
    let instructions =
        String::from_utf8(raw(&source, &commit, &folder, &files[0])?).map_err(|_| UNSAFE)?;
    let name = inventory::manifest_name(&instructions)
        .ok_or("This SKILL.md has no readable name in its front matter.")?;
    if name.len() > 160 || name.chars().any(char::is_control) {
        return Err(UNSAFE);
    }
    let destinations = destinations(&std::env::home_dir().ok_or(ROOT)?, &slug);
    Ok(Preview::Ready(Box::new(Review {
        id,
        source,
        commit,
        folder,
        slug,
        name,
        files,
        tokens: inventory::tokens(&instructions),
        security: crate::security::instructions(&instructions),
        instructions,
        destinations,
    })))
}

#[tauri::command]
pub async fn review_install(
    source: String,
    slug: String,
    folder: Option<String>,
    pending: tauri::State<'_, Pending>,
) -> std::result::Result<Preview, String> {
    let id = {
        let mut state = pending.0.lock().map_err(|_| EXPIRED)?;
        state.0 += 1;
        state.1 = None;
        state.0
    };
    let preview = tauri::async_runtime::spawn_blocking(move || review(source, slug, folder, id))
        .await
        .map_err(|_| FETCH)??;
    let mut state = pending.0.lock().map_err(|_| EXPIRED)?;
    if state.0 != id {
        return Err(EXPIRED.into());
    }
    if let Preview::Ready(info) = &preview {
        state.1 = Some((**info).clone());
    }
    Ok(preview)
}

// Publish the staged directory in one move. A collision, even an empty
// directory or a broken link created after preview, must never be replaced.
#[cfg(target_os = "macos")]
pub(crate) fn publish(from: &Path, to: &Path) -> Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    let from = CString::new(from.as_os_str().as_bytes()).map_err(|_| WRITE)?;
    let to = CString::new(to.as_os_str().as_bytes()).map_err(|_| WRITE)?;
    const RENAME_NOFOLLOW_ANY: u32 = 0x10; // Darwin sys/stdio.h
                                           // SAFETY: both C strings live across this call, which does not retain them.
    let code = unsafe {
        libc::renamex_np(
            from.as_ptr(),
            to.as_ptr(),
            libc::RENAME_EXCL | RENAME_NOFOLLOW_ANY,
        )
    };
    if code == 0 {
        Ok(())
    } else if std::io::Error::last_os_error().kind() == ErrorKind::AlreadyExists {
        Err(EXISTS)
    } else {
        Err(WRITE)
    }
}

#[cfg(windows)]
pub(crate) fn publish(from: &Path, to: &Path) -> Result<()> {
    safe_root(from.parent().ok_or(ROOT)?, false)?;
    safe_root(to.parent().ok_or(ROOT)?, false)?;
    crate::win::move_new(from, to).map_err(|e| {
        if e.kind() == ErrorKind::AlreadyExists {
            EXISTS
        } else {
            WRITE
        }
    })
}

#[cfg(not(any(windows, target_os = "macos")))]
pub(crate) fn publish(_: &Path, _: &Path) -> Result<()> {
    Err("Installation requires macOS.")
}

fn apply(
    plan: Review,
    agent: &str,
    download: impl Fn(&File) -> Result<Vec<u8>> + Sync,
) -> Result<()> {
    let root = &plan
        .destinations
        .iter()
        .find(|d| d.id == agent && d.blocked.is_none())
        .ok_or(ROOT)?
        .root;
    available(root, &plan.slug)?;
    safe_root(root, true)?;
    let staged = stage(&plan, root, download)?;
    available(root, &plan.slug)?;
    publish(staged.path(), &root.join(&plan.slug))?;
    let _ = staged.keep();
    Ok(())
}

fn stage(
    plan: &Review,
    root: &Path,
    download: impl Fn(&File) -> Result<Vec<u8>> + Sync,
) -> Result<tempfile::TempDir> {
    let mut contents = vec![plan.instructions.as_bytes().to_vec()];
    let start = Instant::now();
    for chunk in plan.files[1..].chunks(4) {
        if start.elapsed() > Duration::from_secs(90) {
            return Err(FETCH);
        }
        std::thread::scope(|scope| -> Result<()> {
            let jobs = chunk
                .iter()
                .map(|file| scope.spawn(|| download(file)))
                .collect::<Vec<_>>();
            for job in jobs {
                contents.push(job.join().map_err(|_| FETCH)??);
            }
            Ok(())
        })?;
    }
    safe_root(root, false)?;
    let stage = tempfile::Builder::new()
        .prefix(".skillmallow-")
        .tempdir_in(root)
        .map_err(|_| WRITE)?;
    for (file, data) in plan.files.iter().zip(contents) {
        if data.len() as u64 != file.size {
            return Err(FETCH);
        }
        let path = stage.path().join(&file.path);
        fs::create_dir_all(path.parent().ok_or(WRITE)?).map_err(|_| WRITE)?;
        let mut output = fs::File::create_new(&path).map_err(|_| WRITE)?;
        output.write_all(&data).map_err(|_| WRITE)?;
        #[cfg(unix)]
        if file.executable {
            use std::os::unix::fs::PermissionsExt;
            output
                .set_permissions(fs::Permissions::from_mode(0o700))
                .map_err(|_| WRITE)?;
        }
    }
    let receipt =
        serde_json::json!({"source":plan.source,"commit":plan.commit,"folder":plan.folder});
    fs::File::create_new(stage.path().join(".skillmallow.json"))
        .and_then(|mut f| f.write_all(receipt.to_string().as_bytes()))
        .map_err(|_| WRITE)?;
    Ok(stage)
}

fn install(plan: Review, agent: &str) -> Result<()> {
    let (repo, rev, folder) = (
        plan.source.clone(),
        plan.commit.clone(),
        plan.folder.clone(),
    );
    apply(plan, agent, |file| raw(&repo, &rev, &folder, file))
}

#[tauri::command]
pub async fn install_skill(
    id: u64,
    agent: String,
    pending: tauri::State<'_, Pending>,
) -> std::result::Result<(), String> {
    let plan = {
        let mut state = pending.0.lock().map_err(|_| EXPIRED)?;
        if state.0 != id {
            return Err(EXPIRED.into());
        }
        state.1.take().ok_or(EXPIRED)?
    };
    tauri::async_runtime::spawn_blocking(move || install(plan, &agent))
        .await
        .map_err(|_| WRITE)?
        .map_err(str::to_owned)
}

#[cfg(test)]
mod tests;
