#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod install;
mod inventory;
mod marketplace;
mod security;
mod source_check;
#[cfg(windows)]
mod win;

use inventory::access::{Action, Targets};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

fn curl() -> std::process::Command {
    #[cfg(windows)]
    {
        win::system("curl.exe")
    }
    #[cfg(not(windows))]
    {
        std::process::Command::new("/usr/bin/curl")
    }
}

fn config_root(home: &Path, key: &str, fallback: &str) -> PathBuf {
    std::env::var_os(key)
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| home.join(fallback))
}

type Locations = Mutex<Targets>;

#[tauri::command]
async fn scan_skills(
    locations: tauri::State<'_, Locations>,
) -> Result<inventory::Inventory, String> {
    let mut inventory = tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::home_dir().ok_or("Cannot locate the home directory")?;
        Ok::<_, String>(inventory::scan(
            &home,
            &config_root(&home, "CODEX_HOME", ".codex"),
            &config_root(&home, "CLAUDE_CONFIG_DIR", ".claude"),
        ))
    })
    .await
    .map_err(|err| err.to_string())??;
    *locations.lock().map_err(|_| "Could not update locations")? =
        std::mem::take(&mut inventory.targets);
    Ok(inventory)
}

#[tauri::command]
async fn open_skill(
    locations: tauri::State<'_, Locations>,
    id: u64,
    action: Action,
) -> Result<(), String> {
    let target = locations
        .lock()
        .map_err(|_| "Could not read locations")?
        .get(id)?;
    tauri::async_runtime::spawn_blocking(move || target.open(action))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn set_skill_enabled(
    locations: tauri::State<'_, Locations>,
    id: u64,
    enabled: bool,
) -> Result<(), String> {
    #[cfg(any(target_os = "macos", windows))]
    {
        let entry = locations
            .lock()
            .map_err(|_| "Could not read locations")?
            .removal(id)?;
        tauri::async_runtime::spawn_blocking(move || entry.set_enabled(enabled))
            .await
            .map_err(|err| err.to_string())?
            .map_err(String::from)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (locations, id, enabled);
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
async fn uninstall_skill(locations: tauri::State<'_, Locations>, id: u64) -> Result<(), String> {
    #[cfg(any(target_os = "macos", windows))]
    {
        let removal = locations
            .lock()
            .map_err(|_| "Could not read locations")?
            .removal(id)?;
        tauri::async_runtime::spawn_blocking(move || removal.trash())
            .await
            .map_err(|err| err.to_string())?
            .map_err(String::from)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = (locations, id);
        Err("Moving to Trash requires macOS.".into())
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Locations::default())
        .manage(install::Pending::default())
        .invoke_handler(tauri::generate_handler![
            scan_skills,
            security::scan_security,
            install::review_install,
            install::install_skill,
            install::updates::skill_update,
            uninstall_skill,
            set_skill_enabled,
            open_skill,
            marketplace::marketplace,
            marketplace::open_repo,
            marketplace::github::search_github,
            marketplace::github::github_skills,
            marketplace::apps::marketplace_apps,
            marketplace::catalog::marketplace_catalog,
            marketplace::catalog::marketplace_members,
            source_check::check_source
        ])
        .run(tauri::generate_context!())
        .expect("SkillMallow could not start");
}
