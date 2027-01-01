#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]
mod db;
use db::{Plan, Result, Snapshot, Store};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::sync::Mutex;
use tauri::{Manager, State};
type Database = Mutex<Store>;
#[tauri::command]
fn snapshot(db: State<Database>) -> Result<Snapshot> {
    db.lock().map_err(|_| "Database unavailable")?.read()
}
#[tauri::command]
fn change(
    db: State<Database>,
    revision: i64,
    plan: Option<Plan>,
    action: String,
) -> Result<Snapshot> {
    db.lock()
        .map_err(|_| "Database unavailable")?
        .change(revision, plan, &action)
}
#[derive(Serialize, Deserialize)]
struct Backup {
    #[serde(alias = "epoch_version")]
    cadence_version: u32,
    plan: Plan,
}
#[tauri::command]
async fn export_backup(db: State<'_, Database>) -> Result<bool> {
    let plan = db.lock().map_err(|_| "Database unavailable")?.read()?.plan;
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_file_name("cadence-backup.json")
        .add_filter("Cadence backup", &["json"])
        .save_file()
        .await
    else {
        return Ok(false);
    };
    // Keep the previous backup intact if the new export cannot finish.
    let path = file.path();
    let mut temp = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid backup path")?)
        .map_err(|e| e.to_string())?;
    serde_json::to_writer_pretty(
        &mut temp,
        &Backup {
            cadence_version: 1,
            plan,
        },
    )
    .map_err(|e| e.to_string())?;
    temp.flush()
        .and_then(|_| temp.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    temp.persist(path).map_err(|e| e.to_string())?;
    Ok(true)
}
#[tauri::command]
async fn read_backup() -> Result<Option<Plan>> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("Cadence backup", &["json"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let bytes = std::fs::read(file.path()).map_err(|e| e.to_string())?;
    let backup: Backup =
        serde_json::from_slice(&bytes).map_err(|e| format!("Not a Cadence backup: {e}"))?;
    if backup.cadence_version != 1 {
        return Err("Unsupported backup version".into());
    }
    backup.plan.validate()?;
    Ok(Some(backup.plan))
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let c = rusqlite::Connection::open(dir.join("cadence.sqlite3"))?;
            app.manage(Mutex::new(Store::open(c).map_err(std::io::Error::other)?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            change,
            export_backup,
            read_backup
        ])
        .run(tauri::generate_context!())
        .expect("Cannot start Cadence");
}
