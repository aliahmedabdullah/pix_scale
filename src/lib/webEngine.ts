import JSZip from 'jszip';
import type {
  BatchConfig,
  BatchProgressEvent,
  BatchSummary,
  DimensionPreset,
  ImageFormat,
  ProcessedImageResult,
  QueuedImage,
} from '../types';
import {
  buildOutputFilename,
  computeTargetDimensions,
  describeCompressionConfig,
  describeResizeConfig,
  formatFormatLabel,
} from './utils';
import {
  detectFormatFromMagicBytes,
  detectPngAlphaFromHeader,
  readJpegExifOrientation,
} from './exif';

// Optional local directory handle chosen via File System Access API
let selectedDirectoryHandle: FileSystemDirectoryHandle | null = null;
let selectedDirectoryLabel = '';

// Live batch control state for the offline web engine
let cancelRequested = false;
let pauseRequested = false;
let pauseResolvers: Array<() => void> = [];

export function requestWebBatchPause() {
  pauseRequested = true;
}

export function requestWebBatchResume() {
  pauseRequested = false;
  const resolvers = pauseResolvers;
  pauseResolvers = [];
  resolvers.forEach((fn) => fn());
}

export function requestWebBatchCancel() {
  cancelRequested = true;
  requestWebBatchResume();
}

async function waitIfPaused(): Promise<void> {
  if (!pauseRequested) return;
  await new Promise<void>((resolve) => {
    pauseResolvers.push(resolve);
  });
}

export function getSelectedWebOutputDirLabel(): string {
  return selectedDirectoryLabel;
}

export async function pickWebOutputDirectory(): Promise<string | null> {
  if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      const handle = await picker({ mode: 'readwrite' });
      selectedDirectoryHandle = handle;
      selectedDirectoryLabel = handle.name;
      return handle.name;
    } catch {
      return null;
    }
  }
  return null;
}

export function clearWebOutputDirectory() {
  selectedDirectoryHandle = null;
  selectedDirectoryLabel = '';
}

/**
 * Decodes a File into an ImageBitmap with EXIF orientation automatically respected by modern browsers.
 * Falls back to HTMLImageElement if createImageBitmap fails.
 */
async function decodeImageSource(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Corrupted or unreadable image file'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Inspects a real File object, validates magic bytes, parses EXIF orientation,
 * generates a compact <=220px thumbnail, and frees the full decoded image immediately.
 */
export async function inspectWebFile(
  file: File,
  relativePath?: string
): Promise<{ item?: QueuedImage; error?: string }> {
  try {
    const headerSlice = await file.slice(0, 65536).arrayBuffer();
    const detectedFormat = detectFormatFromMagicBytes(headerSlice);
    if (!detectedFormat) {
      return {
        error: `"${file.name}" is not a valid JPEG, PNG, or WebP image.`,
      };
    }

    const exifOrientation =
      detectedFormat === 'jpeg' ? readJpegExifOrientation(headerSlice) : 1;
    const hasAlpha =
      detectedFormat === 'png'
        ? detectPngAlphaFromHeader(headerSlice)
        : detectedFormat === 'webp';

    const decoded = await decodeImageSource(file);
    try {
      const maxEdge = 220;
      const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height));
      const tw = Math.max(1, Math.round(decoded.width * scale));
      const th = Math.max(1, Math.round(decoded.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(decoded.source, 0, 0, tw, th);

      const thumbMime = hasAlpha ? 'image/png' : 'image/jpeg';
      const thumbnailUrl = canvas.toDataURL(thumbMime, 0.78);

      const rel = relativePath || file.webkitRelativePath || file.name;
      const virtualPath = rel;

      return {
        item: {
          id: crypto.randomUUID(),
          path: virtualPath,
          relativePath: rel,
          filename: file.name,
          format: detectedFormat,
          width: decoded.width,
          height: decoded.height,
          fileSize: file.size,
          exifOrientation,
          hasAlpha,
          thumbnailUrl,
          file,
        },
      };
    } finally {
      decoded.cleanup();
    }
  } catch (err) {
    return {
      error: `Failed to read "${file.name}": ${err instanceof Error ? err.message : 'Corrupted image'}`,
    };
  }
}

/**
 * Recursively collects File entries from a DragEvent DataTransfer (supporting folders & subfolders).
 */
export async function extractDroppedFiles(
  dataTransfer: DataTransfer,
  includeSubfolders: boolean
): Promise<Array<{ file: File; relativePath: string }>> {
  const results: Array<{ file: File; relativePath: string }> = [];

  const readEntry = async (entry: FileSystemEntry, prefix: string, depth: number): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File | null>((resolve) => {
        fileEntry.file(
          (f) => resolve(f),
          () => resolve(null)
        );
      });
      if (file) {
        const rel = prefix ? `${prefix}/${file.name}` : file.name;
        results.push({ file, relativePath: rel });
      }
    } else if (entry.isDirectory) {
      if (depth > 0 && !includeSubfolders) return;
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;

      // readEntries must be called repeatedly until an empty array is returned
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve) => {
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([])
          );
        });
        if (batch.length === 0) break;
        for (const child of batch) {
          await readEntry(child, nextPrefix, depth + 1);
        }
      }
    }
  };

  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => Boolean(e));

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntry(entry, '', 0);
    }
    return results;
  }

  for (const file of Array.from(dataTransfer.files || [])) {
    results.push({ file, relativePath: file.webkitRelativePath || file.name });
  }
  return results;
}

/**
 * High-quality multi-step canvas resize (iterative 50% halving for large downscales to avoid aliasing)
 * plus solid background compositing when encoding to JPEG.
 */
async function renderAndEncodeImage(
  file: File,
  sourceFormat: ImageFormat,
  config: BatchConfig,
  allPresets: DimensionPreset[]
): Promise<{
  blob: Blob;
  origWidth: number;
  origHeight: number;
  outWidth: number;
  outHeight: number;
  targetFormat: ImageFormat;
}> {
  const decoded = await decodeImageSource(file);
  try {
    const origWidth = decoded.width;
    const origHeight = decoded.height;
    const targetFormat: ImageFormat =
      config.compression.outputFormat === 'original'
        ? sourceFormat
        : config.compression.outputFormat;

    const dims = computeTargetDimensions(origWidth, origHeight, config.resize, allPresets);

    // Step 1: Extract cropped region onto an intermediate canvas
    let currentCanvas = document.createElement('canvas');
    currentCanvas.width = dims.cropW;
    currentCanvas.height = dims.cropH;
    const initCtx = currentCanvas.getContext('2d');
    if (!initCtx) throw new Error('Canvas 2D unavailable');

    if (targetFormat === 'jpeg') {
      initCtx.fillStyle = config.compression.jpegBackgroundColor || '#FFFFFF';
      initCtx.fillRect(0, 0, dims.cropW, dims.cropH);
    }
    initCtx.imageSmoothingEnabled = true;
    initCtx.imageSmoothingQuality = 'high';
    initCtx.drawImage(
      decoded.source,
      dims.cropX,
      dims.cropY,
      dims.cropW,
      dims.cropH,
      0,
      0,
      dims.cropW,
      dims.cropH
    );

    // Step 2: Progressive halving downscale when shrinking > 2x for crisp Lanczos-like detail
    let curW = dims.cropW;
    let curH = dims.cropH;
    while (curW * 0.5 > dims.width && curH * 0.5 > dims.height) {
      const nextW = Math.max(dims.width, Math.round(curW * 0.5));
      const nextH = Math.max(dims.height, Math.round(curH * 0.5));
      const stepCanvas = document.createElement('canvas');
      stepCanvas.width = nextW;
      stepCanvas.height = nextH;
      const sCtx = stepCanvas.getContext('2d');
      if (!sCtx) throw new Error('Canvas 2D unavailable');
      if (targetFormat === 'jpeg') {
        sCtx.fillStyle = config.compression.jpegBackgroundColor || '#FFFFFF';
        sCtx.fillRect(0, 0, nextW, nextH);
      }
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(currentCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
      currentCanvas.width = 0;
      currentCanvas.height = 0;
      currentCanvas = stepCanvas;
      curW = nextW;
      curH = nextH;
    }

    // Step 3: Final exact target canvas
    const outCanvas = document.createElement('canvas');
    outCanvas.width = dims.width;
    outCanvas.height = dims.height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D unavailable');

    if (targetFormat === 'jpeg') {
      outCtx.fillStyle = config.compression.jpegBackgroundColor || '#FFFFFF';
      outCtx.fillRect(0, 0, dims.width, dims.height);
    }
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(currentCanvas, 0, 0, curW, curH, 0, 0, dims.width, dims.height);

    // Release intermediate canvas memory
    currentCanvas.width = 0;
    currentCanvas.height = 0;

    const mime =
      targetFormat === 'jpeg'
        ? 'image/jpeg'
        : targetFormat === 'webp'
          ? 'image/webp'
          : 'image/png';

    const quality =
      targetFormat === 'jpeg'
        ? Math.max(0.01, Math.min(1, config.compression.jpegQuality / 100))
        : targetFormat === 'webp'
          ? config.compression.webpLossless
            ? 1.0
            : Math.max(0.01, Math.min(1, config.compression.webpQuality / 100))
          : undefined;

    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error(`Browser failed to encode ${targetFormat.toUpperCase()}`));
        },
        mime,
        quality
      );
    });

    outCanvas.width = 0;
    outCanvas.height = 0;

    return {
      blob,
      origWidth,
      origHeight,
      outWidth: dims.width,
      outHeight: dims.height,
      targetFormat,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Generates an on-demand live before/after preview for a single queued image using current settings.
 */
export async function generateSingleWebPreview(
  item: QueuedImage,
  config: BatchConfig,
  allPresets: DimensionPreset[]
): Promise<{
  originalUrl: string;
  outputUrl: string;
  outputWidth: number;
  outputHeight: number;
  outputSize: number;
  outputFormat: ImageFormat;
}> {
  if (!item.file) {
    throw new Error('Original file handle is unavailable');
  }
  const rendered = await renderAndEncodeImage(item.file, item.format, config, allPresets);
  return {
    originalUrl: URL.createObjectURL(item.file),
    outputUrl: URL.createObjectURL(rendered.blob),
    outputWidth: rendered.outWidth,
    outputHeight: rendered.outHeight,
    outputSize: rendered.blob.size,
    outputFormat: rendered.targetFormat,
  };
}

/**
 * Writes a Blob into a FileSystemDirectoryHandle, preserving subdirectories and generating unique filenames.
 */
async function writeBlobToDirectoryHandle(
  rootDir: FileSystemDirectoryHandle,
  subDirParts: string[],
  filename: string,
  blob: Blob,
  conflictPolicy: 'rename' | 'skip'
): Promise<{ writtenName: string; skipped: boolean }> {
  let targetDir = rootDir;
  for (const part of subDirParts) {
    if (!part || part === '.' || part === '..') continue;
    targetDir = await targetDir.getDirectoryHandle(part, { create: true });
  }

  const dotIdx = filename.lastIndexOf('.');
  const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';

  let finalName = filename;
  let counter = 1;

  while (true) {
    try {
      await targetDir.getFileHandle(finalName, { create: false });
      // File already exists
      if (conflictPolicy === 'skip') {
        return { writtenName: finalName, skipped: true };
      }
      finalName = `${stem}_${counter}${ext}`;
      counter++;
    } catch {
      // Does not exist — safe to create
      break;
    }
  }

  const fileHandle = await targetDir.getFileHandle(finalName, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    await writable.abort().catch(() => {});
    throw err;
  }

  return { writtenName: finalName, skipped: false };
}

/**
 * Runs a full offline batch processing job with controlled worker concurrency,
 * real pause/resume/cancel, unique filename resolution, and authentic progress streaming.
 */
export async function runWebBatch(
  queue: QueuedImage[],
  config: BatchConfig,
  allPresets: DimensionPreset[],
  onProgress: (event: BatchProgressEvent) => void
): Promise<BatchSummary> {
  cancelRequested = false;
  pauseRequested = false;
  pauseResolvers = [];

  const batchId = crypto.randomUUID();
  const startedAt = performance.now();
  const total = queue.length;
  let completed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  const usedOutputPaths = new Set<string>();
  const results: ProcessedImageResult[] = [];
  let cursor = 0;

  const emitProgress = (currentFilename: string, currentFileProgress: number) => {
    const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
    const ips = completed > 0 ? completed / (elapsedMs / 1000) : 0;
    const remaining = Math.max(0, total - completed);
    const etaMs = ips > 0.01 && remaining > 0 ? Math.round((remaining / ips) * 1000) : null;

    onProgress({
      batchId,
      state: cancelRequested ? 'cancelled' : pauseRequested ? 'paused' : 'running',
      total,
      completed,
      succeeded,
      failed,
      remaining,
      percentage: total > 0 ? (completed / total) * 100 : 100,
      currentFilename,
      currentFileProgress,
      imagesPerSecond: ips,
      elapsedMs,
      estimatedRemainingMs: etaMs,
    });
  };

  const reserveUniqueVirtualPath = (relDir: string, filename: string): { path: string; name: string; skipped: boolean } => {
    const dotIdx = filename.lastIndexOf('.');
    const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
    const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';

    let candidateName = filename;
    let fullKey = relDir ? `${relDir}/${candidateName}` : candidateName;
    let counter = 1;

    while (usedOutputPaths.has(fullKey.toLowerCase())) {
      if (config.output.conflictPolicy === 'skip') {
        return { path: fullKey, name: candidateName, skipped: true };
      }
      candidateName = `${stem}_${counter}${ext}`;
      fullKey = relDir ? `${relDir}/${candidateName}` : candidateName;
      counter++;
    }
    usedOutputPaths.add(fullKey.toLowerCase());
    return { path: fullKey, name: candidateName, skipped: false };
  };

  const workerCount = Math.max(1, Math.min(config.workerConcurrency, total, 8));

  const runWorker = async () => {
    while (true) {
      await waitIfPaused();
      if (cancelRequested) return;

      const idx = cursor++;
      if (idx >= total) return;

      const item = queue[idx];
      emitProgress(item.filename, 15);

      try {
        if (!item.file) {
          throw new Error('Source file handle missing');
        }

        const rendered = await renderAndEncodeImage(item.file, item.format, config, allPresets);
        emitProgress(item.filename, 80);

        const baseFilename = buildOutputFilename(
          item.filename,
          config.output.filenameSuffix,
          rendered.targetFormat
        );

        const relParts = config.output.preserveFolderStructure
          ? item.relativePath.split('/').slice(0, -1).filter((p) => p && p !== '.' && p !== '..')
          : [];
        const relDirStr = relParts.join('/');

        let finalFilename = baseFilename;
        let finalRelPath = relDirStr ? `${relDirStr}/${baseFilename}` : baseFilename;
        let wasSkipped = false;

        if (selectedDirectoryHandle && !config.output.useDefaultSubfolder) {
          const writeRes = await writeBlobToDirectoryHandle(
            selectedDirectoryHandle,
            relParts,
            baseFilename,
            rendered.blob,
            config.output.conflictPolicy
          );
          finalFilename = writeRes.writtenName;
          finalRelPath = relDirStr ? `${relDirStr}/${finalFilename}` : finalFilename;
          wasSkipped = writeRes.skipped;
        } else {
          const reserved = reserveUniqueVirtualPath(relDirStr, baseFilename);
          finalFilename = reserved.name;
          finalRelPath = reserved.path;
          wasSkipped = reserved.skipped;
        }

        if (wasSkipped) {
          skipped++;
          results.push({
            id: item.id,
            sourcePath: item.path,
            originalFilename: item.filename,
            outputPath: finalRelPath,
            outputFilename: finalFilename,
            originalWidth: rendered.origWidth,
            originalHeight: rendered.origHeight,
            outputWidth: rendered.outWidth,
            outputHeight: rendered.outHeight,
            originalSize: item.fileSize,
            outputSize: 0,
            outputFormat: rendered.targetFormat,
            status: 'skipped',
            error: 'Output file already exists (skipped by conflict policy)',
            thumbnailUrl: item.thumbnailUrl,
          });
        } else {
          succeeded++;
          const outputUrl = URL.createObjectURL(rendered.blob);
          const originalUrl = URL.createObjectURL(item.file);
          results.push({
            id: item.id,
            sourcePath: item.path,
            originalFilename: item.filename,
            outputPath:
              selectedDirectoryLabel && !config.output.useDefaultSubfolder
                ? `${selectedDirectoryLabel}/${finalRelPath}`
                : `OriginalFolder/Processed/${finalRelPath}`,
            outputFilename: finalFilename,
            originalWidth: rendered.origWidth,
            originalHeight: rendered.origHeight,
            outputWidth: rendered.outWidth,
            outputHeight: rendered.outHeight,
            originalSize: item.fileSize,
            outputSize: rendered.blob.size,
            outputFormat: rendered.targetFormat,
            status: 'success',
            thumbnailUrl: item.thumbnailUrl,
            originalUrl,
            outputUrl,
            outputBlob: rendered.blob,
            relativePath: finalRelPath,
          });
        }
      } catch (err) {
        failed++;
        results.push({
          id: item.id,
          sourcePath: item.path,
          originalFilename: item.filename,
          outputPath: '',
          outputFilename: '',
          originalWidth: item.width,
          originalHeight: item.height,
          outputWidth: 0,
          outputHeight: 0,
          originalSize: item.fileSize,
          outputSize: 0,
          outputFormat:
            config.compression.outputFormat === 'original'
              ? item.format
              : config.compression.outputFormat,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Unknown processing error',
          thumbnailUrl: item.thumbnailUrl,
        });
      } finally {
        completed++;
        emitProgress(item.filename, 100);
        // Yield briefly to keep UI buttery responsive during massive batches
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
  const successfulResults = results.filter((r) => r.status === 'success');
  const totalOriginalSize = successfulResults.reduce((sum, r) => sum + r.originalSize, 0);
  const totalOutputSize = successfulResults.reduce((sum, r) => sum + r.outputSize, 0);
  const storageSavedBytes = totalOriginalSize - totalOutputSize;
  const percentageChange =
    totalOriginalSize > 0
      ? ((totalOutputSize - totalOriginalSize) / totalOriginalSize) * 100
      : 0;

  const outputDirectory =
    !config.output.useDefaultSubfolder && config.output.outputFolder
      ? config.output.outputFolder
      : 'OriginalFolder/Processed/';

  return {
    batchId,
    timestamp: new Date().toISOString(),
    state: cancelRequested ? 'cancelled' : 'completed',
    totalImages: total,
    succeeded,
    failed,
    skipped,
    totalOriginalSize,
    totalOutputSize,
    storageSavedBytes,
    percentageChange,
    elapsedMs,
    outputDirectory,
    outputFormatLabel: formatFormatLabel(config.compression.outputFormat),
    resizeSummary: describeResizeConfig(config.resize, allPresets),
    compressionSummary: describeCompressionConfig(config.compression),
    results,
  };
}

/**
 * Packages all succeeded batch items into a structured offline ZIP download for browser users.
 */
export async function downloadBatchAsZip(summary: BatchSummary): Promise<void> {
  const zip = new JSZip();
  const folder = zip.folder('Processed');
  if (!folder) return;

  for (const item of summary.results) {
    if (item.status === 'success' && item.outputBlob) {
      const targetPath = item.relativePath || item.outputFilename;
      folder.file(targetPath, item.outputBlob);
    }
  }

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pixscale_batch_${summary.timestamp.slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Downloads a single processed image file locally.
 */
export function downloadSingleResult(item: ProcessedImageResult): void {
  if (!item.outputBlob && !item.outputUrl) return;
  const url = item.outputUrl || (item.outputBlob ? URL.createObjectURL(item.outputBlob) : '');
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = item.outputFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
