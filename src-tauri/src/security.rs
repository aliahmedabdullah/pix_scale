use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use thiserror::Error;

use crate::models::{ConflictPolicy, ImageFormatKind};

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("Invalid file path: {0}")]
    InvalidPath(String),
    #[error("Path traversal detected in relative path: {0}")]
    PathTraversal(String),
    #[error("Unsupported file extension: {0}")]
    UnsupportedExtension(String),
    #[error("Refused to overwrite original source image: {0}")]
    OriginalOverwritePrevented(String),
    #[error("I/O permission or filesystem error: {0}")]
    Io(#[from] std::io::Error),
}

/// Strips the Windows `\\?\` extended-length path prefix returned by `std::fs::canonicalize()`
/// so paths remain compatible with Windows Explorer, WebView2 asset URLs, and UI display.
pub fn normalize_canonical_path(path: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        if let Some(s) = path.to_str() {
            if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
                return PathBuf::from(format!(r"\\{rest}"));
            }
            if let Some(rest) = s.strip_prefix(r"\\?\") {
                return PathBuf::from(rest);
            }
        }
    }
    path
}

/// Canonicalizes and validates that a source path exists, is a regular file,
/// and has an allowed image extension (jpg, jpeg, png, webp).
pub fn validate_input_image_path(path: &Path) -> Result<(PathBuf, ImageFormatKind), SecurityError> {
    if path.as_os_str().is_empty() {
        return Err(SecurityError::InvalidPath("Path is empty".into()));
    }

    let canonical = normalize_canonical_path(fs::canonicalize(path)?);
    if !canonical.is_file() {
        return Err(SecurityError::InvalidPath(format!(
            "{} is not a regular file",
            canonical.display()
        )));
    }

    let ext = canonical
        .extension()
        .and_then(|s| s.to_str())
        .ok_or_else(|| SecurityError::UnsupportedExtension("missing extension".into()))?;

    let fmt = ImageFormatKind::from_extension(ext)
        .ok_or_else(|| SecurityError::UnsupportedExtension(ext.to_string()))?;

    Ok((canonical, fmt))
}

/// Sanitizes a relative subdirectory path to prevent `..`, root prefixes, or Windows drive prefixes.
pub fn sanitize_relative_subpath(rel: &str) -> Result<PathBuf, SecurityError> {
    let mut clean = PathBuf::new();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(SecurityError::PathTraversal(rel.to_string()));
            }
        }
    }
    Ok(clean)
}

/// Sanitizes a user-supplied filename suffix so it cannot inject path separators or illegal chars.
pub fn sanitize_filename_suffix(suffix: &str) -> String {
    suffix
        .chars()
        .filter(|c| {
            !matches!(
                c,
                '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0'
            ) && !c.is_control()
        })
        .collect()
}

fn reservation_key(path: &Path) -> String {
    #[cfg(windows)]
    {
        path.to_string_lossy().to_ascii_lowercase()
    }
    #[cfg(not(windows))]
    {
        path.to_string_lossy().to_string()
    }
}

/// Computes the target output directory and unique output file path, strictly verifying
/// that the destination can never overwrite the original source image.
pub fn resolve_safe_output_path(
    source_canonical: &Path,
    relative_path: &str,
    output_folder: &str,
    use_default_subfolder: bool,
    preserve_folder_structure: bool,
    filename_suffix: &str,
    target_format: ImageFormatKind,
    conflict_policy: ConflictPolicy,
) -> Result<Option<PathBuf>, SecurityError> {
    resolve_safe_output_path_reserved(
        source_canonical,
        relative_path,
        output_folder,
        use_default_subfolder,
        preserve_folder_structure,
        filename_suffix,
        target_format,
        conflict_policy,
        None,
    )
}

/// Same as `resolve_safe_output_path`, plus thread-safe path reservation across parallel batch workers
/// so two files mapping to the same destination filename never race or overwrite each other.
pub fn resolve_safe_output_path_reserved(
    source_canonical: &Path,
    relative_path: &str,
    output_folder: &str,
    use_default_subfolder: bool,
    preserve_folder_structure: bool,
    filename_suffix: &str,
    target_format: ImageFormatKind,
    conflict_policy: ConflictPolicy,
    reserved_paths: Option<&Mutex<HashSet<String>>>,
) -> Result<Option<PathBuf>, SecurityError> {
    let using_default_subfolder = use_default_subfolder || output_folder.trim().is_empty();
    let base_out_dir = if using_default_subfolder {
        let parent = source_canonical.parent().ok_or_else(|| {
            SecurityError::InvalidPath("Source image has no parent directory".into())
        })?;
        parent.join("Processed")
    } else {
        PathBuf::from(output_folder.trim())
    };

    let target_dir = if !using_default_subfolder && preserve_folder_structure && !relative_path.trim().is_empty() {
        let sanitized_rel = sanitize_relative_subpath(relative_path)?;
        if let Some(rel_parent) = sanitized_rel.parent() {
            if !rel_parent.as_os_str().is_empty() {
                base_out_dir.join(rel_parent)
            } else {
                base_out_dir
            }
        } else {
            base_out_dir
        }
    } else {
        base_out_dir
    };

    fs::create_dir_all(&target_dir)?;

    let stem = source_canonical
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");
    let clean_suffix = sanitize_filename_suffix(filename_suffix);
    let ext = target_format.extension();

    let mut guard = reserved_paths.map(|m| match m.lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    });

    let is_taken = |p: &Path, g: &Option<std::sync::MutexGuard<'_, HashSet<String>>>| -> bool {
        if p.exists() {
            return true;
        }
        if let Some(ref set) = g {
            return set.contains(&reservation_key(p));
        }
        false
    };

    let mut candidate = target_dir.join(format!("{stem}{clean_suffix}.{ext}"));

    if is_taken(&candidate, &guard) {
        match conflict_policy {
            ConflictPolicy::Skip => return Ok(None),
            ConflictPolicy::Rename => {
                let mut counter: u32 = 1;
                loop {
                    let next = target_dir.join(format!("{stem}{clean_suffix}_{counter}.{ext}"));
                    if !is_taken(&next, &guard) {
                        candidate = next;
                        break;
                    }
                    counter = counter.saturating_add(1);
                    if counter > 100_000 {
                        return Err(SecurityError::InvalidPath(
                            "Unable to generate unique output filename".into(),
                        ));
                    }
                }
            }
        }
    }

    let normalized = normalize_canonical_path(candidate);
    if let Some(ref mut set) = guard {
        set.insert(reservation_key(&normalized));
    }
    drop(guard);

    // Strict original-file protection: never allow output to match source path
    if let Ok(canon_parent) = fs::canonicalize(&target_dir).map(normalize_canonical_path) {
        if let Some(fname) = normalized.file_name() {
            let full_candidate = canon_parent.join(fname);
            if full_candidate == source_canonical {
                return Err(SecurityError::OriginalOverwritePrevented(
                    full_candidate.display().to_string(),
                ));
            }
        }
    }

    Ok(Some(normalized))
}

/// Parses a `#RRGGBB` hex string into `(r, g, b)`. Defaults to white `(255, 255, 255)` if malformed.
pub fn parse_hex_rgb(hex: &str) -> [u8; 3] {
    let trimmed = hex.trim().trim_start_matches('#');
    if trimmed.len() == 6 {
        if let (Ok(r), Ok(g), Ok(b)) = (
            u8::from_str_radix(&trimmed[0..2], 16),
            u8::from_str_radix(&trimmed[2..4], 16),
            u8::from_str_radix(&trimmed[4..6], 16),
        ) {
            return [r, g, b];
        }
    }
    [255, 255, 255]
}

/// Safely writes bytes to a temporary file inside the target directory and atomically
/// persists it to `dest_path`. If anything fails or drops early, the temp file is cleaned up automatically.
pub fn atomic_write_file(dest_path: &Path, bytes: &[u8]) -> Result<(), SecurityError> {
    use std::io::Write;
    let parent = dest_path.parent().ok_or_else(|| {
        SecurityError::InvalidPath("Destination path has no parent directory".into())
    })?;
    fs::create_dir_all(parent)?;

    let mut tmp = tempfile::Builder::new()
        .prefix(".pixscale_tmp_")
        .tempfile_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(dest_path).map_err(|e| SecurityError::Io(e.error))?;
    Ok(())
}
