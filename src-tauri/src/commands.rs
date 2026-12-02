use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State, Window};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::history::HistoryStore;
use crate::metadata::{generate_thumbnail_data_uri, inspect_image_metadata, read_exif_orientation, scan_folder_for_images};
use crate::models::{
    BatchConfig, BatchInputItem, BatchProgressEvent, BatchSummary, HistoryRecord, ImageMetadata,
    PreviewImageResult, SystemInfo,
};
use crate::processor::{generate_preview_for_path, run_batch, BatchControl};
use crate::security::normalize_canonical_path;

pub struct AppState {
    pub batch_control: Arc<BatchControl>,
    pub history: Arc<HistoryStore>,
}

#[tauri::command]
pub async fn select_images(app: AppHandle, _window: Window) -> Result<Vec<ImageMetadata>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[allow(unused_mut)]
        let mut builder = app
            .dialog()
            .file()
            .add_filter("Supported Images", &["jpg", "jpeg", "png", "webp"]);
        #[cfg(any(windows, target_os = "macos"))]
        {
            builder = builder.set_parent(&_window);
        }
        let Some(file_paths) = builder.blocking_pick_files() else {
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
    })
    .await
    .map_err(|e| format!("File dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn select_input_folder(
    app: AppHandle,
    _window: Window,
    include_subfolders: bool,
) -> Result<Vec<ImageMetadata>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[allow(unused_mut)]
        let mut builder = app.dialog().file();
        #[cfg(any(windows, target_os = "macos"))]
        {
            builder = builder.set_parent(&_window);
        }
        let Some(folder_path) = builder.blocking_pick_folder() else {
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
    })
    .await
    .map_err(|e| format!("Folder dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn select_output_folder(app: AppHandle, _window: Window) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[allow(unused_mut)]
        let mut builder = app.dialog().file();
        #[cfg(any(windows, target_os = "macos"))]
        {
            builder = builder.set_parent(&_window);
        }
        match builder.blocking_pick_folder() {
            Some(fp) => {
                let pb = normalize_canonical_path(fp.into_path().map_err(|e| e.to_string())?);
                Ok(Some(pb.to_string_lossy().to_string()))
            }
            None => Ok(None),
        }
    })
    .await
    .map_err(|e| format!("Output folder dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_dropped_paths(
    paths: Vec<String>,
    include_subfolders: bool,
) -> Result<Vec<ImageMetadata>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut seen = HashSet::new();
        let mut items = Vec::new();

        for raw in paths {
            let pb = PathBuf::from(&raw);
            if pb.is_dir() {
                if let Ok(scanned) = scan_folder_for_images(&pb, include_subfolders) {
                    for (p, rel) in scanned {
                        if let Ok(meta) = inspect_image_metadata(&p, Some(rel)) {
                            if seen.insert(meta.path.clone()) {
                                items.push(meta);
                            }
                        }
                    }
                }
            } else if pb.is_file() {
                if let Ok(meta) = inspect_image_metadata(&pb, None) {
                    if seen.insert(meta.path.clone()) {
                        items.push(meta);
                    }
                }
            }
        }
        Ok(items)
    })
    .await
    .map_err(|e| format!("Drop inspection task failed: {e}"))?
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
pub async fn preview_processed_image(
    path: String,
    config: BatchConfig,
) -> Result<PreviewImageResult, String> {
    tauri::async_runtime::spawn_blocking(move || generate_preview_for_path(&PathBuf::from(path), &config))
        .await
        .map_err(|e| format!("Preview task failed: {e}"))?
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
    let pb = normalize_canonical_path(PathBuf::from(&path));
    if !pb.exists() {
        return Err(format!("Path does not exist: {}", pb.display()));
    }
    app.opener()
        .open_path(pb.to_string_lossy().to_string(), None::<&str>)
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
