//! A single explicit, anonymous status request. Never run during discovery.
use tauri::Url;

fn public_host_url(text: &str) -> Option<Url> {
    if text.len() > 1024
        || text.contains(['?', '#', '\\'])
        || text.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    let url = Url::parse(text).ok()?;
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    if !matches!(
        url.host_str()?,
        "github.com" | "gitlab.com" | "bitbucket.org" | "skills.sh" | "raw.githubusercontent.com"
    ) {
        return None;
    }
    Some(url)
}

#[tauri::command]
pub async fn check_source(url: String) -> Result<u16, String> {
    let dest = public_host_url(&url).ok_or("Unsupported source URL")?;
    // Use the system HTTPS client without a shell, user config, redirects,
    // cookies or credentials. Limit time and discard the entire response.
    tauri::async_runtime::spawn_blocking(move || {
        let output = crate::curl()
            .args([
                "--disable",
                "--silent",
                "--head",
                "--globoff",
                "--proto",
                "=https",
                "--connect-timeout",
                "4",
                "--max-time",
                "8",
                "--output",
                if cfg!(windows) { "NUL" } else { "/dev/null" },
                "--write-out",
                "%{http_code}",
                "--url",
                dest.as_str(),
            ])
            .output()
            .map_err(|_| "Could not start status check")?;
        if !output.status.success() {
            return Err("Could not reach site".to_owned());
        }
        String::from_utf8_lossy(&output.stdout)
            .parse()
            .map_err(|_| "No HTTP status".to_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn status_checks_are_scoped_to_public_forges() {
        assert!(public_host_url("https://github.com/example/skill").is_some());
        for url in [
            "http://github.com/",
            "https://github.com:444/a",
            "https://user@github.com/",
            "file:///tmp/test",
            "https://localhost",
            "https://github.com.attacker.invalid",
            "https://github.com/?secret",
            "https://github.com@127.0.0.1/",
        ] {
            assert!(public_host_url(url).is_none());
        }
    }
}
