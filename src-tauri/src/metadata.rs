use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use image::{DynamicImage, GenericImageView, ImageFormat, ImageReader, Limits};
use std::fs::{self, File};
use std::io::{BufReader, Cursor};
use std::path::{Path, PathBuf};
use uuid::Uuid;
use walkdir::WalkDir;

use crate::models::{ImageFormatKind, ImageMetadata};
use crate::security::validate_input_image_path;

/// Opens an `ImageReader` with guessed format and generous memory limits (up to 2 GiB)
/// so high-megapixel camera photos do not fail with default allocation limits.
pub fn open_image_reader(path: &Path) -> Result<ImageReader<BufReader<File>>, String> {
    let mut reader = ImageReader::open(path)
        .map_err(|e| format!("Cannot open image: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Unreadable image format: {e}"))?;

    let mut limits = Limits::default();
    limits.max_alloc = Some(2 * 1024 * 1024 * 1024);
    limits.max_image_width = Some(65_535);
    limits.max_image_height = Some(65_535);
    reader.limits(limits);
    Ok(reader)
}

/// Reads EXIF Orientation tag (1..=8) from image bytes if present. Defaults to 1.
pub fn read_exif_orientation(path: &Path) -> u16 {
    let Ok(file) = File::open(path) else {
        return 1;
    };
    let mut reader = BufReader::new(file);
    let Ok(exif) = exif::Reader::new().read_from_container(&mut reader) else {
        return 1;
    };
    if let Some(field) = exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY) {
        if let Some(val) = field.value.get_uint(0) {
            if (1..=8).contains(&val) {
                return val as u16;
            }
        }
    }
    1
}

/// Applies EXIF orientation transform (1..=8) so exported images preserve camera rotation.
pub fn apply_exif_orientation(img: DynamicImage, orientation: u16) -> DynamicImage {
    match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    }
}

/// Inspects metadata using fast header parsing where possible and generates a compact thumbnail.
pub fn inspect_image_metadata(path: &Path, relative_path: Option<String>) -> Result<ImageMetadata, String> {
    let (canonical, fmt) = validate_input_image_path(path).map_err(|e| e.to_string())?;
    let meta = fs::metadata(&canonical).map_err(|e| format!("Failed to stat file: {e}"))?;
    let file_size = meta.len();

    let orientation = read_exif_orientation(&canonical);

    // Header-only dimension check first to validate readable image without full decode
    let reader = open_image_reader(&canonical)?;

    let (raw_w, raw_h) = reader
        .into_dimensions()
        .map_err(|e| format!("Corrupted or invalid image header: {e}"))?;

    // Account for EXIF 90/270 degree rotations in reported display dimensions
    let (width, height) = if matches!(orientation, 5 | 6 | 7 | 8) {
        (raw_h, raw_w)
    } else {
        (raw_w, raw_h)
    };

    let filename = canonical
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown")
        .to_string();

    let (thumbnail_url, has_alpha) = generate_thumbnail_data_uri(&canonical, orientation, 220)?;

    Ok(ImageMetadata {
        id: Uuid::new_v4().to_string(),
        path: canonical.to_string_lossy().to_string(),
        relative_path: relative_path.unwrap_or_else(|| filename.clone()),
        filename,
        format: fmt,
        width,
        height,
        file_size,
        exif_orientation: orientation,
        has_alpha,
        thumbnail_url,
    })
}

/// Generates a compact JPEG/PNG data URI thumbnail (<= max_edge px) and releases the full image immediately.
pub fn generate_thumbnail_data_uri(
    path: &Path,
    orientation: u16,
    max_edge: u32,
) -> Result<(String, bool), String> {
    let decoded = open_image_reader(path)
        .map_err(|e| format!("Failed to open image for thumbnail: {e}"))?
        .decode()
        .map_err(|e| format!("Corrupted image data: {e}"))?;

    let has_alpha = decoded.color().has_alpha();
    let oriented = apply_exif_orientation(decoded, orientation);
    let (w, h) = oriented.dimensions();
    let thumb = if w > max_edge || h > max_edge {
        oriented.thumbnail(max_edge, max_edge)
    } else {
        oriented
    };

    let mut buf = Cursor::new(Vec::new());
    let mime = if has_alpha {
        thumb
            .write_to(&mut buf, ImageFormat::Png)
            .map_err(|e| format!("Failed to encode PNG thumbnail: {e}"))?;
        "image/png"
    } else {
        let rgb = thumb.to_rgb8();
        let enc = jpeg_encoder::Encoder::new(&mut buf, 75);
        enc.encode(
            rgb.as_raw(),
            rgb.width() as u16,
            rgb.height() as u16,
            jpeg_encoder::ColorType::Rgb,
        )
        .map_err(|e| format!("Failed to encode JPEG thumbnail: {e}"))?;
        "image/jpeg"
    };

    let encoded = BASE64.encode(buf.into_inner());
    Ok((format!("data:{mime};base64,{encoded}"), has_alpha))
}

/// Scans a folder for supported image files (JPG/JPEG/PNG/WebP), optionally including subfolders.
pub fn scan_folder_for_images(folder: &Path, include_subfolders: bool) -> Result<Vec<(PathBuf, String)>, String> {
    if !folder.is_dir() {
        return Err(format!("Not a directory: {}", folder.display()));
    }

    let walker = if include_subfolders {
        WalkDir::new(folder).follow_links(false)
    } else {
        WalkDir::new(folder).max_depth(1).follow_links(false)
    };

    let mut found = Vec::new();
    for entry in walker.into_iter().filter_map(Result::ok) {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if ImageFormatKind::from_extension(ext).is_some() {
                let rel = path
                    .strip_prefix(folder)
                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_else(|_| {
                        path.file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("image")
                            .to_string()
                    });
                found.push((path.to_path_buf(), rel));
            }
        }
    }

    Ok(found)
}
