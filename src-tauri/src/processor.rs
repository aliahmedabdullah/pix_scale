use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageEncoder, Rgb, RgbImage};
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::io::Cursor;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Instant;

use crate::metadata::{
    apply_exif_orientation, generate_thumbnail_data_uri, open_image_reader, read_exif_orientation,
};
use crate::models::{
    BatchConfig, BatchInputItem, BatchProgressEvent, BatchSummary, CompressionConfig, FitMode,
    ImageFormatKind, OutputFormatOption, PngCompressionLevel, PreviewImageResult,
    ProcessedImageResult, ProcessingStateKind, ResizeConfig, ResizeMode,
};
use crate::security::{
    atomic_write_file, parse_hex_rgb, resolve_safe_output_path_reserved, validate_input_image_path,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ComputedDimensions {
    pub width: u32,
    pub height: u32,
    pub crop_x: u32,
    pub crop_y: u32,
    pub crop_w: u32,
    pub crop_h: u32,
    pub upscaled: bool,
}

/// Shared synchronization primitives for live pause/resume and cancellation.
pub struct BatchControl {
    pub cancelled: AtomicBool,
    pub pause_lock: Mutex<bool>,
    pub pause_cvar: Condvar,
    pub status: Mutex<Option<BatchProgressEvent>>,
}

impl Default for BatchControl {
    fn default() -> Self {
        Self {
            cancelled: AtomicBool::new(false),
            pause_lock: Mutex::new(false),
            pause_cvar: Condvar::new(),
            status: Mutex::new(None),
        }
    }
}

impl BatchControl {
    pub fn reset(&self) {
        self.cancelled.store(false, Ordering::SeqCst);
        if let Ok(mut paused) = self.pause_lock.lock() {
            *paused = false;
            self.pause_cvar.notify_all();
        }
    }

    pub fn pause(&self) {
        if let Ok(mut paused) = self.pause_lock.lock() {
            *paused = true;
        }
    }

    pub fn resume(&self) {
        if let Ok(mut paused) = self.pause_lock.lock() {
            *paused = false;
            self.pause_cvar.notify_all();
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.resume();
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    pub fn wait_if_paused(&self) {
        if let Ok(mut paused) = self.pause_lock.lock() {
            while *paused && !self.is_cancelled() {
                paused = match self.pause_cvar.wait(paused) {
                    Ok(guard) => guard,
                    Err(poisoned) => poisoned.into_inner(),
                };
            }
        }
    }
}

/// Computes target dimensions and optional center crop rectangle for all resize modes and fit modes.
pub fn compute_target_dimensions(
    src_w: u32,
    src_h: u32,
    config: &ResizeConfig,
) -> ComputedDimensions {
    let sw = src_w.max(1);
    let sh = src_h.max(1);

    match config.mode {
        ResizeMode::Percentage => {
            let raw_scale = (config.percentage.max(1.0)) / 100.0;
            let scale = if !config.allow_upscaling && raw_scale > 1.0 {
                1.0
            } else {
                raw_scale
            };
            let w = ((sw as f64) * scale).round().max(1.0) as u32;
            let h = ((sh as f64) * scale).round().max(1.0) as u32;
            ComputedDimensions {
                width: w,
                height: h,
                crop_x: 0,
                crop_y: 0,
                crop_w: sw,
                crop_h: sh,
                upscaled: scale > 1.0,
            }
        }
        ResizeMode::LongestSide => {
            let max_edge = config.longest_side.max(1);
            let longest = sw.max(sh);
            if !config.allow_upscaling && longest <= max_edge {
                return ComputedDimensions {
                    width: sw,
                    height: sh,
                    crop_x: 0,
                    crop_y: 0,
                    crop_w: sw,
                    crop_h: sh,
                    upscaled: false,
                };
            }
            let scale = (max_edge as f64) / (longest as f64);
            let w = ((sw as f64) * scale).round().max(1.0) as u32;
            let h = ((sh as f64) * scale).round().max(1.0) as u32;
            ComputedDimensions {
                width: w,
                height: h,
                crop_x: 0,
                crop_y: 0,
                crop_w: sw,
                crop_h: sh,
                upscaled: scale > 1.0,
            }
        }
        ResizeMode::Custom | ResizeMode::Preset => {
            let req_w = config.width.max(1);
            let req_h = config.height.max(1);

            match config.fit_mode {
                FitMode::Contain => {
                    let raw_scale = ((req_w as f64) / (sw as f64)).min((req_h as f64) / (sh as f64));
                    let scale = if !config.allow_upscaling {
                        raw_scale.min(1.0)
                    } else {
                        raw_scale
                    };
                    let w = ((sw as f64) * scale).round().max(1.0) as u32;
                    let h = ((sh as f64) * scale).round().max(1.0) as u32;
                    ComputedDimensions {
                        width: w,
                        height: h,
                        crop_x: 0,
                        crop_y: 0,
                        crop_w: sw,
                        crop_h: sh,
                        upscaled: scale > 1.0,
                    }
                }
                FitMode::Cover => {
                    let (eff_w, eff_h) = if !config.allow_upscaling {
                        let cap = 1.0_f64
                            .min((sw as f64) / (req_w as f64))
                            .min((sh as f64) / (req_h as f64));
                        (
                            ((req_w as f64) * cap).round().max(1.0) as u32,
                            ((req_h as f64) * cap).round().max(1.0) as u32,
                        )
                    } else {
                        (req_w, req_h)
                    };

                    let src_ratio = (sw as f64) / (sh as f64);
                    let dst_ratio = (eff_w as f64) / (eff_h as f64);
                    let (crop_w, crop_h) = if src_ratio > dst_ratio {
                        ((((sh as f64) * dst_ratio).round().max(1.0) as u32).min(sw), sh)
                    } else {
                        (sw, (((sw as f64) / dst_ratio).round().max(1.0) as u32).min(sh))
                    };
                    let crop_x = (sw.saturating_sub(crop_w)) / 2;
                    let crop_y = (sh.saturating_sub(crop_h)) / 2;

                    ComputedDimensions {
                        width: eff_w,
                        height: eff_h,
                        crop_x,
                        crop_y,
                        crop_w,
                        crop_h,
                        upscaled: eff_w > crop_w || eff_h > crop_h,
                    }
                }
                FitMode::Fill => {
                    let (w, h) = if !config.allow_upscaling {
                        (sw.min(req_w), sh.min(req_h))
                    } else {
                        (req_w, req_h)
                    };
                    ComputedDimensions {
                        width: w,
                        height: h,
                        crop_x: 0,
                        crop_y: 0,
                        crop_w: sw,
                        crop_h: sh,
                        upscaled: w > sw || h > sh,
                    }
                }
            }
        }
    }
}

/// Composites an RGBA image over a solid RGB background color for JPEG encoding.
pub fn flatten_alpha_onto_rgb(img: &DynamicImage, bg: [u8; 3]) -> RgbImage {
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut out = RgbImage::new(w, h);
    for (x, y, px) in rgba.enumerate_pixels() {
        let a = px[3] as f32 / 255.0;
        let inv = 1.0 - a;
        let r = (px[0] as f32 * a + bg[0] as f32 * inv).round().clamp(0.0, 255.0) as u8;
        let g = (px[1] as f32 * a + bg[1] as f32 * inv).round().clamp(0.0, 255.0) as u8;
        let b = (px[2] as f32 * a + bg[2] as f32 * inv).round().clamp(0.0, 255.0) as u8;
        out.put_pixel(x, y, Rgb([r, g, b]));
    }
    out
}

/// Encodes a processed DynamicImage to JPEG, PNG, or WebP bytes with format-specific compression settings.
pub fn encode_image_bytes(
    img: &DynamicImage,
    target_format: ImageFormatKind,
    compression: &CompressionConfig,
) -> Result<Vec<u8>, String> {
    match target_format {
        ImageFormatKind::Jpeg => {
            let bg = parse_hex_rgb(&compression.jpeg_background_color);
            let rgb = if img.color().has_alpha() {
                flatten_alpha_onto_rgb(img, bg)
            } else {
                img.to_rgb8()
            };
            if rgb.width() > 65_535 || rgb.height() > 65_535 {
                return Err(format!(
                    "Image dimensions {}x{} exceed JPEG maximum (65535px)",
                    rgb.width(),
                    rgb.height()
                ));
            }
            let mut out = Vec::new();
            let quality = compression.jpeg_quality.clamp(1, 100);
            let mut encoder = jpeg_encoder::Encoder::new(&mut out, quality);
            if compression.jpeg_progressive {
                encoder.set_progressive(true);
            }
            encoder
                .encode(
                    rgb.as_raw(),
                    rgb.width() as u16,
                    rgb.height() as u16,
                    jpeg_encoder::ColorType::Rgb,
                )
                .map_err(|e| format!("JPEG encoding failed: {e}"))?;
            Ok(out)
        }
        ImageFormatKind::Png => {
            let mut out = Cursor::new(Vec::new());
            let level = match compression.png_compression {
                PngCompressionLevel::Fast => CompressionType::Fast,
                PngCompressionLevel::Default => CompressionType::Default,
                PngCompressionLevel::Best => CompressionType::Best,
            };
            let encoder = PngEncoder::new_with_quality(&mut out, level, PngFilterType::Adaptive);
            let rgba = img.to_rgba8();
            encoder
                .write_image(
                    rgba.as_raw(),
                    rgba.width(),
                    rgba.height(),
                    image::ExtendedColorType::Rgba8,
                )
                .map_err(|e| format!("PNG encoding failed: {e}"))?;
            Ok(out.into_inner())
        }
        ImageFormatKind::Webp => {
            let rgba = img.to_rgba8();
            if rgba.width() > 16_383 || rgba.height() > 16_383 {
                return Err(format!(
                    "Image dimensions {}x{} exceed WebP maximum (16383px)",
                    rgba.width(),
                    rgba.height()
                ));
            }
            let encoder = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height());
            let quality = compression.webp_quality.clamp(1, 100) as f32;
            let mem = encoder
                .encode_simple(compression.webp_lossless, quality)
                .map_err(|e| format!("WebP encoding failed: {e:?}"))?;
            Ok(mem.to_vec())
        }
    }
}

struct RenderedImageBytes {
    bytes: Vec<u8>,
    orig_w: u32,
    orig_h: u32,
    out_w: u32,
    out_h: u32,
    target_format: ImageFormatKind,
}

fn render_processed_bytes(
    canonical: &Path,
    source_format: ImageFormatKind,
    config: &BatchConfig,
) -> Result<RenderedImageBytes, String> {
    let target_format = match config.compression.output_format {
        OutputFormatOption::Original => source_format,
        OutputFormatOption::Jpeg => ImageFormatKind::Jpeg,
        OutputFormatOption::Png => ImageFormatKind::Png,
        OutputFormatOption::Webp => ImageFormatKind::Webp,
    };

    let orientation = read_exif_orientation(canonical);
    let decoded = open_image_reader(canonical)?
        .decode()
        .map_err(|e| format!("Failed to decode image: {e}"))?;

    let oriented = apply_exif_orientation(decoded, orientation);
    let (orig_w, orig_h) = oriented.dimensions();
    let dims = compute_target_dimensions(orig_w, orig_h, &config.resize);

    let cropped = if dims.crop_x != 0 || dims.crop_y != 0 || dims.crop_w != orig_w || dims.crop_h != orig_h {
        oriented.crop_imm(dims.crop_x, dims.crop_y, dims.crop_w, dims.crop_h)
    } else {
        oriented
    };

    let resized = if cropped.width() != dims.width || cropped.height() != dims.height {
        cropped.resize_exact(dims.width, dims.height, FilterType::Lanczos3)
    } else {
        cropped
    };

    let bytes = encode_image_bytes(&resized, target_format, &config.compression)?;
    Ok(RenderedImageBytes {
        bytes,
        orig_w,
        orig_h,
        out_w: dims.width,
        out_h: dims.height,
        target_format,
    })
}

/// Generates an in-memory before/after preview using the exact Rust resize & compression pipeline.
pub fn generate_preview_for_path(
    path: &Path,
    config: &BatchConfig,
) -> Result<PreviewImageResult, String> {
    let (canonical, source_format) =
        validate_input_image_path(path).map_err(|e| e.to_string())?;
    let rendered = render_processed_bytes(&canonical, source_format, config)?;
    let mime = match rendered.target_format {
        ImageFormatKind::Jpeg => "image/jpeg",
        ImageFormatKind::Png => "image/png",
        ImageFormatKind::Webp => "image/webp",
    };
    let output_size = rendered.bytes.len() as u64;
    let b64 = BASE64.encode(&rendered.bytes);
    Ok(PreviewImageResult {
        output_data_uri: format!("data:{mime};base64,{b64}"),
        output_width: rendered.out_w,
        output_height: rendered.out_h,
        output_size,
        output_format: rendered.target_format,
    })
}

/// Processes a single image file on disk safely and atomically, releasing all pixel buffers upon return.
pub fn process_single_image(
    item: &BatchInputItem,
    config: &BatchConfig,
) -> ProcessedImageResult {
    process_single_image_reserved(item, config, None)
}

/// Same as `process_single_image`, using an optional shared reservation set for parallel batches.
pub fn process_single_image_reserved(
    item: &BatchInputItem,
    config: &BatchConfig,
    reserved_paths: Option<&Mutex<HashSet<String>>>,
) -> ProcessedImageResult {
    let source_path = Path::new(&item.path);

    let (canonical, source_format) = match validate_input_image_path(source_path) {
        Ok(res) => res,
        Err(err) => {
            return ProcessedImageResult {
                id: item.id.clone(),
                source_path: item.path.clone(),
                original_filename: item.filename.clone(),
                output_path: String::new(),
                output_filename: String::new(),
                original_width: 0,
                original_height: 0,
                output_width: 0,
                output_height: 0,
                original_size: 0,
                output_size: 0,
                output_format: ImageFormatKind::Jpeg,
                status: "failed".into(),
                error: Some(err.to_string()),
                thumbnail_url: String::new(),
            };
        }
    };

    let original_size = fs::metadata(&canonical).map(|m| m.len()).unwrap_or(0);
    let target_format = match config.compression.output_format {
        OutputFormatOption::Original => source_format,
        OutputFormatOption::Jpeg => ImageFormatKind::Jpeg,
        OutputFormatOption::Png => ImageFormatKind::Png,
        OutputFormatOption::Webp => ImageFormatKind::Webp,
    };

    let output_path = match resolve_safe_output_path_reserved(
        &canonical,
        &item.relative_path,
        &config.output.output_folder,
        config.output.use_default_subfolder,
        config.output.preserve_folder_structure,
        &config.output.filename_suffix,
        target_format,
        config.output.conflict_policy,
        reserved_paths,
    ) {
        Ok(Some(p)) => p,
        Ok(None) => {
            return ProcessedImageResult {
                id: item.id.clone(),
                source_path: canonical.to_string_lossy().to_string(),
                original_filename: item.filename.clone(),
                output_path: String::new(),
                output_filename: String::new(),
                original_width: 0,
                original_height: 0,
                output_width: 0,
                output_height: 0,
                original_size,
                output_size: 0,
                output_format: target_format,
                status: "skipped".into(),
                error: Some("Output file already exists (skipped by conflict policy)".into()),
                thumbnail_url: String::new(),
            };
        }
        Err(err) => {
            return ProcessedImageResult {
                id: item.id.clone(),
                source_path: canonical.to_string_lossy().to_string(),
                original_filename: item.filename.clone(),
                output_path: String::new(),
                output_filename: String::new(),
                original_width: 0,
                original_height: 0,
                output_width: 0,
                output_height: 0,
                original_size,
                output_size: 0,
                output_format: target_format,
                status: "failed".into(),
                error: Some(err.to_string()),
                thumbnail_url: String::new(),
            };
        }
    };

    let rendered = match render_processed_bytes(&canonical, source_format, config) {
        Ok(r) => r,
        Err(err) => {
            return ProcessedImageResult {
                id: item.id.clone(),
                source_path: canonical.to_string_lossy().to_string(),
                original_filename: item.filename.clone(),
                output_path: String::new(),
                output_filename: String::new(),
                original_width: 0,
                original_height: 0,
                output_width: 0,
                output_height: 0,
                original_size,
                output_size: 0,
                output_format: target_format,
                status: "failed".into(),
                error: Some(err),
                thumbnail_url: String::new(),
            };
        }
    };

    let output_size = rendered.bytes.len() as u64;
    if let Err(err) = atomic_write_file(&output_path, &rendered.bytes) {
        return ProcessedImageResult {
            id: item.id.clone(),
            source_path: canonical.to_string_lossy().to_string(),
            original_filename: item.filename.clone(),
            output_path: String::new(),
            output_filename: String::new(),
            original_width: rendered.orig_w,
            original_height: rendered.orig_h,
            output_width: rendered.out_w,
            output_height: rendered.out_h,
            original_size,
            output_size: 0,
            output_format: target_format,
            status: "failed".into(),
            error: Some(err.to_string()),
            thumbnail_url: String::new(),
        };
    }

    // Explicitly drop large buffers before generating tiny result thumbnail
    let orig_w = rendered.orig_w;
    let orig_h = rendered.orig_h;
    let out_w = rendered.out_w;
    let out_h = rendered.out_h;
    drop(rendered);

    let thumb = generate_thumbnail_data_uri(&output_path, 1, 160)
        .map(|(url, _)| url)
        .unwrap_or_default();

    let output_filename = output_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("output")
        .to_string();

    ProcessedImageResult {
        id: item.id.clone(),
        source_path: canonical.to_string_lossy().to_string(),
        original_filename: item.filename.clone(),
        output_path: output_path.to_string_lossy().to_string(),
        output_filename,
        original_width: orig_w,
        original_height: orig_h,
        output_width: out_w,
        output_height: out_h,
        original_size,
        output_size,
        output_format: target_format,
        status: "success".into(),
        error: None,
        thumbnail_url: thumb,
    }
}

/// Runs a controlled-concurrency batch using a bounded Rayon thread pool.
/// Streams real progress callbacks and cleans up cleanly on cancellation.
pub fn run_batch<F>(
    batch_id: String,
    items: Vec<BatchInputItem>,
    config: BatchConfig,
    control: Arc<BatchControl>,
    on_progress: F,
) -> BatchSummary
where
    F: Fn(BatchProgressEvent) + Send + Sync,
{
    control.reset();
    let started = Instant::now();
    let total = items.len();
    let completed = Arc::new(AtomicUsize::new(0));
    let succeeded = Arc::new(AtomicUsize::new(0));
    let failed = Arc::new(AtomicUsize::new(0));
    let skipped = Arc::new(AtomicUsize::new(0));
    let results_arc: Arc<Mutex<Vec<ProcessedImageResult>>> = Arc::new(Mutex::new(Vec::with_capacity(total)));
    let reserved_paths: Arc<Mutex<HashSet<String>>> = Arc::new(Mutex::new(HashSet::new()));

    let max_threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4);
    let concurrency = config.worker_concurrency.clamp(1, max_threads.max(1));

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(concurrency)
        .build()
        .expect("Failed to construct Rayon worker pool");

    pool.install(|| {
        items.par_iter().for_each(|item| {
            control.wait_if_paused();
            if control.is_cancelled() {
                return;
            }

            let res = process_single_image_reserved(item, &config, Some(&reserved_paths));
            let done = completed.fetch_add(1, Ordering::SeqCst) + 1;
            match res.status.as_str() {
                "success" => {
                    succeeded.fetch_add(1, Ordering::SeqCst);
                }
                "skipped" => {
                    skipped.fetch_add(1, Ordering::SeqCst);
                }
                _ => {
                    failed.fetch_add(1, Ordering::SeqCst);
                }
            }

            let elapsed_ms = started.elapsed().as_millis() as u64;
            let ips = if elapsed_ms > 0 {
                (done as f64) / ((elapsed_ms as f64) / 1000.0)
            } else {
                0.0
            };
            let remaining = total.saturating_sub(done);
            let eta = if ips > 0.01 && remaining > 0 {
                Some(((remaining as f64) / ips * 1000.0) as u64)
            } else {
                None
            };

            let progress = BatchProgressEvent {
                batch_id: batch_id.clone(),
                state: if control.is_cancelled() {
                    ProcessingStateKind::Cancelled
                } else {
                    ProcessingStateKind::Running
                },
                total,
                completed: done,
                succeeded: succeeded.load(Ordering::SeqCst),
                failed: failed.load(Ordering::SeqCst),
                remaining,
                percentage: if total > 0 {
                    (done as f64 / total as f64) * 100.0
                } else {
                    100.0
                },
                current_filename: item.filename.clone(),
                current_file_progress: 100,
                images_per_second: ips,
                elapsed_ms,
                estimated_remaining_ms: eta,
            };

            if let Ok(mut st) = control.status.lock() {
                *st = Some(progress.clone());
            }
            on_progress(progress);

            if let Ok(mut list) = results_arc.lock() {
                list.push(res);
            }
        });
    });

    let elapsed_ms = started.elapsed().as_millis() as u64;
    let results = results_arc
        .lock()
        .map(|v| v.clone())
        .unwrap_or_default();

    let total_orig: u64 = results
        .iter()
        .filter(|r| r.status == "success")
        .map(|r| r.original_size)
        .sum();
    let total_out: u64 = results
        .iter()
        .filter(|r| r.status == "success")
        .map(|r| r.output_size)
        .sum();
    let saved = (total_orig as i64) - (total_out as i64);
    let pct_change = if total_orig > 0 {
        ((total_out as f64 - total_orig as f64) / total_orig as f64) * 100.0
    } else {
        0.0
    };

    let output_directory = if !config.output.use_default_subfolder && !config.output.output_folder.is_empty() {
        config.output.output_folder.clone()
    } else {
        results
            .iter()
            .find(|r| !r.output_path.is_empty())
            .and_then(|r| Path::new(&r.output_path).parent())
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "OriginalFolder/Processed/".into())
    };

    let output_format_label = match config.compression.output_format {
        OutputFormatOption::Original => "Keep Original".into(),
        OutputFormatOption::Jpeg => "JPG".into(),
        OutputFormatOption::Png => "PNG".into(),
        OutputFormatOption::Webp => "WebP".into(),
    };

    let resize_summary = match config.resize.mode {
        ResizeMode::Custom | ResizeMode::Preset => {
            format!("{}×{} px ({:?})", config.resize.width, config.resize.height, config.resize.fit_mode)
        }
        ResizeMode::Percentage => format!("{}% scale", config.resize.percentage),
        ResizeMode::LongestSide => format!("Max {} px longest side", config.resize.longest_side),
    };

    let compression_summary = match config.compression.output_format {
        OutputFormatOption::Jpeg => format!("JPG Q{}", config.compression.jpeg_quality),
        OutputFormatOption::Webp => {
            if config.compression.webp_lossless {
                "WebP Lossless".into()
            } else {
                format!("WebP Q{}", config.compression.webp_quality)
            }
        }
        OutputFormatOption::Png => format!("PNG ({:?})", config.compression.png_compression),
        OutputFormatOption::Original => format!(
            "Original (JPG Q{}, WebP Q{})",
            config.compression.jpeg_quality, config.compression.webp_quality
        ),
    };

    let final_state = if control.is_cancelled() {
        "cancelled".to_string()
    } else {
        "completed".to_string()
    };

    BatchSummary {
        batch_id,
        timestamp: chrono::Utc::now().to_rfc3339(),
        state: final_state,
        total_images: total,
        succeeded: succeeded.load(Ordering::SeqCst),
        failed: failed.load(Ordering::SeqCst),
        skipped: skipped.load(Ordering::SeqCst),
        total_original_size: total_orig,
        total_output_size: total_out,
        storage_saved_bytes: saved,
        percentage_change: pct_change,
        elapsed_ms,
        output_directory,
        output_format_label,
        resize_summary,
        compression_summary,
        results,
    }
}
