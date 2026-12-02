pub mod commands;
pub mod history;
pub mod metadata;
pub mod models;
pub mod processor;
pub mod security;

use std::sync::Arc;
use tauri::Manager;

use crate::commands::AppState;
use crate::history::HistoryStore;
use crate::processor::BatchControl;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let db_path = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("pixscale"))
                .join("history.sqlite3");

            let history = HistoryStore::open(&db_path)
                .or_else(|_| HistoryStore::open(&std::env::temp_dir().join("pixscale_history.sqlite3")))
                .or_else(|_| HistoryStore::open_in_memory())
                .expect("Failed to initialize history store");

            app.manage(AppState {
                batch_control: Arc::new(BatchControl::default()),
                history: Arc::new(history),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::select_images,
            commands::select_input_folder,
            commands::select_output_folder,
            commands::inspect_dropped_paths,
            commands::get_image_metadata,
            commands::generate_thumbnail,
            commands::preview_processed_image,
            commands::start_batch_processing,
            commands::pause_batch_processing,
            commands::resume_batch_processing,
            commands::cancel_batch_processing,
            commands::get_processing_status,
            commands::get_processing_history,
            commands::clear_processing_history,
            commands::open_output_folder,
            commands::get_system_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PixScale Tauri application");
}
