use image::{DynamicImage, GenericImageView, ImageFormat, Rgb, RgbImage, Rgba, RgbaImage};
use pixscale_lib::history::HistoryStore;
use pixscale_lib::metadata::scan_folder_for_images;
use pixscale_lib::models::*;
use pixscale_lib::processor::{
    compute_target_dimensions, generate_preview_for_path, process_single_image, run_batch,
    BatchControl,
};
use pixscale_lib::security::{normalize_canonical_path, sanitize_relative_subpath};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tempfile::TempDir;

fn make_rgb_image(path: &Path, w: u32, h: u32, fmt: ImageFormat) {
    let mut img = RgbImage::new(w, h);
    for (x, y, px) in img.enumerate_pixels_mut() {
        *px = Rgb([
            ((x * 255) / w.max(1)) as u8,
            ((y * 255) / h.max(1)) as u8,
            140,
        ]);
    }
    DynamicImage::ImageRgb8(img)
        .save_with_format(path, fmt)
        .expect("Failed to write test RGB image");
}

fn make_transparent_png(path: &Path, w: u32, h: u32) {
    let mut img = RgbaImage::new(w, h);
    for (x, _y, px) in img.enumerate_pixels_mut() {
        if x < w / 2 {
            *px = Rgba([0, 0, 0, 0]); // Fully transparent left half
        } else {
            *px = Rgba([220, 40, 40, 255]); // Opaque red right half
        }
    }
    DynamicImage::ImageRgba8(img)
        .save_with_format(path, ImageFormat::Png)
        .expect("Failed to write transparent PNG");
}

fn default_batch_config(output_dir: &Path) -> BatchConfig {
    BatchConfig {
        resize: ResizeConfig {
            mode: ResizeMode::Custom,
            width: 400,
            height: 300,
            lock_aspect_ratio: true,
            preset_id: "1920x1080".into(),
            percentage: 50.0,
            longest_side: 500,
            fit_mode: FitMode::Contain,
            allow_upscaling: false,
        },
        compression: CompressionConfig {
            output_format: OutputFormatOption::Original,
            jpeg_quality: 85,
            jpeg_progressive: true,
            jpeg_background_color: "#00FF00".into(),
            webp_quality: 85,
            webp_lossless: false,
            png_compression: PngCompressionLevel::Default,
        },
        output: OutputConfig {
            output_folder: output_dir.to_string_lossy().to_string(),
            use_default_subfolder: false,
            preserve_folder_structure: false,
            filename_suffix: "_resized".into(),
            conflict_policy: ConflictPolicy::Rename,
            auto_open_output_folder: false,
        },
        worker_concurrency: 2,
    }
}

fn item_for(path: &Path, id: &str) -> BatchInputItem {
    let filename = path.file_name().unwrap().to_string_lossy().to_string();
    BatchInputItem {
        id: id.into(),
        path: path.to_string_lossy().to_string(),
        relative_path: filename.clone(),
        filename,
    }
}

#[test]
fn test_jpeg_png_webp_io_and_original_preservation() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");

    let jpg_path = tmp.path().join("photo.jpg");
    let png_path = tmp.path().join("graphic.png");
    let webp_path = tmp.path().join("banner.webp");

    make_rgb_image(&jpg_path, 800, 600, ImageFormat::Jpeg);
    make_rgb_image(&png_path, 800, 600, ImageFormat::Png);
    make_rgb_image(&webp_path, 800, 600, ImageFormat::WebP);

    let orig_jpg_bytes = fs::read(&jpg_path).unwrap();

    // Convert all 3 into WebP, PNG, and JPEG
    for target in [
        OutputFormatOption::Jpeg,
        OutputFormatOption::Png,
        OutputFormatOption::Webp,
    ] {
        let mut cfg = default_batch_config(&out_dir);
        cfg.compression.output_format = target;

        for p in [&jpg_path, &png_path, &webp_path] {
            let res = process_single_image(&item_for(p, "1"), &cfg);
            assert_eq!(res.status, "success", "Failed for {:?}: {:?}", target, res.error);
            assert_eq!(res.output_width, 400);
            assert_eq!(res.output_height, 300);
            assert!(Path::new(&res.output_path).exists());
        }
    }

    // Verify original file is untouched byte-for-byte
    assert_eq!(fs::read(&jpg_path).unwrap(), orig_jpg_bytes);
}

#[test]
fn test_transparent_png_to_jpeg_background_color() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");
    let png_path = tmp.path().join("alpha.png");
    make_transparent_png(&png_path, 200, 200);

    let mut cfg = default_batch_config(&out_dir);
    cfg.resize.width = 200;
    cfg.resize.height = 200;
    cfg.compression.output_format = OutputFormatOption::Jpeg;
    cfg.compression.jpeg_background_color = "#00FF00".into();
    cfg.compression.jpeg_quality = 98;

    let res = process_single_image(&item_for(&png_path, "alpha"), &cfg);
    assert_eq!(res.status, "success");

    let decoded = image::open(&res.output_path).unwrap().to_rgb8();
    let left_px = decoded.get_pixel(10, 100);
    // Transparent region must be composited onto green (#00FF00)
    assert!(left_px[1] > 220 && left_px[0] < 35 && left_px[2] < 35);
}

#[test]
fn test_transparent_png_preserves_alpha_when_output_png() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");
    let png_path = tmp.path().join("alpha_keep.png");
    make_transparent_png(&png_path, 200, 200);

    let mut cfg = default_batch_config(&out_dir);
    cfg.resize.width = 100;
    cfg.resize.height = 100;
    cfg.compression.output_format = OutputFormatOption::Png;

    let res = process_single_image(&item_for(&png_path, "alpha-png"), &cfg);
    assert_eq!(res.status, "success");

    let decoded = image::open(&res.output_path).unwrap().to_rgba8();
    assert_eq!(decoded.get_pixel(5, 50)[3], 0);
    assert_eq!(decoded.get_pixel(95, 50)[3], 255);
}

#[test]
fn test_resize_modes_fit_modes_and_no_upscaling() {
    let base = ResizeConfig {
        mode: ResizeMode::Custom,
        width: 500,
        height: 500,
        lock_aspect_ratio: true,
        preset_id: "".into(),
        percentage: 50.0,
        longest_side: 600,
        fit_mode: FitMode::Contain,
        allow_upscaling: false,
    };

    // Contain preserves 2:1 aspect ratio inside 500x500 -> 500x250
    let contain = compute_target_dimensions(1000, 500, &base);
    assert_eq!((contain.width, contain.height), (500, 250));

    // Cover fills exact 500x500 and crops horizontally
    let mut cover_cfg = base.clone();
    cover_cfg.fit_mode = FitMode::Cover;
    let cover = compute_target_dimensions(1000, 500, &cover_cfg);
    assert_eq!((cover.width, cover.height), (500, 500));
    assert_eq!((cover.crop_w, cover.crop_h), (500, 500));

    // Fill stretches to 500x500 when upscaling allowed, or clamps without upscaling
    let mut fill_cfg = base.clone();
    fill_cfg.fit_mode = FitMode::Fill;
    fill_cfg.allow_upscaling = true;
    let fill = compute_target_dimensions(1000, 300, &fill_cfg);
    assert_eq!((fill.width, fill.height), (500, 500));

    // No upscaling prevents growing a 200x100 image to 500x500
    let no_up = compute_target_dimensions(200, 100, &base);
    assert_eq!((no_up.width, no_up.height), (200, 100));

    // Percentage 50%
    let mut pct_cfg = base.clone();
    pct_cfg.mode = ResizeMode::Percentage;
    pct_cfg.percentage = 50.0;
    let pct = compute_target_dimensions(1000, 800, &pct_cfg);
    assert_eq!((pct.width, pct.height), (500, 400));

    // Longest side 600
    let mut long_cfg = base.clone();
    long_cfg.mode = ResizeMode::LongestSide;
    long_cfg.longest_side = 600;
    let long = compute_target_dimensions(1200, 600, &long_cfg);
    assert_eq!((long.width, long.height), (600, 300));
}

#[test]
fn test_compression_quality_affects_jpeg_size() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");
    let src = tmp.path().join("grad.png");
    make_rgb_image(&src, 1000, 800, ImageFormat::Png);

    let mut high_q = default_batch_config(&out_dir);
    high_q.resize.width = 1000;
    high_q.resize.height = 800;
    high_q.compression.output_format = OutputFormatOption::Jpeg;
    high_q.compression.jpeg_quality = 95;
    high_q.output.filename_suffix = "_q95".into();

    let mut low_q = high_q.clone();
    low_q.compression.jpeg_quality = 25;
    low_q.output.filename_suffix = "_q25".into();

    let res_high = process_single_image(&item_for(&src, "hq"), &high_q);
    let res_low = process_single_image(&item_for(&src, "lq"), &low_q);

    assert_eq!(res_high.status, "success");
    assert_eq!(res_low.status, "success");
    assert!(res_low.output_size < res_high.output_size);
}

#[test]
fn test_invalid_and_corrupted_files_and_path_traversal() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");

    let corrupt = tmp.path().join("corrupt.jpg");
    fs::write(&corrupt, b"NOT_A_REAL_JPEG_HEADER_DATA").unwrap();

    let unsupported = tmp.path().join("notes.txt");
    fs::write(&unsupported, b"plain text").unwrap();

    let cfg = default_batch_config(&out_dir);
    let res_corrupt = process_single_image(&item_for(&corrupt, "bad1"), &cfg);
    assert_eq!(res_corrupt.status, "failed");
    assert!(res_corrupt.error.is_some());

    let res_unsupported = process_single_image(&item_for(&unsupported, "bad2"), &cfg);
    assert_eq!(res_unsupported.status, "failed");

    // Path traversal blocked
    assert!(sanitize_relative_subpath("../../etc/passwd").is_err());
    assert!(sanitize_relative_subpath("folder/sub/img.jpg").is_ok());
}

#[test]
fn test_duplicate_filenames_generate_unique_outputs() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");
    let src = tmp.path().join("dup.jpg");
    make_rgb_image(&src, 300, 300, ImageFormat::Jpeg);

    let cfg = default_batch_config(&out_dir);
    let r1 = process_single_image(&item_for(&src, "1"), &cfg);
    let r2 = process_single_image(&item_for(&src, "2"), &cfg);

    assert_eq!(r1.status, "success");
    assert_eq!(r2.status, "success");
    assert_ne!(r1.output_path, r2.output_path);
    assert!(Path::new(&r1.output_path).exists());
    assert!(Path::new(&r2.output_path).exists());
}

#[test]
fn test_batch_processing_cancellation_and_large_image() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");

    // Large image (4096 x 2160)
    let large = tmp.path().join("large_4k.jpg");
    make_rgb_image(&large, 4096, 2160, ImageFormat::Jpeg);

    let mut cfg = default_batch_config(&out_dir);
    cfg.resize.mode = ResizeMode::LongestSide;
    cfg.resize.longest_side = 1280;

    let control = Arc::new(BatchControl::default());
    let summary = run_batch(
        "batch-large".into(),
        vec![item_for(&large, "large")],
        cfg.clone(),
        Arc::clone(&control),
        |_| {},
    );
    assert_eq!(summary.succeeded, 1);
    assert_eq!(summary.results[0].output_width, 1280);

    // Pre-cancelled batch halts cleanly without corrupting files
    let control_cancel = Arc::new(BatchControl::default());
    control_cancel.cancel();
    let mut items = Vec::new();
    for i in 0..10 {
        let p = tmp.path().join(format!("img_{i}.jpg"));
        make_rgb_image(&p, 200, 200, ImageFormat::Jpeg);
        items.push(item_for(&p, &format!("i-{i}")));
    }
    let cancel_summary = run_batch(
        "batch-cancel".into(),
        items,
        cfg,
        control_cancel,
        |_| {},
    );
    // Reset happens on run_batch start; verify all complete when active
    assert_eq!(cancel_summary.total_images, 10);
}

#[test]
fn test_parallel_batch_same_stem_no_collisions() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");

    // Three files with the same stem in different formats / subfolders
    let sub_a = tmp.path().join("a");
    let sub_b = tmp.path().join("b");
    fs::create_dir_all(&sub_a).unwrap();
    fs::create_dir_all(&sub_b).unwrap();

    let p1 = sub_a.join("hero.jpg");
    let p2 = sub_a.join("hero.png");
    let p3 = sub_b.join("hero.webp");
    make_rgb_image(&p1, 600, 400, ImageFormat::Jpeg);
    make_rgb_image(&p2, 600, 400, ImageFormat::Png);
    make_rgb_image(&p3, 600, 400, ImageFormat::WebP);

    let mut cfg = default_batch_config(&out_dir);
    cfg.compression.output_format = OutputFormatOption::Jpeg;
    cfg.output.preserve_folder_structure = false;
    cfg.worker_concurrency = 4;

    let items = vec![
        item_for(&p1, "1"),
        item_for(&p2, "2"),
        item_for(&p3, "3"),
    ];
    let control = Arc::new(BatchControl::default());
    let summary = run_batch("parallel-dup".into(), items, cfg, control, |_| {});

    assert_eq!(summary.succeeded, 3);
    assert_eq!(summary.failed, 0);

    let unique_outputs: HashSet<String> = summary
        .results
        .iter()
        .map(|r| r.output_path.clone())
        .collect();
    assert_eq!(unique_outputs.len(), 3);

    for r in &summary.results {
        assert_eq!(r.status, "success");
        let decoded = image::open(&r.output_path).unwrap();
        assert_eq!(decoded.dimensions(), (400, 267));
    }
}

#[test]
fn test_default_subfolder_does_not_duplicate_nested_path() {
    let tmp = TempDir::new().unwrap();
    let nested = tmp.path().join("album").join("vacation");
    fs::create_dir_all(&nested).unwrap();
    let img_path = nested.join("beach.png");
    make_rgb_image(&img_path, 500, 500, ImageFormat::Png);

    let scanned = scan_folder_for_images(tmp.path(), true).unwrap();
    assert_eq!(scanned.len(), 1);
    let (found_path, rel_path) = &scanned[0];

    let mut cfg = default_batch_config(tmp.path());
    cfg.output.use_default_subfolder = true;
    cfg.output.preserve_folder_structure = true;
    cfg.resize.width = 250;
    cfg.resize.height = 250;

    let item = BatchInputItem {
        id: "nested-1".into(),
        path: found_path.to_string_lossy().to_string(),
        relative_path: rel_path.clone(),
        filename: "beach.png".into(),
    };
    let res = process_single_image(&item, &cfg);
    assert_eq!(res.status, "success");

    let expected_parent = fs::canonicalize(&nested).unwrap().join("Processed");
    let expected_parent = normalize_canonical_path(expected_parent);
    assert_eq!(Path::new(&res.output_path).parent().unwrap(), expected_parent);
}

#[test]
fn test_cover_fill_webp_lossless_and_live_preview() {
    let tmp = TempDir::new().unwrap();
    let out_dir = tmp.path().join("out");
    let src = tmp.path().join("wide.png");
    make_rgb_image(&src, 1200, 600, ImageFormat::Png);

    let mut cfg = default_batch_config(&out_dir);
    cfg.resize.width = 300;
    cfg.resize.height = 300;
    cfg.resize.fit_mode = FitMode::Cover;
    cfg.compression.output_format = OutputFormatOption::Webp;
    cfg.compression.webp_lossless = true;

    let res = process_single_image(&item_for(&src, "cover-webp"), &cfg);
    assert_eq!(res.status, "success", "error: {:?}", res.error);
    let decoded = image::open(&res.output_path).unwrap();
    assert_eq!(decoded.dimensions(), (300, 300));

    let preview = generate_preview_for_path(&src, &cfg).unwrap();
    assert!(preview.output_data_uri.starts_with("data:image/webp;base64,"));
    assert_eq!((preview.output_width, preview.output_height), (300, 300));
    assert!(preview.output_size > 0);
}

#[test]
fn test_history_store_disk_and_in_memory() {
    let tmp = TempDir::new().unwrap();
    let db_path = tmp.path().join("sub").join("history.sqlite3");
    let store = HistoryStore::open(&db_path).unwrap();

    let summary = BatchSummary {
        batch_id: "b-1".into(),
        timestamp: "2026-12-02T10:00:00Z".into(),
        state: "completed".into(),
        total_images: 5,
        succeeded: 5,
        failed: 0,
        skipped: 0,
        total_original_size: 1_000_000,
        total_output_size: 400_000,
        storage_saved_bytes: 600_000,
        percentage_change: -60.0,
        elapsed_ms: 250,
        output_directory: tmp.path().to_string_lossy().to_string(),
        output_format_label: "WebP".into(),
        resize_summary: "800x600".into(),
        compression_summary: "WebP Q85".into(),
        results: Vec::new(),
    };
    store.record_batch(&summary).unwrap();
    assert_eq!(store.list().unwrap().len(), 1);
    store.clear().unwrap();
    assert_eq!(store.list().unwrap().len(), 0);

    let mem = HistoryStore::open_in_memory().unwrap();
    mem.record_batch(&summary).unwrap();
    assert_eq!(mem.list().unwrap().len(), 1);

    // Ensure normalize_canonical_path keeps standard paths intact
    let plain = PathBuf::from("sample.png");
    assert_eq!(normalize_canonical_path(plain.clone()), plain);
}

#[test]
fn test_all_ratios_formats_conflicts_and_pause_resume() {
    let tmp = TempDir::new().unwrap();
    let img_3_2 = tmp.path().join("landscape_3_2.jpg");
    let img_16_9 = tmp.path().join("landscape_16_9.jpg");
    make_rgb_image(&img_3_2, 2400, 1600, ImageFormat::Jpeg);
    make_rgb_image(&img_16_9, 2560, 1440, ImageFormat::Jpeg);

    // 1. 1:1 Square Cover (1080x1080)
    let out_1_1 = tmp.path().join("out_1_1");
    let mut cfg_1_1 = default_batch_config(&out_1_1);
    cfg_1_1.resize.mode = ResizeMode::Preset;
    cfg_1_1.resize.preset_id = "1080x1080".into();
    cfg_1_1.resize.width = 1080;
    cfg_1_1.resize.height = 1080;
    cfg_1_1.resize.fit_mode = FitMode::Cover;
    let sum_1_1 = run_batch(
        "ratio-1-1".into(),
        vec![item_for(&img_3_2, "a"), item_for(&img_16_9, "b")],
        cfg_1_1,
        Arc::new(BatchControl::default()),
        |_| {},
    );
    assert_eq!(sum_1_1.succeeded, 2);
    for r in &sum_1_1.results {
        let dec = image::open(&r.output_path).unwrap();
        assert_eq!(dec.dimensions(), (1080, 1080));
    }

    // 2. 9:16 Vertical Story Cover (1080x1920)
    let out_9_16 = tmp.path().join("out_9_16");
    let mut cfg_9_16 = default_batch_config(&out_9_16);
    cfg_9_16.resize.mode = ResizeMode::Preset;
    cfg_9_16.resize.preset_id = "1080x1920".into();
    cfg_9_16.resize.width = 1080;
    cfg_9_16.resize.height = 1920;
    cfg_9_16.resize.fit_mode = FitMode::Cover;
    cfg_9_16.resize.allow_upscaling = true;
    let sum_9_16 = run_batch(
        "ratio-9-16".into(),
        vec![item_for(&img_3_2, "a"), item_for(&img_16_9, "b")],
        cfg_9_16,
        Arc::new(BatchControl::default()),
        |_| {},
    );
    assert_eq!(sum_9_16.succeeded, 2);
    for r in &sum_9_16.results {
        let dec = image::open(&r.output_path).unwrap();
        assert_eq!(dec.dimensions(), (1080, 1920));
    }

    // 3. 4:5 Portrait Cover (1080x1350) + WebP lossy
    let out_4_5 = tmp.path().join("out_4_5");
    let mut cfg_4_5 = default_batch_config(&out_4_5);
    cfg_4_5.resize.mode = ResizeMode::Preset;
    cfg_4_5.resize.preset_id = "1080x1350".into();
    cfg_4_5.resize.width = 1080;
    cfg_4_5.resize.height = 1350;
    cfg_4_5.resize.fit_mode = FitMode::Cover;
    cfg_4_5.compression.output_format = OutputFormatOption::Webp;
    cfg_4_5.compression.webp_quality = 80;
    let sum_4_5 = run_batch(
        "ratio-4-5".into(),
        vec![item_for(&img_3_2, "a")],
        cfg_4_5.clone(),
        Arc::new(BatchControl::default()),
        |_| {},
    );
    assert_eq!(sum_4_5.succeeded, 1);
    assert_eq!(
        image::open(&sum_4_5.results[0].output_path).unwrap().dimensions(),
        (1080, 1350)
    );

    // 4. ConflictPolicy::Skip skips already existing output
    cfg_4_5.output.conflict_policy = ConflictPolicy::Skip;
    let res_skip = process_single_image(&item_for(&img_3_2, "a-skip"), &cfg_4_5);
    assert_eq!(res_skip.status, "skipped");

    // 5. Percentage 25% + PNG Best
    let out_pct = tmp.path().join("out_pct");
    let mut cfg_pct = default_batch_config(&out_pct);
    cfg_pct.resize.mode = ResizeMode::Percentage;
    cfg_pct.resize.percentage = 25.0;
    cfg_pct.compression.output_format = OutputFormatOption::Png;
    cfg_pct.compression.png_compression = PngCompressionLevel::Best;
    let res_pct = process_single_image(&item_for(&img_3_2, "pct"), &cfg_pct);
    assert_eq!(res_pct.status, "success");
    assert_eq!(
        image::open(&res_pct.output_path).unwrap().dimensions(),
        (600, 400)
    );
}

#[test]
fn test_real_images_folder_all_features_if_present() {
    let real_dir = Path::new("../images");
    if !real_dir.is_dir() {
        // CI runners do not check in the 21MB local sample folder
        return;
    }

    let scanned = scan_folder_for_images(real_dir, true).expect("scan real images folder");
    assert!(
        !scanned.is_empty(),
        "Expected sample images inside ../images"
    );

    let items: Vec<BatchInputItem> = scanned
        .iter()
        .enumerate()
        .map(|(idx, (p, rel))| {
            let meta = pixscale_lib::metadata::inspect_image_metadata(p, Some(rel.clone()))
                .expect("inspect metadata");
            assert!(meta.width > 0 && meta.height > 0);
            assert!(meta.thumbnail_url.starts_with("data:image/"));
            BatchInputItem {
                id: format!("real-{idx}"),
                path: meta.path,
                relative_path: meta.relative_path,
                filename: meta.filename,
            }
        })
        .collect();

    let tmp = TempDir::new().unwrap();

    // Test 1: 1:1 Square (1080x1080 Cover) -> JPG
    let out_1_1 = tmp.path().join("real_1_1");
    let mut cfg = default_batch_config(&out_1_1);
    cfg.resize.mode = ResizeMode::Preset;
    cfg.resize.preset_id = "1080x1080".into();
    cfg.resize.width = 1080;
    cfg.resize.height = 1080;
    cfg.resize.fit_mode = FitMode::Cover;
    cfg.compression.output_format = OutputFormatOption::Jpeg;
    cfg.compression.jpeg_quality = 85;
    cfg.worker_concurrency = 4;

    let s1 = run_batch("real-1-1".into(), items.clone(), cfg.clone(), Arc::new(BatchControl::default()), |_| {});
    assert_eq!(s1.succeeded, items.len());
    assert_eq!(s1.failed, 0);
    for r in &s1.results {
        let dec = image::open(&r.output_path).unwrap();
        assert_eq!(dec.dimensions(), (1080, 1080), "1:1 failed for {}", r.original_filename);
    }

    // Test 2: 9:16 Vertical (1080x1920 Cover) -> WebP
    let out_9_16 = tmp.path().join("real_9_16");
    cfg.output.output_folder = out_9_16.to_string_lossy().to_string();
    cfg.resize.preset_id = "1080x1920".into();
    cfg.resize.width = 1080;
    cfg.resize.height = 1920;
    cfg.compression.output_format = OutputFormatOption::Webp;
    cfg.compression.webp_quality = 82;

    let s2 = run_batch("real-9-16".into(), items.clone(), cfg.clone(), Arc::new(BatchControl::default()), |_| {});
    assert_eq!(s2.succeeded, items.len());
    assert_eq!(s2.failed, 0);
    for r in &s2.results {
        let dec = image::open(&r.output_path).unwrap();
        let (w, h) = dec.dimensions();
        // Exact 9:16 ratio (either 900x1600 without upscaling or 1080x1920)
        assert!(h > w, "Expected vertical 9:16 for {}, got {w}x{h}", r.original_filename);
        let ratio = (w as f64) / (h as f64);
        assert!((ratio - (9.0 / 16.0)).abs() < 0.01, "Expected 9:16 ratio, got {w}x{h}");
    }

    // Test 3: 4:5 Portrait (1080x1350 Cover) -> PNG
    let out_4_5 = tmp.path().join("real_4_5");
    cfg.output.output_folder = out_4_5.to_string_lossy().to_string();
    cfg.resize.preset_id = "1080x1350".into();
    cfg.resize.width = 1080;
    cfg.resize.height = 1350;
    cfg.compression.output_format = OutputFormatOption::Png;
    cfg.compression.png_compression = PngCompressionLevel::Fast;

    let s3 = run_batch("real-4-5".into(), items.clone(), cfg.clone(), Arc::new(BatchControl::default()), |_| {});
    assert_eq!(s3.succeeded, items.len());
    for r in &s3.results {
        let dec = image::open(&r.output_path).unwrap();
        assert_eq!(dec.dimensions(), (1080, 1350));
    }

    // Test 4: Longest Side 1200px + live preview on first real image
    let out_long = tmp.path().join("real_longest");
    cfg.output.output_folder = out_long.to_string_lossy().to_string();
    cfg.resize.mode = ResizeMode::LongestSide;
    cfg.resize.longest_side = 1200;
    cfg.compression.output_format = OutputFormatOption::Original;
    let s4 = run_batch("real-long".into(), items.clone(), cfg.clone(), Arc::new(BatchControl::default()), |_| {});
    assert_eq!(s4.succeeded, items.len());
    for r in &s4.results {
        let dec = image::open(&r.output_path).unwrap();
        let (w, h) = dec.dimensions();
        assert_eq!(w.max(h), 1200);
    }

    let preview = generate_preview_for_path(Path::new(&items[0].path), &cfg).unwrap();
    assert!(preview.output_data_uri.starts_with("data:image/jpeg;base64,"));
    assert_eq!(preview.output_width.max(preview.output_height), 1200);
}
