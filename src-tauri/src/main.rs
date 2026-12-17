mod inventory;
mod source_check;

#[tauri::command]
async fn scan_skills() -> Result<inventory::Inventory, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let home = std::env::home_dir().ok_or("Cannot locate the home directory")?;
        let config = |key, fallback| {
            std::env::var_os(key)
                .map(std::path::PathBuf::from)
                .filter(|p| p.is_absolute())
                .unwrap_or_else(|| home.join(fallback))
        };
        Ok(inventory::scan(
            &home,
            &config("CODEX_HOME", ".codex"),
            &config("CLAUDE_CONFIG_DIR", ".claude"),
        ))
    })
    .await
    .map_err(|err| err.to_string())?
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            scan_skills,
            source_check::check_source
        ])
        .run(tauri::generate_context!())
        .expect("Skill Shelf could not start");
}
