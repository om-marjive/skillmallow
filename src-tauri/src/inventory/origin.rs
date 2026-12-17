//! Resolve recorded evidence locally. Never fetch a URL or execute a Git hook.
use super::{read_text, Location, MAX_LOCK};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tauri::Url;

#[derive(Serialize)]
pub(super) struct Origin {
    // A physical installation stays identifiable across edits and symlink aliases.
    pub(super) key: String,
    pub(super) url: Option<String>,
    pub(super) evidence: &'static str,
    pub(super) author: Option<String>,
    pub(super) installed_at: Option<String>,
    pub(super) revision: Option<String>,
}

pub(super) fn field<'a>(value: &'a Value, keys: &[&str]) -> Option<&'a str> {
    keys.iter().find_map(|key| {
        let item = value.get(key)?;
        let text = item.as_str().or_else(|| item.get("url")?.as_str())?.trim();
        (!text.is_empty() && text.len() <= 1024 && !text.chars().any(char::is_control))
            .then_some(text)
    })
}

fn repo_slug(name: &str) -> bool {
    let mut parts = name.split('/');
    let valid = |segment: &str| {
        !matches!(segment, "" | "." | "..")
            && segment
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-._".contains(&c))
    };
    parts.next().is_some_and(valid) && parts.next().is_some_and(valid) && parts.next().is_none()
}

fn safe_url(raw: &str, github_short: bool) -> Option<String> {
    let raw = raw.trim();
    if raw.len() > 1024 || raw.contains(['\\', '?', '#']) || raw.chars().any(char::is_whitespace) {
        return None;
    }
    let url = if let Some(remote) = raw.strip_prefix("git@") {
        let (host, path) = remote.split_once(':')?;
        if !matches!(host, "github.com" | "gitlab.com" | "bitbucket.org") {
            return None;
        }
        format!("https://{host}/{path}")
    } else if github_short && repo_slug(raw) {
        format!("https://github.com/{raw}")
    } else {
        raw.strip_prefix("git+").unwrap_or(raw).to_string()
    };
    let mut url = Url::parse(&url).ok()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.host_str().is_none()
    {
        return None;
    }
    let path = url
        .path()
        .trim_end_matches('/')
        .trim_end_matches(".git")
        .to_owned();
    url.set_path(&path);
    Some(url.as_str().trim_end_matches('/').to_owned())
}

fn recorded(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter()
        .find_map(|k| safe_url(field(value, &[k])?, matches!(*k, "repository" | "repo")))
}

fn git_origin(root: &Path) -> Option<String> {
    let git_dir = root.join(".git");
    if !fs::symlink_metadata(&git_dir).ok()?.is_dir() {
        return None;
    }
    let config = read_text(&git_dir.join("config"), 128 * 1024).ok()?;
    let mut origin = false;
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            origin = line.eq_ignore_ascii_case("[remote \"origin\"]");
        } else if origin {
            if let Some((key, value)) = line.split_once('=') {
                if key.trim().eq_ignore_ascii_case("url") {
                    return safe_url(value.trim().trim_matches('"'), false);
                }
            }
        }
    }
    None
}

const URLS: &[&str] = &[
    "sourceUrl",
    "source_url",
    "repository",
    "repo",
    "source",
    "homepage",
];

pub(super) fn lookup(
    dir: &Path,
    loc: Location<'_>,
    front: &Value,
    lock: &BTreeMap<PathBuf, Value>,
) -> Origin {
    let real = dir.canonicalize().unwrap_or_else(|_| dir.to_owned());
    let key = match loc.assignment {
        Some((id, _)) => format!("openbot:{id}"),
        None => format!("folder:{}", real.to_string_lossy()),
    };
    let meta = &front["metadata"];
    let author = field(front, &["author"])
        .or_else(|| field(meta, &["author"]))
        .or_else(|| field(&front["author"], &["name"]))
        .map(str::to_owned);
    let mut result = Origin {
        key: format!("{:x}", Sha256::digest(key.as_bytes())),
        url: None,
        author,
        installed_at: None,
        revision: None,
        evidence: match loc.source {
            "Built-in" => "Bundled with agent",
            "Local" => "OpenBot local library",
            "Marketplace" => "OpenBot marketplace",
            "Workspace" => "OpenBot workspace",
            _ => "No source link recorded",
        },
    };
    if let Some((_, assignment)) = loc.assignment {
        if let Some(link) = recorded(&assignment.extra, URLS) {
            result.url = Some(link);
            result.evidence = "OpenBot assignment";
            return result;
        }
    }
    if let Some(receipt) = read_text(&real.join(".skillmallow.json"), 8192)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
    {
        if let (Some(source), Some(commit)) =
            (receipt["source"].as_str(), receipt["commit"].as_str())
        {
            if crate::marketplace::valid_source(source) && crate::install::revision(commit) {
                result.url = Some(format!("https://github.com/{source}"));
                result.evidence = "SkillMallow receipt";
                result.revision = Some(commit.to_string());
                return result;
            }
        }
    }
    // Scope the user installer lock to its actual shared directory. An unrelated
    // folder with the same name must never inherit this source.
    if let Some(entry) = lock.get(&real) {
        let link =
            recorded(entry, &["sourceUrl", "source_url", "repository", "source"]).or_else(|| {
                if entry["sourceType"] == "github" {
                    safe_url(field(entry, &["source"])?, true)
                } else {
                    None
                }
            });
        if let Some(url) = link {
            result.evidence = "Installer lockfile";
            result.url = Some(url);
            result.installed_at = field(entry, &["installedAt"]).map(str::to_owned);
            result.revision = field(entry, &["gitCommit", "commit", "gitRef"]).map(str::to_owned);
            return result;
        }
    }
    if let Some(url) = git_origin(&real) {
        result.evidence = "Git remote · origin";
        result.url = Some(url);
    } else if let Some(url) = recorded(front, URLS).or_else(|| recorded(meta, URLS)) {
        result.evidence = "Declared in SKILL.md";
        result.url = Some(url);
    }
    result
}

pub(super) fn shared_sources(home: &Path) -> BTreeMap<PathBuf, Value> {
    let Some(lock) = read_text(&home.join(".agents/.skill-lock.json"), MAX_LOCK)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
    else {
        return BTreeMap::new();
    };
    let root = home.join(".agents/skills");
    let mut sources = BTreeMap::new();
    if let Some(entries) = lock.get("skills").and_then(Value::as_object) {
        for (slug, entry) in entries {
            if Path::new(slug)
                .file_name()
                .is_some_and(|s| s == slug.as_str())
            {
                if let Ok(path) = root.join(slug).canonicalize() {
                    sources.insert(path, entry.clone());
                }
            }
        }
    }
    sources
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn remote_formats_and_secrets() {
        assert_eq!(
            safe_url("git@github.com:team/tool.git", false).as_deref(),
            Some("https://github.com/team/tool")
        );
        assert_eq!(
            safe_url("team/tool", true).as_deref(),
            Some("https://github.com/team/tool")
        );
        for url in [
            "file:///tmp/skills",
            "https://t:secret@example.net/",
            "https://example.net/skill?token=abc",
            "javascript:alert(1)",
            "git@unknown.org:team/tool",
            "https://example.net/#token",
        ] {
            assert!(safe_url(url, false).is_none());
        }
    }
}
