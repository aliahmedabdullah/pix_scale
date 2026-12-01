use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::history::HistoryStore;
use crate::metadata::{generate_thumbnail_data_uri, inspect_image_metadata, read_exif_orientation, scan_folder_for_images};
use crate::models::{
    BatchConfig, BatchInputItem, BatchProgressEvent, BatchSummary, HistoryRecord, ImageMetadata,
    SystemInfo,
};
use crate::processor::{run_batch, BatchControl};

pub struct AppState {
    pub batch_control: Arc<BatchControl>,
    pub history: Arc<HistoryStore>,
}

#[tauri::command]
pub async fn select_images(app: AppHandle) -> Result<Vec<ImageMetadata>, String> {
    let paths = app
        .dialog()
        .file()
        .add_filter("Supported Images", &["jpg", "jpeg", "png", "webp"])
        .blocking_pick_files();

    let Some(file_paths) = paths else {
        return Ok(Vec::new());
    };

    let mut items = Vec::new();
    for fp in file_paths {
        if let Ok(path_buf) = fp.into_path() {
            if let Ok(meta) = inspect_image_metadata(&path_buf, None) {
                items.push(meta);
            }
        }
    }
    Ok(items)
}

#[tauri::command]
pub async fn select_input_folder(
    app: AppHandle,
    include_subfolders: bool,
) -> Result<Vec<ImageMetadata>, String> {
    let folder = app.dialog().file().blocking_pick_folder();
    let Some(folder_path) = folder else {
        return Ok(Vec::new());
    };
    let dir_buf = folder_path.into_path().map_err(|e| e.to_string())?;
    let scanned = scan_folder_for_images(&dir_buf, include_subfolders)?;

    let mut items = Vec::new();
    for (p, rel) in scanned {
        if let Ok(meta) = inspect_image_metadata(&p, Some(rel)) {
            items.push(meta);
        }
    }
    Ok(items)
}

#[tauri::command]
pub async fn select_output_folder(app: AppHandle) -> Result<Option<String>, String> {
    let folder = app.dialog().file().blocking_pick_folder();
    match folder {
        Some(fp) => {
            let pb = fp.into_path().map_err(|e| e.to_string())?;
            Ok(Some(pb.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn get_image_metadata(path: String) -> Result<ImageMetadata, String> {
    inspect_image_metadata(&PathBuf::from(path), None)
}

#[tauri::command]
pub async fn generate_thumbnail(path: String, max_edge: Option<u32>) -> Result<String, String> {
    let pb = PathBuf::from(path);
    let orientation = read_exif_orientation(&pb);
    let (data_uri, _) = generate_thumbnail_data_uri(&pb, orientation, max_edge.unwrap_or(240))?;
    Ok(data_uri)
}

#[tauri::command]
pub async fn start_batch_processing(
    app: AppHandle,
    state: State<'_, AppState>,
    items: Vec<BatchInputItem>,
    config: BatchConfig,
) -> Result<BatchSummary, String> {
    if items.is_empty() {
        return Err("Image queue is empty".into());
    }

    let batch_id = Uuid::new_v4().to_string();
    let control = Arc::clone(&state.batch_control);
    let history = Arc::clone(&state.history);
    let app_clone = app.clone();
    let auto_open = config.output.auto_open_output_folder;

    let summary = tauri::async_runtime::spawn_blocking(move || {
        run_batch(batch_id, items, config, control, move |progress| {
            let _ = app_clone.emit("batch-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Batch task failed: {e}"))?;

    let _ = history.record_batch(&summary);
    let _ = app.emit("batch-complete", &summary);

    if auto_open && summary.succeeded > 0 && !summary.output_directory.is_empty() {
        let _ = app.opener().open_path(&summary.output_directory, None::<&str>);
    }

    Ok(summary)
}

#[tauri::command]
pub fn pause_batch_processing(state: State<'_, AppState>) -> Result<(), String> {
    state.batch_control.pause();
    Ok(())
}

#[tauri::command]
pub fn resume_batch_processing(state: State<'_, AppState>) -> Result<(), String> {
    state.batch_control.resume();
    Ok(())
}

#[tauri::command]
pub fn cancel_batch_processing(state: State<'_, AppState>) -> Result<(), String> {
    state.batch_control.cancel();
    Ok(())
}

#[tauri::command]
pub fn get_processing_status(state: State<'_, AppState>) -> Result<Option<BatchProgressEvent>, String> {
    let guard = state
        .batch_control
        .status
        .lock()
        .map_err(|_| "Status lock poisoned".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
pub fn get_processing_history(state: State<'_, AppState>) -> Result<Vec<HistoryRecord>, String> {
    state.history.list()
}

#[tauri::command]
pub fn clear_processing_history(state: State<'_, AppState>) -> Result<(), String> {
    state.history.clear()
}

#[tauri::command]
pub fn open_output_folder(app: AppHandle, path: String) -> Result<(), String> {
    let pb = PathBuf::from(&path);
    if !pb.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_system_info() -> SystemInfo {
    let cpu_cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    SystemInfo {
        runtime: "tauri".into(),
        cpu_cores,
        platform: std::env::consts::OS.into(),
        version: env!("CARGO_PKG_VERSION").into(),
    }
}
