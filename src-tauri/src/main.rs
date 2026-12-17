mod inventory;
mod marketplace;
mod source_check;

use inventory::access::{Action, Targets};
use std::sync::Mutex;

type Locations = Mutex<Targets>;

#[tauri::command]
async fn scan_skills(
    locations: tauri::State<'_, Locations>,
) -> Result<inventory::Inventory, String> {
    let mut inventory = tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::home_dir().ok_or("Cannot locate the home directory")?;
        let config = |key, fallback| {
            std::env::var_os(key)
                .map(std::path::PathBuf::from)
                .filter(|p| p.is_absolute())
                .unwrap_or_else(|| home.join(fallback))
        };
        Ok::<_, String>(inventory::scan(
            &home,
            &config("CODEX_HOME", ".codex"),
            &config("CLAUDE_CONFIG_DIR", ".claude"),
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

fn main() {
    tauri::Builder::default()
        .manage(Locations::default())
        .invoke_handler(tauri::generate_handler![
            scan_skills,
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
        .expect("Skill Shelf could not start");
}
