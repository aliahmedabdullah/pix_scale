import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type {
  AppSettings,
  BatchConfig,
  CompressionConfig,
  DimensionPreset,
  ImageFormat,
  QueuedImage,
  ResizeConfig,
} from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const BUILTIN_PRESETS: DimensionPreset[] = [
  { id: '1920x1080', label: 'Full HD (16:9)', width: 1920, height: 1080, category: 'Desktop / Video' },
  { id: '1600x900', label: 'HD+ (16:9)', width: 1600, height: 900, category: 'Desktop / Web' },
  { id: '1280x720', label: 'HD (16:9)', width: 1280, height: 720, category: 'Web / Video' },
  { id: '1080x1080', label: 'Square Feed (1:1)', width: 1080, height: 1080, category: 'Social' },
  { id: '1080x1350', label: 'Portrait Feed (4:5)', width: 1080, height: 1350, category: 'Social' },
  { id: '1080x1920', label: 'Vertical Story (9:16)', width: 1080, height: 1920, category: 'Social' },
  { id: '800x800', label: 'E-Commerce Square', width: 800, height: 800, category: 'Product' },
  { id: '512x512', label: 'App Icon / Avatar', width: 512, height: 512, category: 'Icon' },
  { id: '256x256', label: 'Thumbnail Square', width: 256, height: 256, category: 'Thumbnail' },
];

export const PERCENTAGE_OPTIONS = [25, 50, 75, 100, 150, 200];

export function getDefaultConcurrency(): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 4;
  return Math.max(1, Math.min(8, Math.floor(cores / 2) || 2));
}

export function getDefaultSettings(): AppSettings {
  return {
    defaultOutputFolder: 'OriginalFolder/Processed/',
    defaultOutputFormat: 'original',
    defaultJpegQuality: 85,
    defaultWebpQuality: 85,
    defaultResizeMode: 'custom',
    defaultWidth: 1920,
    defaultHeight: 1080,
    defaultFilenameSuffix: '_resized',
    workerConcurrency: getDefaultConcurrency(),
    includeSubfolders: true,
    theme: 'dark',
    autoOpenOutputFolder: false,
    customPresets: [],
  };
}

export function settingsToBatchConfig(settings: AppSettings): BatchConfig {
  return {
    resize: {
      mode: settings.defaultResizeMode,
      width: settings.defaultWidth,
      height: settings.defaultHeight,
      lockAspectRatio: true,
      presetId: '1920x1080',
      percentage: 50,
      longestSide: 2048,
      fitMode: 'contain',
      allowUpscaling: false,
    },
    compression: {
      outputFormat: settings.defaultOutputFormat,
      jpegQuality: settings.defaultJpegQuality,
      jpegProgressive: true,
      jpegBackgroundColor: '#FFFFFF',
      webpQuality: settings.defaultWebpQuality,
      webpLossless: false,
      pngCompression: 'default',
    },
    output: {
      outputFolder: settings.defaultOutputFolder === 'OriginalFolder/Processed/' ? '' : settings.defaultOutputFolder,
      useDefaultSubfolder: !settings.defaultOutputFolder || settings.defaultOutputFolder === 'OriginalFolder/Processed/',
      preserveFolderStructure: true,
      filenameSuffix: settings.defaultFilenameSuffix,
      conflictPolicy: 'rename',
      autoOpenOutputFolder: settings.autoOpenOutputFolder,
    },
    workerConcurrency: settings.workerConcurrency,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[i]}`;
}

export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    if (totalSeconds < 10 && ms > 0) {
      return `${(ms / 1000).toFixed(1)}s`;
    }
    return `${seconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remMin = minutes % 60;
  if (hours > 0) {
    return `${hours}h ${remMin}m ${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
}

export function formatFormatLabel(fmt: ImageFormat | 'original'): string {
  switch (fmt) {
    case 'jpeg':
      return 'JPG';
    case 'png':
      return 'PNG';
    case 'webp':
      return 'WebP';
    case 'original':
      return 'Keep Original';
  }
}

export function getExtensionForFormat(fmt: ImageFormat): string {
  switch (fmt) {
    case 'jpeg':
      return 'jpg';
    case 'png':
      return 'png';
    case 'webp':
      return 'webp';
  }
}

export function detectFormatFromName(name: string): ImageFormat | null {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'png') return 'png';
  if (ext === 'webp') return 'webp';
  return null;
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  config: ResizeConfig,
  allPresets: DimensionPreset[]
): { width: number; height: number; cropX: number; cropY: number; cropW: number; cropH: number; upscaled: boolean } {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  let targetW = safeSrcW;
  let targetH = safeSrcH;

  if (config.mode === 'percentage') {
    const scale = Math.max(1, config.percentage) / 100;
    const clampedScale = !config.allowUpscaling && scale > 1 ? 1 : scale;
    targetW = Math.max(1, Math.round(safeSrcW * clampedScale));
    targetH = Math.max(1, Math.round(safeSrcH * clampedScale));
    return {
      width: targetW,
      height: targetH,
      cropX: 0,
      cropY: 0,
      cropW: safeSrcW,
      cropH: safeSrcH,
      upscaled: clampedScale > 1,
    };
  }

  if (config.mode === 'longest_side') {
    const maxEdge = Math.max(1, config.longestSide);
    const currentLongest = Math.max(safeSrcW, safeSrcH);
    if (!config.allowUpscaling && currentLongest <= maxEdge) {
      return {
        width: safeSrcW,
        height: safeSrcH,
        cropX: 0,
        cropY: 0,
        cropW: safeSrcW,
        cropH: safeSrcH,
        upscaled: false,
      };
    }
    const scale = maxEdge / currentLongest;
    targetW = Math.max(1, Math.round(safeSrcW * scale));
    targetH = Math.max(1, Math.round(safeSrcH * scale));
    return {
      width: targetW,
      height: targetH,
      cropX: 0,
      cropY: 0,
      cropW: safeSrcW,
      cropH: safeSrcH,
      upscaled: scale > 1,
    };
  }

  // Custom or Preset
  let reqW = Math.max(1, config.width);
  let reqH = Math.max(1, config.height);

  if (config.mode === 'preset') {
    const preset = allPresets.find((p) => p.id === config.presetId) ?? BUILTIN_PRESETS[0];
    reqW = preset.width;
    reqH = preset.height;
  }

  // Prevent accidental upscaling if disabled
  if (!config.allowUpscaling) {
    if (config.fitMode === 'contain') {
      const scale = Math.min(reqW / safeSrcW, reqH / safeSrcH, 1);
      targetW = Math.max(1, Math.round(safeSrcW * scale));
      targetH = Math.max(1, Math.round(safeSrcH * scale));
      return {
        width: targetW,
        height: targetH,
        cropX: 0,
        cropY: 0,
        cropW: safeSrcW,
        cropH: safeSrcH,
        upscaled: false,
      };
    }
    if (config.fitMode === 'cover') {
      // If requested box is larger than source in either dimension, shrink requested box proportionally so we never upscale
      const maxScale = Math.min(1, safeSrcW / reqW, safeSrcH / reqH);
      const effW = Math.max(1, Math.round(reqW * maxScale));
      const effH = Math.max(1, Math.round(reqH * maxScale));
      const srcRatio = safeSrcW / safeSrcH;
      const dstRatio = effW / effH;
      let cropW = safeSrcW;
      let cropH = safeSrcH;
      if (srcRatio > dstRatio) {
        cropW = Math.round(safeSrcH * dstRatio);
      } else {
        cropH = Math.round(safeSrcW / dstRatio);
      }
      const cropX = Math.floor((safeSrcW - cropW) / 2);
      const cropY = Math.floor((safeSrcH - cropH) / 2);
      return {
        width: effW,
        height: effH,
        cropX,
        cropY,
        cropW: Math.max(1, cropW),
        cropH: Math.max(1, cropH),
        upscaled: false,
      };
    }
    // Fill without upscaling: cap each axis independently
    targetW = Math.min(safeSrcW, reqW);
    targetH = Math.min(safeSrcH, reqH);
    return {
      width: targetW,
      height: targetH,
      cropX: 0,
      cropY: 0,
      cropW: safeSrcW,
      cropH: safeSrcH,
      upscaled: false,
    };
  }

  // Upscaling allowed
  if (config.fitMode === 'contain') {
    const scale = Math.min(reqW / safeSrcW, reqH / safeSrcH);
    targetW = Math.max(1, Math.round(safeSrcW * scale));
    targetH = Math.max(1, Math.round(safeSrcH * scale));
    return {
      width: targetW,
      height: targetH,
      cropX: 0,
      cropY: 0,
      cropW: safeSrcW,
      cropH: safeSrcH,
      upscaled: scale > 1,
    };
  }

  if (config.fitMode === 'cover') {
    const srcRatio = safeSrcW / safeSrcH;
    const dstRatio = reqW / reqH;
    let cropW = safeSrcW;
    let cropH = safeSrcH;
    if (srcRatio > dstRatio) {
      cropW = Math.round(safeSrcH * dstRatio);
    } else {
      cropH = Math.round(safeSrcW / dstRatio);
    }
    const cropX = Math.floor((safeSrcW - cropW) / 2);
    const cropY = Math.floor((safeSrcH - cropH) / 2);
    return {
      width: reqW,
      height: reqH,
      cropX,
      cropY,
      cropW: Math.max(1, cropW),
      cropH: Math.max(1, cropH),
      upscaled: reqW > cropW || reqH > cropH,
    };
  }

  // Fill
  return {
    width: reqW,
    height: reqH,
    cropX: 0,
    cropY: 0,
    cropW: safeSrcW,
    cropH: safeSrcH,
    upscaled: reqW > safeSrcW || reqH > safeSrcH,
  };
}

/**
 * Rough heuristic size estimate range for guidance only.
 * Explicitly returns whether size reduction cannot be guaranteed (e.g. PNG/lossless or high quality).
 */
export function estimateBatchOutput(
  queue: QueuedImage[],
  config: BatchConfig,
  allPresets: DimensionPreset[]
): {
  totalOriginalBytes: number;
  estimatedMinBytes: number;
  estimatedMaxBytes: number;
  cannotGuaranteeReduction: boolean;
  reason?: string;
} {
  let totalOriginalBytes = 0;
  let estMin = 0;
  let estMax = 0;
  let cannotGuaranteeReduction = false;
  let reason: string | undefined;

  for (const img of queue) {
    totalOriginalBytes += img.fileSize;
    const targetFmt: ImageFormat =
      config.compression.outputFormat === 'original'
        ? img.format
        : config.compression.outputFormat;

    const dims = computeTargetDimensions(img.width, img.height, config.resize, allPresets);
    const pixelRatio = (dims.width * dims.height) / Math.max(1, img.width * img.height);
    const pixels = dims.width * dims.height;

    if (targetFmt === 'png') {
      cannotGuaranteeReduction = true;
      reason = 'PNG uses lossless encoding and may produce larger files than lossy JPEG/WebP sources.';
      const bppFactor =
        config.compression.pngCompression === 'best'
          ? 0.9
          : config.compression.pngCompression === 'fast'
            ? 1.35
            : 1.1;
      estMin += Math.round(pixels * 0.45 * bppFactor);
      estMax += Math.round(pixels * 1.45 * bppFactor);
    } else if (targetFmt === 'webp' && config.compression.webpLossless) {
      cannotGuaranteeReduction = true;
      reason = 'Lossless WebP preserves exact pixel data and can exceed original lossy file sizes.';
      estMin += Math.round(pixels * 0.35);
      estMax += Math.round(pixels * 1.15);
    } else {
      const q =
        targetFmt === 'jpeg'
          ? config.compression.jpegQuality
          : config.compression.webpQuality;
      if (q >= 92 || dims.upscaled) {
        cannotGuaranteeReduction = true;
        reason = dims.upscaled
          ? 'Upscaling increases pixel count and may increase file size.'
          : 'Quality above 90% can exceed the original compressed file size.';
      }
      // Quality curve approximation relative to pixel area
      const formatEff = targetFmt === 'webp' ? 0.72 : 1.0;
      const qualityFactor = Math.pow(q / 85, 1.85);
      const base = Math.max(4096, img.fileSize * pixelRatio * qualityFactor * formatEff);
      estMin += Math.round(base * 0.7);
      estMax += Math.round(base * 1.25);
    }
  }

  return {
    totalOriginalBytes,
    estimatedMinBytes: estMin,
    estimatedMaxBytes: estMax,
    cannotGuaranteeReduction,
    reason,
  };
}

export function describeResizeConfig(config: ResizeConfig, allPresets: DimensionPreset[]): string {
  switch (config.mode) {
    case 'custom':
      return `${config.width} × ${config.height} px (${config.fitMode})`;
    case 'preset': {
      const p = allPresets.find((item) => item.id === config.presetId);
      return p ? `${p.width} × ${p.height} px · ${p.label} (${config.fitMode})` : `${config.width} × ${config.height} px`;
    }
    case 'percentage':
      return `${config.percentage}% scale`;
    case 'longest_side':
      return `Max ${config.longestSide} px longest side`;
  }
}

export function describeCompressionConfig(config: CompressionConfig): string {
  if (config.outputFormat === 'jpeg') {
    return `JPG · Q${config.jpegQuality}${config.jpegProgressive ? ' · Progressive' : ''}`;
  }
  if (config.outputFormat === 'webp') {
    return config.webpLossless ? 'WebP · Lossless' : `WebP · Q${config.webpQuality}`;
  }
  if (config.outputFormat === 'png') {
    return `PNG · Lossless (${config.pngCompression})`;
  }
  return `Original format · JPG Q${config.jpegQuality} / WebP Q${config.webpQuality}`;
}

export function buildOutputFilename(
  originalFilename: string,
  suffix: string,
  outputFormat: ImageFormat
): string {
  const dotIdx = originalFilename.lastIndexOf('.');
  const stem = dotIdx > 0 ? originalFilename.slice(0, dotIdx) : originalFilename;
  // Sanitize suffix to prevent path traversal or invalid filename chars
  const cleanSuffix = suffix.replace(/[<>:"/\\|?*\x00-\x1f]/g, '');
  const ext = getExtensionForFormat(outputFormat);
  return `${stem}${cleanSuffix}.${ext}`;
}
