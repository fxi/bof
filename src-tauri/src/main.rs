#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod preview;
mod raw;
mod scan;
mod session;
mod stamp;
mod transfer;

use anyhow::{ensure, Context, Result};
use rusqlite::{params, Connection};
use session::Access;
use std::path::PathBuf;
use tauri::{
    ipc::{Channel, Response},
    AppHandle, Manager, State,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

type Api<T> = Result<T, String>;

fn db(app: &AppHandle) -> Result<Connection> {
    session::open(&app.path().app_data_dir()?)
}

async fn block<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Api<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{e:#}"))
}
fn grant_source(app: &AppHandle, state: &Access, path: PathBuf) -> Result<serde_json::Value> {
    let dir = path.canonicalize()?;
    ensure!(dir.is_dir(), "Choose a photo folder");
    db(app)?.execute(
        "INSERT OR REPLACE INTO last_source VALUES(1,?1)",
        [dir.to_str().context("Invalid folder name")?],
    )?;
    let token = state.lock().unwrap().grant(dir.clone(), false);
    Ok(serde_json::json!({"name":dir,"token":token}))
}

#[tauri::command]
async fn startup(app: AppHandle, state: State<'_, Access>) -> Api<Option<serde_json::Value>> {
    let state = state.inner().clone();
    block(move || {
        let arg = std::env::args_os()
            .nth(1)
            .filter(|s| !s.to_string_lossy().starts_with('-'));
        if let Some(input) = arg {
            return Ok(Some(grant_source(&app, &state, PathBuf::from(input))?));
        }
        session::last_source(&db(&app)?)?
            .map(|p| grant_source(&app, &state, p))
            .transpose()
    })
    .await
}
#[tauri::command]
async fn folder(
    app: AppHandle,
    state: State<'_, Access>,
    write: bool,
) -> Api<Option<serde_json::Value>> {
    let state = state.inner().clone();
    block(move || {
        let chooser = app.dialog().file().set_title(if write {
            "Choose output folder"
        } else {
            "Open photo folder"
        });
        let Some(path) = chooser.blocking_pick_folder() else {
            return Ok(None);
        };
        let dir = path.into_path()?.canonicalize()?;
        ensure!(dir.is_dir(), "Choose a folder");
        if !write {
            return Ok(Some(grant_source(&app, &state, dir)?));
        }
        let token = state.lock().unwrap().grant(dir.clone(), write);
        Ok(Some(serde_json::json!({"name":dir,"token":token})))
    })
    .await
}
#[tauri::command]
async fn index(
    app: AppHandle,
    state: State<'_, Access>,
    token: u32,
    on_batch: Channel<Vec<scan::Shot>>,
) -> Api<()> {
    let state = state.inner().clone();
    block(move || scan::index(&state, token, &db(&app)?, |batch| Ok(on_batch.send(batch)?))).await
}
#[tauri::command]
async fn read(state: State<'_, Access>, id: u32, op: String, edge: u32) -> Api<Response> {
    let entry = state.lock().unwrap().files.get(&id).cloned();
    block(move || {
        let (path, stamp) = entry.context("Reopen the source folder")?;
        ensure!(
            stamp::stamp(&path)? == stamp && path.canonicalize()? == path,
            "Source changed"
        );
        Ok(Response::new(preview::read(&path, &op, edge)?))
    })
    .await
}
#[tauri::command]
async fn save(
    app: AppHandle,
    picks: Vec<(String, bool)>,
    metadata: Vec<(String, serde_json::Value)>,
) -> Api<()> {
    block(move || session::save(&mut db(&app)?, picks, metadata)).await
}

#[tauri::command]
async fn transfer(
    app: AppHandle,
    state: State<'_, Access>,
    token: u32,
    ids: Vec<u32>,
    progress: Channel<usize>,
    move_files: bool,
) -> Api<()> {
    let state = state.inner().clone();
    block(move || {
        let (root, entries) = {
            let guard = state.lock().unwrap();
            let entries = ids
                .iter()
                .map(|id| guard.files.get(id).cloned().context("Reopen photo folder"))
                .collect::<Result<Vec<_>>>()?;
            (guard.dest(token)?, entries)
        };
        let plan = transfer::preflight(&root, entries)?;
        if move_files {
            ensure!(
                app.dialog()
                    .message(format!(
                        "Move {} files to {}? Originals will be removed from the source.",
                        plan.len(),
                        root.display()
                    ))
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "Move".into(),
                        "Cancel".into()
                    ))
                    .blocking_show(),
                "Move cancelled"
            );
        }
        let conn = db(&app)?;
        for (n, (src, dst, stamp)) in plan.into_iter().enumerate() {
            transfer::send(&src, &dst, &stamp, !move_files, |after, sha| {
                conn.execute(
                    "INSERT INTO receipts VALUES(?,?,?,?)",
                    params![src.to_string_lossy(), dst.to_string_lossy(), after, sha],
                )?;
                Ok(())
            })
            .with_context(|| format!("{} → {}", src.display(), dst.display()))?;
            let _ = progress.send(n + 1);
        }
        Ok(())
    })
    .await
}
fn main() {
    tauri::Builder::default()
        .manage(Access::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            startup, folder, index, read, save, transfer
        ])
        .run(tauri::generate_context!())
        .expect("bof failed to start");
}
