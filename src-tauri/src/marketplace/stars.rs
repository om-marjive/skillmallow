// Fetch stars once per public repository, including forks. Only the repository
// names provided by skills.sh are sent to GitHub. No local inventory or token.
use super::Listing;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};

const SEARCH: &str = "https://api.github.com/search/repositories?per_page=100&q=fork%3Atrue";
const MAX_QUERY_BYTES: usize = 1900;
// Leave room for both feeds within GitHub's public search request budget.
const MAX_BATCHES: usize = 4;

#[derive(Deserialize)]
struct Search {
    items: Vec<Repository>,
}

#[derive(Deserialize)]
struct Repository {
    full_name: String,
    stargazers_count: u32,
}

fn queries(rows: &[Listing]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut batches = Vec::new();
    let mut url = SEARCH.to_owned();
    for row in rows {
        let source = row.source.to_ascii_lowercase();
        if !super::valid_source(&source) || !seen.insert(source.clone()) {
            continue;
        }
        let term = format!("+repo%3A{}", source.replace('/', "%2F"));
        if url.len() + term.len() > MAX_QUERY_BYTES {
            batches.push(url);
            if batches.len() == MAX_BATCHES {
                return batches;
            }
            url = SEARCH.to_owned();
        }
        url.push_str(&term);
    }
    if url.len() > SEARCH.len() {
        batches.push(url)
    }
    batches
}

pub(super) fn populate(rows: &mut [Listing], mut fetch: impl FnMut(&str) -> Option<Vec<u8>>) {
    let mut repos = HashMap::new();
    let mut completed = true;
    for url in queries(rows) {
        // Stop on a network error or rate limit. Missing counts stay unknown.
        let Some(response) =
            fetch(&url).and_then(|data| serde_json::from_slice::<Search>(&data).ok())
        else {
            completed = false;
            break;
        };
        for repo in response.items {
            repos.insert(repo.full_name.to_ascii_lowercase(), repo);
        }
    }
    // Search can omit a public repository. Only try a small number of direct
    // lookups after a successful search, never retry a failed batch in a loop.
    if completed && !repos.is_empty() {
        let mut missing = HashSet::new();
        for row in rows.iter() {
            let source = row.source.to_ascii_lowercase();
            if !super::valid_source(&source)
                || repos.contains_key(&source)
                || !missing.insert(source.clone())
            {
                continue;
            }
            let url = format!("https://api.github.com/repos/{source}");
            if let Some(repo) =
                fetch(&url).and_then(|data| serde_json::from_slice::<Repository>(&data).ok())
            {
                if repo.full_name.eq_ignore_ascii_case(&source) {
                    repos.insert(source, repo);
                }
            }
            if missing.len() == 3 {
                break;
            }
        }
    }
    for row in rows {
        let repo = repos.get(&row.source.to_ascii_lowercase());
        row.stars = repo.map(|r| r.stargazers_count.into());
        // Use GitHub's casing for HTTPS clone links, never a different owner.
        if let Some(repo) = repo {
            row.source.clone_from(&repo.full_name);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(source: &str) -> Listing {
        Listing {
            rank: 1,
            source: source.to_owned(),
            slug: "sample".into(),
            installs: 32,
            stars: None,
        }
    }

    #[test]
    fn one_lookup_per_repo_matches_by_name_and_preserves_zero() {
        let mut rows = [
            row("Org/A"),
            row("org/b"),
            row("org/a"),
            row("other/missing"),
        ];
        let mut calls = 0;
        populate(&mut rows, |url| {
            if url == "https://api.github.com/repos/other/missing" {
                return None;
            }
            calls += 1;
            assert_eq!(
                url,
                format!("{SEARCH}+repo%3Aorg%2Fa+repo%3Aorg%2Fb+repo%3Aother%2Fmissing")
            );
            Some(br#"{"items":[{"full_name":"ORG/b","stargazers_count":0},{"full_name":"org/A","stargazers_count":45}]}"#.to_vec())
        });
        assert_eq!(calls, 1);
        assert_eq!(rows[0].source, "org/A");
        assert_eq!(rows[2].source, "org/A");
        assert_eq!(rows[3].source, "other/missing");
        assert_eq!(rows.map(|r| r.stars), [Some(45), Some(0), Some(45), None]);
    }

    #[test]
    fn direct_lookup_handles_search_omissions_and_checks_repo_identity() {
        let mut rows = [row("org/first"), row("org/second"), row("org/third")];
        populate(&mut rows, |url| {
            Some(match url {
                "https://api.github.com/repos/org/second" => {
                    br#"{"full_name":"ORG/Second","stargazers_count":59}"#.to_vec()
                }
                "https://api.github.com/repos/org/third" => {
                    br#"{"full_name":"someone/else","stargazers_count":60}"#.to_vec()
                }
                _ => br#"{"items":[{"full_name":"org/first","stargazers_count":1}]}"#.to_vec(),
            })
        });
        assert_eq!(rows[1].source, "ORG/Second");
        assert_eq!(rows[2].source, "org/third");
        assert_eq!(rows.map(|r| r.stars), [Some(1), Some(59), None]);
    }

    #[test]
    fn bounded_queries_skip_invalid_repos_and_stop_on_rate_limit() {
        let mut rows = vec![row("a/b&q=malformed")];
        rows.extend((0..600).map(|i| row(&format!("team/a-long-repo-name-{i}"))));
        let batches = queries(&rows);
        assert_eq!(batches.len(), MAX_BATCHES);
        assert!(batches
            .iter()
            .all(|u| u.len() <= MAX_QUERY_BYTES && !u.contains("malformed")));
        let mut calls = 0;
        populate(&mut rows, |_| {
            calls += 1;
            if calls == 1 {
                Some(
                    br#"{"items":[{"full_name":"team/a-long-repo-name-0","stargazers_count":13}]}"#
                        .to_vec(),
                )
            } else {
                None
            }
        });
        assert_eq!(calls, 2);
        assert_eq!(rows[1].stars, Some(13));
        assert_eq!(rows.last().unwrap().stars, None);
    }
}
