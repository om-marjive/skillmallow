//! Explicit public GitHub searches. Pasted links supply only an owner and repo.
//! The only request on expansion is a Git tree, never the blobs it references.
use super::{apps::application, request, valid_source};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

const API: &str = "https://api.github.com";
const INVALID: &str = "Enter a project name, owner/repo or a GitHub repository link.";
const OFFLINE: &str = "Couldn’t reach GitHub. Check your connection and try again.";
const LIMITED: &str = "GitHub has limited requests. Try again later or browse the saved rankings.";
const UNAVAILABLE: &str = "Couldn’t read the GitHub response. Try again later.";
const MISSING: &str = "Public repository not found. Check the owner and repository name.";

enum Query<'a> {
    Repo(&'a str),
    Name(&'a str),
}

fn parse(input: &str) -> Result<Query<'_>, &'static str> {
    let input = input.trim();
    if input.is_empty() || input.len() > 2048 || input.chars().any(char::is_control) {
        return Err(INVALID);
    }
    let lower = input.to_ascii_lowercase();
    let prefix = [
        "https://github.com/",
        "https://www.github.com/",
        "http://github.com/",
        "github.com/",
        "www.github.com/",
        "git@github.com:",
        "ssh://git@github.com/",
    ]
    .into_iter()
    .find(|prefix| lower.starts_with(prefix));
    let mut source = if let Some(prefix) = prefix {
        let path = input[prefix.len()..]
            .split(['?', '#'])
            .next()
            .unwrap_or_default()
            .trim_end_matches('/');
        let mut parts = path.split('/');
        let owner = parts.next().ok_or(INVALID)?;
        let repo = parts.next().ok_or(INVALID)?;
        if let Some(section) = parts.next() {
            if !matches!(
                section,
                "tree" | "blob" | "releases" | "issues" | "pull" | "commit"
            ) {
                return Err(INVALID);
            }
        }
        &path[..owner.len() + 1 + repo.len()]
    } else if input.contains('/') {
        input.trim_end_matches('/')
    } else {
        if input.len() > 160
            || !input.chars().any(char::is_alphanumeric)
            || !input
                .chars()
                .all(|c| c.is_alphanumeric() || " ._-+#".contains(c))
        {
            return Err(INVALID);
        }
        return Ok(Query::Name(input));
    };
    if source.to_ascii_lowercase().ends_with(".git") {
        source = &source[..source.len() - 4];
    }
    if !valid_source(source) {
        return Err(INVALID);
    }
    Ok(Query::Repo(source))
}

pub(crate) fn get<T: DeserializeOwned>(path: &str) -> Result<T, &'static str> {
    let (code, data) = request(&format!("{API}{path}"), "14").map_err(|err| {
        if err == super::INVALID {
            "GitHub returned too much data to display."
        } else {
            OFFLINE
        }
    })?;
    match code {
        200 => serde_json::from_slice(&data).map_err(|_| UNAVAILABLE),
        403 | 429 => Err(LIMITED),
        404 => Err(MISSING),
        301 | 302 | 307 | 308 => Err("This repository moved. Paste its current GitHub link."),
        422 => Err(INVALID),
        _ => Err(UNAVAILABLE),
    }
}

#[derive(Deserialize, Serialize, Debug)]
pub struct Repo {
    #[serde(rename(deserialize = "full_name"))]
    source: String,
    description: Option<String>,
    #[serde(rename(deserialize = "stargazers_count"))]
    stars: u64,
    #[serde(default, skip_serializing)]
    topics: Vec<String>,
    #[serde(skip_deserializing)]
    suggested: bool,
}

impl Repo {
    fn named(&self, name: &str) -> bool {
        self.source
            .rsplit('/')
            .next()
            .is_some_and(|repo| repo.eq_ignore_ascii_case(name))
    }

    fn prepare(&mut self) {
        self.description = self
            .description
            .take()
            .map(|s| s.chars().take(360).collect());
    }

    fn likely_match(&self, apps: bool) -> bool {
        let description = self.description.as_deref().unwrap_or_default();
        let text = format!("{} {} {}", self.source, description, self.topics.join(" "));
        if apps {
            return application(&self.source, &text);
        }
        text.split(|c: char| !c.is_alphanumeric())
            .any(|word| word.eq_ignore_ascii_case("skill") || word.eq_ignore_ascii_case("skills"))
    }
}

#[derive(Deserialize)]
struct Search {
    items: Vec<Repo>,
}

fn by_name(name: &str, readme: bool) -> Result<Vec<Repo>, &'static str> {
    let scope = if readme {
        "\"SKILL.md\" in:name,description,readme"
    } else {
        "in:name,description"
    };
    let query = format!("{name} {scope} archived:false");
    let q = utf8_percent_encode(&query, NON_ALPHANUMERIC);
    let result: Search = get(&format!("/search/repositories?per_page=50&q={q}"))?;
    Ok(result.items)
}

// Keep exact names and unclassified projects discoverable. The category is
// inferred from public metadata and is never a gate for direct lookups.
fn organize(mut repos: Vec<Repo>, name: &str, apps: bool) -> Vec<Repo> {
    let mut seen = HashSet::new();
    repos.retain(|r| valid_source(&r.source) && seen.insert(r.source.to_ascii_lowercase()));
    for repo in &mut repos {
        repo.prepare();
        repo.suggested = repo.likely_match(apps);
    }
    // Sparse descriptions are common. Keep the most-starred exact match
    // visible when no exact name has a category signal.
    if !repos.iter().any(|r| r.suggested && r.named(name)) {
        if let Some(hit) = repos
            .iter_mut()
            .filter(|r| r.named(name))
            .max_by_key(|r| r.stars)
        {
            hit.suggested = true;
        }
    }
    repos.sort_by_key(|r| (!r.suggested, !r.named(name), std::cmp::Reverse(r.stars)));
    repos
}

fn search(input: &str, apps: bool) -> Result<Vec<Repo>, &'static str> {
    match parse(input)? {
        Query::Repo(source) => {
            let mut repo: Repo = get(&format!("/repos/{source}"))?;
            if !repo.source.eq_ignore_ascii_case(source) {
                return Err(UNAVAILABLE);
            }
            repo.prepare();
            repo.suggested = true;
            Ok(vec![repo])
        }
        Query::Name(name) => {
            let mut repos = by_name(name, false)?;
            // Individual skills in a collection may only be named in its README.
            if !apps && !repos.iter().any(|r| r.likely_match(false)) {
                match by_name(name, true) {
                    Ok(extra) => repos.extend(extra),
                    Err(e) if repos.is_empty() => return Err(e),
                    Err(_) => {}
                }
            }
            Ok(organize(repos, name, apps))
        }
    }
}

#[tauri::command]
pub async fn search_github(query: String, apps: bool) -> Result<Vec<Repo>, String> {
    tauri::async_runtime::spawn_blocking(move || search(&query, apps))
        .await
        .map_err(|_| UNAVAILABLE.to_owned())?
        .map_err(str::to_owned)
}

#[derive(Deserialize)]
struct Tree {
    tree: Vec<Entry>,
    truncated: bool,
}
#[derive(Deserialize)]
struct Entry {
    path: String,
    #[serde(rename = "type")]
    kind: String,
}
#[derive(Serialize)]
pub struct Skills {
    names: Vec<String>,
    truncated: bool,
}

fn folders(tree: Tree, source: &str) -> Skills {
    let mut names = BTreeMap::new();
    let root = source.rsplit('/').next().unwrap_or_default();
    for entry in tree.tree {
        let mut parts = entry.path.rsplit('/');
        if entry.kind != "blob" || parts.next() != Some("SKILL.md") {
            continue;
        }
        let name = parts.next().unwrap_or(root);
        if name.is_empty() || name.len() > 160 || name.chars().any(char::is_control) {
            continue;
        }
        names
            .entry(name.to_lowercase())
            .or_insert_with(|| name.to_owned());
    }
    Skills {
        truncated: tree.truncated || names.len() > 1000,
        names: names.into_values().take(1000).collect(),
    }
}

fn skills(source: &str) -> Result<Skills, &'static str> {
    if !valid_source(source) {
        return Err(INVALID);
    }
    let tree = get(&format!("/repos/{source}/git/trees/HEAD?recursive=1"))?;
    Ok(folders(tree, source))
}

#[tauri::command]
pub async fn github_skills(source: String) -> Result<Skills, String> {
    tauri::async_runtime::spawn_blocking(move || skills(&source))
        .await
        .map_err(|_| UNAVAILABLE.to_owned())?
        .map_err(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_and_clone_variants_are_direct_lookups() {
        for q in [
            " affaan-m/ECC ",
            "https://github.com/affaan-m/ECC/",
            "https://github.com/affaan-m/ECC.git",
            "github.com/affaan-m/ECC.GIT",
            "git@github.com:affaan-m/ECC.git",
            "https://GitHub.com/affaan-m/ECC?tab=readme-ov-file#skills",
            "https://github.com/affaan-m/ECC/tree/main/skills/demo?unused=1",
        ] {
            assert!(matches!(parse(q), Ok(Query::Repo("affaan-m/ECC"))), "{q}");
        }
        for q in ["ecc", "photo editor", "rust-analyzer", "C++", "笔记"] {
            assert!(matches!(parse(q), Ok(Query::Name(n)) if n == q));
        }
    }

    #[test]
    fn invalid_links_and_query_operators_never_get_sent() {
        for q in [
            " ",
            "../repo",
            "https://github.com/owner",
            "https://gitlab.com/org/demo",
            "https://github.com.evil.com/org/demo",
            "http://127.0.0.1/a/b",
            "https://token@github.com/org/demo",
            "org/.git",
            "org/..",
            "org/a/b",
            "https://github.com/abc/%2e%2e",
            "file:///path",
            "bad\ninput",
            "foo org:secret",
            "a&sort=stars",
            "owner/name?x",
            "org/a;id",
        ] {
            assert!(parse(q).is_err(), "{q}");
        }
        assert!(parse(&"x".repeat(161)).is_err());
        assert!(skills("org/../repo").is_err());
    }

    #[test]
    fn name_results_prioritize_category_deduplicate_and_preserve_github_casing() {
        let data = r#"{"items":[
          {"full_name":"a/ECC","description":"AI skills for agents","stargazers_count":3},
          {"full_name":"A/ecc","description":"duplicate","stargazers_count":12},
          {"full_name":"b/ECC-extended","topics":["agent-skills"],"stargazers_count":99},
          {"full_name":"c/ECC","description":"Desktop editor","stargazers_count":50},
          {"full_name":"org/unknown","description":null,"stargazers_count":0},
          {"full_name":"bad/name?x","description":"skill","stargazers_count":1}
        ]}"#;
        let repos = || serde_json::from_str::<Search>(data).unwrap().items;
        let results = organize(repos(), "ecc", false);
        assert_eq!(results.len(), 4);
        assert_eq!(results[0].source, "a/ECC");
        assert_eq!(results[1].source, "b/ECC-extended");
        assert!(!results[2].suggested);
        let apps = organize(repos(), "ecc", true);
        assert_eq!(apps[0].source, "c/ECC");
        let value = serde_json::to_value(&apps[0]).unwrap();
        assert_eq!(value["source"], "c/ECC");
        assert_eq!(value["stars"], 50);
        assert!(value.get("topics").is_none());
        let sparse = organize(repos(), "unknown", true);
        assert_eq!(sparse[0].source, "org/unknown");
        assert!(sparse[0].suggested);
    }

    #[test]
    fn lists_only_skill_folders_and_reports_incomplete_trees() {
        let tree = serde_json::from_str(
            r#"{"truncated":true,"tree":[
          {"path":"SKILL.md","type":"blob"},
          {"path":"skills/review/SKILL.md","type":"blob"},
          {"path":".agents/skills/Review/SKILL.md","type":"blob"},
          {"path":"foo/SKILL.md","type":"tree"},
          {"path":"skills/demo/README.md","type":"blob"}
        ]}"#,
        )
        .unwrap();
        let result = folders(tree, "org/ECC");
        assert_eq!(result.names, ["ECC", "review"]);
        assert!(result.truncated);
    }

    #[test]
    #[ignore = "Queries public GitHub repositories and ECC's skill folder names"]
    fn live_github_search() {
        for (q, apps, expected) in [
            ("ecc", false, "affaan-m/ecc"),
            ("https://github.com/affaan-m/ecc", false, "affaan-m/ecc"),
            ("zed", true, "zed-industries/zed"),
            (
                "https://github.com/zed-industries/zed.git",
                true,
                "zed-industries/zed",
            ),
        ] {
            let repos = search(q, apps).unwrap();
            let hit = repos
                .iter()
                .position(|r| r.source.eq_ignore_ascii_case(expected))
                .unwrap();
            println!(
                "{q}: {} repos, {} at #{}",
                repos.len(),
                repos[hit].source,
                hit + 1
            );
            assert_eq!(hit, 0);
        }
        let result = skills("affaan-m/ECC").unwrap();
        println!(
            "ECC: {} skill names, truncated={}",
            result.names.len(),
            result.truncated
        );
        assert!(!result.names.is_empty());
    }
}
