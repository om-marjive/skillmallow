// Repository star snapshots complement the daily skills.sh install feed.
// Only public repository names are used to request additional skill names.
use super::{download, parse, valid_source, Listing, Ranking};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const CATALOG: &str = "https://www.skillleaderboard.com/api/catalog";
const MEMBERS: &str = "https://www.skillleaderboard.com/api/v1/skills?limit=100&q=";
const UNAVAILABLE: &str = "Couldn’t load The Skill Leaderboard. Try refreshing later.";
const NO_NAMES: &str = "Skill names are unavailable. You can still copy this repository.";

#[derive(Deserialize)]
struct Snapshot {
    metrics: Metrics,
    catalog: Vec<Entry>,
}
#[derive(Deserialize)]
struct Metrics {
    #[serde(rename = "snapshotDate")]
    date: String,
}
#[derive(Deserialize)]
struct Entry {
    repo: String,
    stars: u64,
    #[serde(rename = "stars30d")]
    gained: Option<i64>,
    #[serde(default, rename = "estimatedGrowthPeriods")]
    estimates: Vec<u32>,
    tagline: Option<String>,
}
#[derive(Serialize)]
pub struct Repo {
    source: String,
    stars: u64,
    gain: Option<i64>,
    estimated: bool,
    description: String,
}
#[derive(Serialize)]
pub struct Board {
    repos: Vec<Repo>,
    date: String,
    rows: Vec<Listing>,
}

fn decode(data: &[u8]) -> Result<Board, &'static str> {
    let snapshot: Snapshot = serde_json::from_slice(data).map_err(|_| UNAVAILABLE)?;
    let mut seen = HashSet::new();
    let repos: Vec<_> = snapshot
        .catalog
        .into_iter()
        .filter(|e| valid_source(&e.repo) && seen.insert(e.repo.to_ascii_lowercase()))
        .take(3000)
        .map(|e| Repo {
            source: e.repo,
            stars: e.stars,
            gain: e.gained,
            estimated: e.estimates.contains(&30),
            description: e.tagline.unwrap_or_default().chars().take(200).collect(),
        })
        .collect();
    if repos.is_empty() {
        return Err(UNAVAILABLE);
    }
    Ok(Board {
        repos,
        date: snapshot.metrics.date,
        rows: Vec::new(),
    })
}

fn fetch() -> Result<Board, &'static str> {
    let mut board = decode(&download(CATALOG, "15").map_err(|_| UNAVAILABLE)?)?;
    // Install counts are optional. A skills.sh outage must not suppress star data.
    let view = Ranking::AllTime;
    board.rows = download(view.url(), "10")
        .ok()
        .and_then(|data| parse(std::str::from_utf8(&data).ok()?, view).ok())
        .unwrap_or_default();
    Ok(board)
}

#[tauri::command]
pub async fn marketplace_catalog() -> Result<Board, String> {
    tauri::async_runtime::spawn_blocking(fetch)
        .await
        .map_err(|_| UNAVAILABLE.to_owned())?
        .map_err(str::to_owned)
}

#[derive(Deserialize)]
struct Members {
    data: Vec<Member>,
}
#[derive(Deserialize)]
struct Member {
    repo: String,
    name: String,
}

fn names(source: &str, data: &[u8]) -> Result<Vec<String>, &'static str> {
    let members: Members = serde_json::from_slice(data).map_err(|_| NO_NAMES)?;
    let mut seen = HashSet::new();
    let names: Vec<_> = members
        .data
        .into_iter()
        .take(100)
        .filter(|m| m.repo.eq_ignore_ascii_case(source))
        .map(|m| m.name)
        .filter(|n| {
            !n.trim().is_empty()
                && n.len() <= 160
                && !n.chars().any(char::is_control)
                && seen.insert(n.clone())
        })
        .collect();
    if names.is_empty() {
        return Err(NO_NAMES);
    }
    Ok(names)
}

#[tauri::command]
pub async fn marketplace_members(source: String) -> Result<Vec<String>, String> {
    if !valid_source(&source) {
        return Err(NO_NAMES.into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("{MEMBERS}{}", source.replace('/', "%2F"));
        names(&source, &download(&url, "8").map_err(|_| NO_NAMES)?)
    })
    .await
    .map_err(|_| NO_NAMES.to_owned())?
    .map_err(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_star_windows_and_drops_invalid_or_duplicate_repositories() {
        let board = decode(
            br#"{"metrics":{"snapshotDate":"2026-12-17"},"catalog":[
            {"repo":"Org/App","stars":51,"stars30d":11,"estimatedGrowthPeriods":[30]},
            {"repo":"org/app","stars":100},{"repo":"bad/a?x","stars":500},
            {"repo":"other/repo","stars":600,"stars30d":null}
        ]}"#,
        )
        .unwrap();
        assert_eq!(board.repos.len(), 2);
        assert_eq!(board.repos[0].gain, Some(11));
        assert!(board.repos[0].estimated);
        assert_eq!(board.repos[1].gain, None);
        assert!(decode(b"{}").is_err());
    }
    #[test]
    fn member_search_matches_only_the_selected_repository() {
        let data=br#"{"data":[{"repo":"org/app","name":"one"},{"repo":"org/app-2","name":"two"},{"repo":"ORG/app","name":"one"}]}"#;
        assert_eq!(names("Org/App", data).unwrap(), ["one"]);
        assert!(names("other/app", data).is_err());
    }
    #[test]
    #[ignore = "Reads the public catalog and skills.sh"]
    fn live_catalog() {
        let board = fetch().unwrap();
        assert!(board.repos.len() >= 30);
        let monthly = board
            .repos
            .iter()
            .filter(|r| r.gain.is_some_and(|n| n > 0))
            .count();
        assert!(monthly > 0);
        println!(
            "{} repos, {} monthly gainers, {} install rows, snapshot {}",
            board.repos.len(),
            monthly,
            board.rows.len(),
            board.date
        );
    }
}
