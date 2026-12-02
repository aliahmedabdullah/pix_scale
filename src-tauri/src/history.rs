use rusqlite::{params, Connection};
use std::path::Path;
use std::sync::Mutex;

use crate::models::{BatchSummary, HistoryRecord};

pub struct HistoryStore {
    conn: Mutex<Connection>,
}

impl HistoryStore {
    fn init_schema(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS processing_history (
                id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                total_images INTEGER NOT NULL,
                succeeded INTEGER NOT NULL,
                failed INTEGER NOT NULL,
                output_format TEXT NOT NULL,
                resize_config TEXT NOT NULL,
                compression_settings TEXT NOT NULL,
                output_directory TEXT NOT NULL,
                total_original_size INTEGER NOT NULL,
                total_output_size INTEGER NOT NULL,
                elapsed_ms INTEGER NOT NULL
            );",
        )
        .map_err(|e| format!("Failed to initialize history schema: {e}"))
    }

    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(db_path).map_err(|e| format!("Failed to open SQLite DB: {e}"))?;
        Self::init_schema(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite DB: {e}"))?;
        Self::init_schema(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn record_batch(&self, summary: &BatchSummary) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "History DB lock poisoned".to_string())?;
        conn.execute(
            "INSERT OR REPLACE INTO processing_history (
                id, timestamp, total_images, succeeded, failed,
                output_format, resize_config, compression_settings,
                output_directory, total_original_size, total_output_size, elapsed_ms
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                summary.batch_id,
                summary.timestamp,
                summary.total_images as i64,
                summary.succeeded as i64,
                summary.failed as i64,
                summary.output_format_label,
                summary.resize_summary,
                summary.compression_summary,
                summary.output_directory,
                summary.total_original_size as i64,
                summary.total_output_size as i64,
                summary.elapsed_ms as i64,
            ],
        )
        .map_err(|e| format!("Failed to insert history record: {e}"))?;
        Ok(())
    }

    pub fn list(&self) -> Result<Vec<HistoryRecord>, String> {
        let conn = self.conn.lock().map_err(|_| "History DB lock poisoned".to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, timestamp, total_images, succeeded, failed,
                        output_format, resize_config, compression_settings,
                        output_directory, total_original_size, total_output_size, elapsed_ms
                 FROM processing_history
                 ORDER BY timestamp DESC
                 LIMIT 200",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(HistoryRecord {
                    id: row.get(0)?,
                    timestamp: row.get(1)?,
                    total_images: row.get::<_, i64>(2)? as usize,
                    succeeded: row.get::<_, i64>(3)? as usize,
                    failed: row.get::<_, i64>(4)? as usize,
                    output_format: row.get(5)?,
                    resize_config: row.get(6)?,
                    compression_settings: row.get(7)?,
                    output_directory: row.get(8)?,
                    total_original_size: row.get::<_, i64>(9)? as u64,
                    total_output_size: row.get::<_, i64>(10)? as u64,
                    elapsed_ms: row.get::<_, i64>(11)? as u64,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut records = Vec::new();
        for r in rows.flatten() {
            records.push(r);
        }
        Ok(records)
    }

    pub fn clear(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|_| "History DB lock poisoned".to_string())?;
        conn.execute("DELETE FROM processing_history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
