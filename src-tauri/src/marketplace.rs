//! Read public rankings and repository metadata without executing remote code.
pub mod apps;
pub mod catalog;
pub mod github;
mod stars;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    io::Read,
    process::{Command, Stdio},
};

const MAX_BYTES: u64 = 4 * 1024 * 1024;
const UNAVAILABLE: &str = "Couldn’t reach skills.sh. Check your connection and try again.";
const INVALID: &str = "Couldn’t read the skills.sh rankings. Please try again later.";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Ranking {
    Trending,
    AllTime,
}

impl Ranking {
    fn url(self) -> &'static str {
        match self {
            Self::Trending => "https://www.skills.sh/trending",
            Self::AllTime => "https://www.skills.sh/",
        }
    }
}

#[derive(Serialize, Debug)]
pub struct Listing {
    rank: usize,
    source: String,
    slug: String,
    installs: u64,
    stars: Option<u64>,
}

pub(crate) fn valid_source(source: &str) -> bool {
    let Some((owner, repo)) = source.split_once('/') else {
        return false;
    };
    (1..=39).contains(&owner.len())
        && !owner.starts_with('-')
        && !owner.ends_with('-')
        && owner
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        && (1..=100).contains(&repo.len())
        && !matches!(repo, "." | "..")
        && repo
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

// Accept only a GitHub owner/repo. Never pass a feed-supplied URL to the shell.
fn repo_command(source: &str) -> Result<Command, &'static str> {
    let invalid = "Invalid GitHub repository.";
    if !valid_source(source) {
        return Err(invalid);
    }
    let name = if source.to_ascii_lowercase().ends_with(".git") {
        &source[..source.len() - 4]
    } else {
        source
    };
    if !valid_source(name) {
        return Err(invalid);
    }
    #[cfg(windows)]
    let mut command = crate::win::system("explorer.exe");
    #[cfg(not(windows))]
    let mut command = Command::new("/usr/bin/open");
    command.arg(format!("https://github.com/{name}"));
    Ok(command)
}

#[tauri::command]
pub async fn open_repo(source: String) -> Result<(), String> {
    let mut command = repo_command(&source)?;
    #[cfg(windows)]
    {
        return command
            .spawn()
            .map(|_| ())
            .map_err(|_| "Couldn’t open GitHub.".into());
    }
    #[cfg(not(windows))]
    {
        let output = tauri::async_runtime::spawn_blocking(move || command.output()).await;
        if matches!(output, Ok(Ok(out)) if out.status.success()) {
            Ok(())
        } else {
            Err("Couldn’t open GitHub in the default browser.".into())
        }
    }
}

fn listing(row: &Value, rank: usize) -> Option<Listing> {
    let source = row.get("source")?.as_str()?;
    let slug = row.get("skillId")?.as_str()?;
    let installs = row.get("installs")?.as_u64()?;
    if !valid_source(source)
        || slug.len() > 128
        || !slug.as_bytes().first()?.is_ascii_alphanumeric()
        || !slug
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        || installs > 9_007_199_254_740_991
    {
        return None;
    }
    Some(Listing {
        rank,
        source: source.to_owned(),
        slug: slug.to_owned(),
        installs,
        stars: None,
    })
}

#[derive(Deserialize)]
struct Leaderboard {
    view: Ranking,
    #[serde(rename = "initialSkills")]
    skills: Vec<Value>,
}

fn parse(page: &str, ranking: Ranking) -> Result<Vec<Listing>, &'static str> {
    // The server-rendered page embeds the ranked rows in JSON string chunks.
    // Decode and join them, including when a row spans multiple chunks.
    let mut payload = String::new();
    for chunk in page.split("self.__next_f.push(").skip(1) {
        let mut decoder = serde_json::Deserializer::from_str(chunk);
        if let Ok((1, text)) = <(u8, String)>::deserialize(&mut decoder) {
            payload.push_str(&text);
        }
    }
    for (pos, _) in payload.match_indices("\"initialSkills\"").take(8) {
        let Some(start) = payload[..pos].rfind('{') else {
            continue;
        };
        let mut decoder = serde_json::Deserializer::from_str(&payload[start..]);
        let Ok(board) = Leaderboard::deserialize(&mut decoder) else {
            continue;
        };
        if board.view != ranking {
            continue;
        }
        let mut seen = HashSet::new();
        let results: Vec<_> = board
            .skills
            .iter()
            .take(1000)
            .enumerate()
            .filter_map(|(i, row)| listing(row, i + 1))
            .filter(|entry| seen.insert((entry.source.to_ascii_lowercase(), entry.slug.clone())))
            .collect();
        if !results.is_empty() {
            return Ok(results);
        }
    }
    Err(INVALID)
}

// Callers build URLs on fixed hosts. Never follow redirects or read curl config.
fn download(url: &str, timeout: &str) -> Result<Vec<u8>, &'static str> {
    match request(url, timeout)? {
        (200, data) => Ok(data),
        _ => Err(UNAVAILABLE),
    }
}

pub(crate) fn request(url: &str, timeout: &str) -> Result<(u16, Vec<u8>), &'static str> {
    let mut child = crate::curl()
        .args([
            "--disable",
            "--globoff",
            "--write-out",
            "%{http_code}",
            "--silent",
            #[cfg(not(windows))]
            "--compressed",
            "--proto",
            "=https",
            "--connect-timeout",
            "5",
            "--max-time",
            timeout,
            "--user-agent",
            "SkillMallow-Marketplace",
            "--url",
            url,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| UNAVAILABLE)?;
    let mut data = Vec::new();
    let read = child
        .stdout
        .take()
        .ok_or(UNAVAILABLE)?
        .take(MAX_BYTES + 3 + 1)
        .read_to_end(&mut data);
    let status = child.wait().map_err(|_| UNAVAILABLE)?;
    if data.len() as u64 > MAX_BYTES + 3 {
        return Err(INVALID);
    }
    if !status.success() || read.is_err() || data.len() < 3 {
        return Err(UNAVAILABLE);
    }
    let end = data.len() - 3;
    let code = std::str::from_utf8(&data[end..])
        .ok()
        .and_then(|s| s.parse().ok())
        .ok_or(INVALID)?;
    data.truncate(end);
    Ok((code, data))
}

fn fetch(ranking: Ranking) -> Result<Vec<Listing>, &'static str> {
    let data = download(ranking.url(), "15")?;
    let mut rows = parse(std::str::from_utf8(&data).map_err(|_| INVALID)?, ranking)?;
    stars::populate(&mut rows, |url| download(url, "8").ok());
    Ok(rows)
}

#[tauri::command]
pub async fn marketplace(ranking: Ranking) -> Result<Vec<Listing>, String> {
    tauri::async_runtime::spawn_blocking(move || fetch(ranking))
        .await
        .map_err(|_| UNAVAILABLE.to_owned())?
        .map_err(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn page(rows: Value) -> String {
        let props = json!({"initialSkills":rows,"totalSkills":1200,"view":"trending"}).to_string();
        let (a, b) = props.split_at(props.len() / 2);
        [a, b]
            .map(|s| format!("<script>self.__next_f.push({})</script>", json!([1, s])))
            .join("")
    }

    #[test]
    fn opens_only_the_github_project_page_as_one_argument() {
        use std::ffi::OsStr;
        for source in ["Nutlope/hallmark", "Nutlope/hallmark.GIT"] {
            let command = repo_command(source).unwrap();
            #[cfg(windows)]
            assert!(std::path::Path::new(command.get_program()).ends_with("explorer.exe"));
            #[cfg(not(windows))]
            assert_eq!(command.get_program(), OsStr::new("/usr/bin/open"));
            assert_eq!(
                command.get_args().collect::<Vec<_>>(),
                [OsStr::new("https://github.com/Nutlope/hallmark")]
            );
        }
        for invalid in [
            "file:///tmp/a",
            "https://github.com/org/repo",
            "org/repo/tree",
            "org/.git",
            "org/..git",
            "org/...git",
            "org/..",
            "org/repo#readme",
            "org/repo?url=bad",
            "org/%2f",
            "-a/browser",
            "org/name\n",
        ] {
            assert!(repo_command(invalid).is_err(), "{invalid}");
        }
    }

    #[test]
    fn preserves_ranking_and_separate_skills_from_one_repo() {
        let body = page(json!([
            {"source":"org/project","skillId":"review","installs":2700},
            {"source":"org/project","skillId":"check","installs":125,"isOfficial":true},
            {"source":"Org/Project","skillId":"review","installs":101},
            {"source":"example.org","skillId":"other","installs":80},
            {"source":"different/project","skillId":"review","installs":2}
        ]));
        let rows = parse(&body, Ranking::Trending).unwrap();
        assert_eq!(rows.iter().map(|r| r.rank).collect::<Vec<_>>(), [1, 2, 5]);
        assert_eq!(rows[0].installs, 2700);
        assert_eq!(rows[1].slug, "check");
        assert_eq!(rows[2].source, "different/project");
        assert!(parse(&body, Ranking::AllTime).is_err());
    }

    #[test]
    fn malformed_or_untrusted_data_cannot_become_links_or_commands() {
        for source in [
            "",
            "a/b/c",
            "example.org",
            "bad;/repo",
            "a/b?x",
            "a/..",
            "https://example.org/repo",
            "a/b\n",
            "-a/b",
            "a/$(cmd)",
        ] {
            assert!(!valid_source(source));
        }
        for slug in ["", "a/b", "--yes", "a b", "x;cmd", "$(cmd)", "a\n", "a&b"] {
            assert!(listing(&json!({"source":"a/b","skillId":slug,"installs":3}), 1).is_none());
        }
        assert!(listing(&json!({"source":"a/b","skillId":"ok","installs":-1}), 1).is_none());
        assert!(parse(&page(json!([])), Ranking::Trending).is_err());
        assert!(parse("<html>Unavailable</html>", Ranking::Trending).is_err());
        assert!(serde_json::from_str::<Ranking>(r#""https://example.org""#).is_err());
    }

    #[test]
    #[ignore = "Requests both public leaderboard pages and GitHub repository stars"]
    fn live_marketplace() {
        for view in [Ranking::Trending, Ranking::AllTime] {
            let results = fetch(view).unwrap();
            let known = results.iter().filter(|row| row.stars.is_some()).count();
            let top = results.iter().max_by_key(|row| row.stars).unwrap();
            assert!(known > 0);
            println!(
                "{view:?}: {known}/{} skills with stars, top repo {} with {} stars",
                results.len(),
                top.source,
                top.stars.unwrap()
            );
        }
    }
}
