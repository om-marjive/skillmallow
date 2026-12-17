// Browse public application projects. No code, releases or assets are fetched.
use super::{download, valid_source};
use dom_query::Document;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const UNAVAILABLE: &str = "Couldn’t load the app ranking. Try refreshing later.";
const SEARCH: &str =
    "https://api.github.com/search/repositories?sort=stars&order=desc&per_page=100&q=";
const QUERIES: [&str; 3] = [
    "app+OR+application+OR+desktop+OR+client+OR+player+OR+browser",
    "editor+OR+manager+OR+launcher+OR+downloader+OR+terminal+OR+workspace",
    "alternative+OR+self-hosted+OR+messenger+OR+reader+OR+recorder+OR+calendar",
];
const PAGES: [&str; 3] = [
    "https://osstoday.dev/",
    "https://osstoday.dev/language/swift",
    "https://osstoday.dev/language/kotlin",
];

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Period {
    Global,
    Monthly,
    Daily,
}

#[derive(Serialize, Debug)]
pub struct App {
    source: String,
    description: String,
    stars: u64,
    gain: Option<u64>,
    estimated: bool,
}
#[derive(Deserialize)]
struct Search {
    items: Vec<Project>,
}
#[derive(Deserialize)]
struct Project {
    full_name: String,
    description: Option<String>,
    stargazers_count: u64,
    fork: bool,
    archived: bool,
}

// GitHub indexes projects, not a distinct type called "app". Apply the same
// description filter to every category and window, including CLI and mobile.
pub(super) fn application(source: &str, description: &str) -> bool {
    let name = source.rsplit('/').next().unwrap_or("").to_ascii_lowercase();
    let desc = description.to_ascii_lowercase();
    if name.starts_with("awesome")
        || name.ends_with("-skill")
        || name.ends_with("-skills")
        || matches!(name.as_str(), "skills" | "plugins" | "app-ideas")
        || [
            "framework",
            "library",
            " sdk",
            "boilerplate",
            "component kit",
            "tutorial",
            "curated ",
            "list of ",
            "collection of ",
            "sample app",
            "starter kit",
            "app template",
            "cheat sheet",
            "interview",
            "build apps",
            "build beautiful apps",
            "build cross-platform",
            "build smaller",
            "deliver web apps",
            "http client",
            "app ideas",
            "agent skills",
            "skill bundle",
            " skill for ",
            "applications with",
            "application development",
            "toolkit for",
            "app development",
            "from app behavior",
            "rewrite your app",
            "for building",
            "build your own",
            "a platform to build",
            "app generator",
            "app starter",
            "app boilerplate",
            "apps with",
            "browser infrastructure",
            "an api for",
            "reference implementation",
            "system prompts",
        ]
        .iter()
        .any(|term| desc.contains(term))
    {
        return false;
    }
    let words = format!("{name} {desc}");
    words.split(|c: char| !c.is_alphanumeric()).any(|word| {
        matches!(
            word,
            "app"
                | "application"
                | "desktop"
                | "client"
                | "player"
                | "browser"
                | "editor"
                | "messenger"
                | "manager"
                | "launcher"
                | "downloader"
                | "reader"
                | "workspace"
                | "terminal"
                | "ide"
                | "calendar"
                | "tracker"
                | "converter"
                | "recorder"
                | "viewer"
                | "uninstaller"
                | "workbench"
                | "chatbot"
                | "macos"
                | "android"
                | "ios"
                | "gui"
                | "cli"
                | "utility"
                | "dashboard"
                | "game"
                | "assistant"
                | "notebook"
        )
    }) || [
        "self-hosted",
        "alternative to",
        "computer or phone",
        "open source alternative",
        "management system",
        "open-source alternative",
        "design tool",
        "web ui",
        "web interface",
        "手机",
        "桌面",
        "客户端",
        "管理器",
    ]
    .iter()
    .any(|term| desc.contains(term))
}

fn global(data: &[u8]) -> Vec<App> {
    let Ok(search) = serde_json::from_slice::<Search>(data) else {
        return vec![];
    };
    search
        .items
        .into_iter()
        .filter_map(|p| {
            let description = p.description?;
            if p.archived
                || p.fork
                || !valid_source(&p.full_name)
                || !application(&p.full_name, &description)
            {
                return None;
            }
            Some(App {
                source: p.full_name,
                description: description.chars().take(360).collect(),
                stars: p.stargazers_count,
                gain: None,
                estimated: false,
            })
        })
        .collect()
}

// OSS Today displays rounded values such as 6.2k. Preserve that uncertainty.
fn count(text: &str) -> Option<(u64, bool)> {
    let cleaned = text
        .trim()
        .trim_start_matches(['★', '+'])
        .trim()
        .replace(',', "")
        .to_ascii_lowercase();
    let (number, factor) = if let Some(n) = cleaned.strip_suffix('k') {
        (n, 1000)
    } else if let Some(n) = cleaned.strip_suffix('m') {
        (n, 1_000_000)
    } else {
        (cleaned.as_str(), 1)
    };
    let value = number.parse::<f64>().ok()? * factor as f64;
    if !(0.0..=1_000_000_000.0).contains(&value) {
        return None;
    }
    Some((value.round() as u64, factor > 1))
}

fn trends(page: &str, period: Period) -> Vec<App> {
    let expected = match period {
        Period::Daily => "Last 24 hours",
        Period::Monthly => "Last 30 days",
        Period::Global => return vec![],
    };
    let doc = Document::from(page);
    // Discard redirects to a default daily page when a monthly query fails.
    if !doc
        .select("button[aria-pressed=true]")
        .iter()
        .any(|b| b.text().trim() == expected)
    {
        return vec![];
    }
    let mut items = Vec::new();
    for anchor in &doc.select("main a[href^='https://github.com/']") {
        let href = anchor.attr("href").unwrap_or_default();
        let Some(source) = href
            .strip_prefix("https://github.com/")
            .filter(|s| valid_source(s))
        else {
            continue;
        };
        let card = anchor.parent();
        let description = card
            .select("p")
            .text()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        if description.is_empty() || !application(source, &description) {
            continue;
        }
        let Some((stars, _)) = count(&card.select("span[title='Stars']").text()) else {
            continue;
        };
        let Some((gain, estimated)) = count(
            &card
                .select("span[title='Stars gained in the selected period']")
                .text(),
        ) else {
            continue;
        };
        if gain > 0 {
            items.push(App {
                source: source.to_owned(),
                description: description.chars().take(360).collect(),
                stars,
                gain: Some(gain),
                estimated,
            });
        }
    }
    items
}

fn fetch(period: Period) -> Result<Vec<App>, &'static str> {
    let urls: Vec<_> = match period {
        Period::Global => QUERIES
            .iter()
            .map(|query| {
                format!(
                    "{SEARCH}{query}+in%3Adescription+stars%3A%3E100+archived%3Afalse+fork%3Afalse"
                )
            })
            .collect(),
        _ => PAGES
            .iter()
            .map(|base| {
                format!(
                    "{base}?period={}",
                    if period == Period::Daily {
                        "daily"
                    } else {
                        "monthly"
                    }
                )
            })
            .collect(),
    };
    let mut repos = std::thread::scope(|scope| {
        let jobs: Vec<_> = urls
            .into_iter()
            .map(|url| {
                scope.spawn(move || {
                    let Ok(data) = download(&url, "12") else {
                        return vec![];
                    };
                    if period == Period::Global {
                        global(&data)
                    } else {
                        trends(&String::from_utf8_lossy(&data), period)
                    }
                })
            })
            .collect();
        jobs.into_iter()
            .flat_map(|job| job.join().unwrap_or_default())
            .collect::<Vec<_>>()
    });
    let mut seen = HashSet::new();
    repos.retain(|r| seen.insert(r.source.to_ascii_lowercase()));
    if repos.is_empty() || period == Period::Global && repos.len() < 30 {
        return Err(UNAVAILABLE);
    }
    Ok(repos)
}

#[tauri::command]
pub async fn marketplace_apps(period: Period) -> Result<Vec<App>, String> {
    tauri::async_runtime::spawn_blocking(move || fetch(period))
        .await
        .map_err(|_| UNAVAILABLE.to_owned())?
        .map_err(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn global_only_keeps_active_apps_with_a_valid_clone_source() {
        let data=br#"{"items":[
            {"full_name":"music/Desktop","description":"Audio player","stargazers_count":1832,"fork":false,"archived":false},
            {"full_name":"music/fork","description":"Audio player","stargazers_count":900,"fork":true,"archived":false},
            {"full_name":"camera/retired","description":"Recorder","stargazers_count":900,"fork":false,"archived":true},
            {"full_name":"https://other/owner/app","description":"Web app","stargazers_count":900,"fork":false,"archived":false}
        ]}"#;
        let apps = global(data);
        assert_eq!(apps.len(), 1);
        assert_eq!(apps[0].source, "music/Desktop");
        assert_eq!(apps[0].gain, None);
    }

    #[test]
    fn recognizes_different_kinds_of_apps_and_skips_reference_material() {
        for desc in [
            "Open source media player",
            "Android messenger",
            "CLI to track spending",
            "Photo editor for macOS",
            "Self-hosted calendar",
        ] {
            assert!(application("owner/project", desc));
        }
        for desc in [
            "A library for mobile apps",
            "A curated list of apps",
            "Desktop framework",
            "React app tutorial",
        ] {
            assert!(!application("owner/project", desc));
        }
        assert!(!application("someone/awesome-client", "Desktop client"));
    }

    #[test]
    fn matches_only_requested_window_and_github_links() {
        let page = r#"<main><button aria-pressed="true">Last 30 days</button>
        <div><a href="https://github.com/owner/player">Repo</a><p>Music player</p>
        <span title="Stars">★ 21,003</span><span title="Stars gained in the selected period">+<!-- -->1.2k</span></div></main>"#;
        let matches = trends(page, Period::Monthly);
        assert_eq!(matches.len(), 1);
        assert_eq!(matches[0].gain, Some(1200));
        assert!(matches[0].estimated);
        assert_eq!(matches[0].stars, 21003);
        assert!(trends(page, Period::Daily).is_empty());
        assert!(trends(
            &page.replace("owner/player", "owner/player?cmd"),
            Period::Monthly
        )
        .is_empty());
        assert_eq!(count("NaN"), None);
    }

    #[test]
    #[ignore = "Reads public GitHub search results and OSS Today rankings"]
    fn live_apps() {
        for (name, period) in [
            ("Global", Period::Global),
            ("30d", Period::Monthly),
            ("24h", Period::Daily),
        ] {
            let mut apps = fetch(period).unwrap();
            apps.sort_by_key(|a| std::cmp::Reverse((a.gain, a.stars)));
            println!(
                "{name} {} candidates, first results {:?}",
                apps.len(),
                apps.iter()
                    .take(10)
                    .map(|a| (&a.source, a.gain))
                    .collect::<Vec<_>>()
            );
        }
    }
}
