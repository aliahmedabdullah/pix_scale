use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageFormatKind {
    Jpeg,
    Png,
    Webp,
}

impl ImageFormatKind {
    pub fn extension(&self) -> &'static str {
        match self {
            ImageFormatKind::Jpeg => "jpg",
            ImageFormatKind::Png => "png",
            ImageFormatKind::Webp => "webp",
        }
    }

    pub fn from_extension(ext: &str) -> Option<Self> {
        match ext.to_ascii_lowercase().as_str() {
            "jpg" | "jpeg" => Some(ImageFormatKind::Jpeg),
            "png" => Some(ImageFormatKind::Png),
            "webp" => Some(ImageFormatKind::Webp),
            _ => None,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            ImageFormatKind::Jpeg => "JPG",
            ImageFormatKind::Png => "PNG",
            ImageFormatKind::Webp => "WebP",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputFormatOption {
    Original,
    Jpeg,
    Png,
    Webp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResizeMode {
    Custom,
    Preset,
    Percentage,
    LongestSide,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FitMode {
    Contain,
    Cover,
    Fill,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PngCompressionLevel {
    Fast,
    Default,
    Best,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConflictPolicy {
    Rename,
    Skip,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageMetadata {
    pub id: String,
    pub path: String,
    pub relative_path: String,
    pub filename: String,
    pub format: ImageFormatKind,
    pub width: u32,
    pub height: u32,
    pub file_size: u64,
    pub exif_orientation: u16,
    pub has_alpha: bool,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResizeConfig {
    pub mode: ResizeMode,
    pub width: u32,
    pub height: u32,
    pub lock_aspect_ratio: bool,
    pub preset_id: String,
    pub percentage: f64,
    pub longest_side: u32,
    pub fit_mode: FitMode,
    pub allow_upscaling: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionConfig {
    pub output_format: OutputFormatOption,
    pub jpeg_quality: u8,
    pub jpeg_progressive: bool,
    pub jpeg_background_color: String,
    pub webp_quality: u8,
    pub webp_lossless: bool,
    pub png_compression: PngCompressionLevel,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputConfig {
    pub output_folder: String,
    pub use_default_subfolder: bool,
    pub preserve_folder_structure: bool,
    pub filename_suffix: String,
    pub conflict_policy: ConflictPolicy,
    pub auto_open_output_folder: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchConfig {
    pub resize: ResizeConfig,
    pub compression: CompressionConfig,
    pub output: OutputConfig,
    pub worker_concurrency: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchInputItem {
    pub id: String,
    pub path: String,
    pub relative_path: String,
    pub filename: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProcessingStateKind {
    Idle,
    Running,
    Paused,
    Completed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchProgressEvent {
    pub batch_id: String,
    pub state: ProcessingStateKind,
    pub total: usize,
    pub completed: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub remaining: usize,
    pub percentage: f64,
    pub current_filename: String,
    pub current_file_progress: u8,
    pub images_per_second: f64,
    pub elapsed_ms: u64,
    pub estimated_remaining_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessedImageResult {
    pub id: String,
    pub source_path: String,
    pub original_filename: String,
    pub output_path: String,
    pub output_filename: String,
    pub original_width: u32,
    pub original_height: u32,
    pub output_width: u32,
    pub output_height: u32,
    pub original_size: u64,
    pub output_size: u64,
    pub output_format: ImageFormatKind,
    pub status: String,
    pub error: Option<String>,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchSummary {
    pub batch_id: String,
    pub timestamp: String,
    pub state: String,
    pub total_images: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub skipped: usize,
    pub total_original_size: u64,
    pub total_output_size: u64,
    pub storage_saved_bytes: i64,
    pub percentage_change: f64,
    pub elapsed_ms: u64,
    pub output_directory: String,
    pub output_format_label: String,
    pub resize_summary: String,
    pub compression_summary: String,
    pub results: Vec<ProcessedImageResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRecord {
    pub id: String,
    pub timestamp: String,
    pub total_images: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub output_format: String,
    pub resize_config: String,
    pub compression_settings: String,
    pub output_directory: String,
    pub total_original_size: u64,
    pub total_output_size: u64,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub runtime: String,
    pub cpu_cores: usize,
    pub platform: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewImageResult {
    pub output_data_uri: String,
    pub output_width: u32,
    pub output_height: u32,
    pub output_size: u64,
    pub output_format: ImageFormatKind,
}
