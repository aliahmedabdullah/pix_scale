import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AppSettings,
  BatchConfig,
  BatchProgressEvent,
  BatchSummary,
  DimensionPreset,
  HistoryRecord,
  QueuedImage,
  SystemInfo,
} from '../types';
import { getDefaultSettings } from './utils';
import {
  clearWebOutputDirectory,
  downloadBatchAsZip,
  pickWebOutputDirectory,
  requestWebBatchCancel,
  requestWebBatchPause,
  requestWebBatchResume,
  runWebBatch,
} from './webEngine';

const SETTINGS_STORAGE_KEY = 'pixscale_settings_v1';
const HISTORY_STORAGE_KEY = 'pixscale_history_v1';

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

export async function getSystemInfo(): Promise<SystemInfo> {
  if (isTauriRuntime()) {
    return invoke<SystemInfo>('get_system_info');
  }
  return {
    runtime: 'web',
    cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    platform: typeof navigator !== 'undefined' ? navigator.platform || 'Desktop Web' : 'Desktop Web',
    version: '1.0.0',
  };
}

export async function selectImagesNative(): Promise<QueuedImage[]> {
  if (!isTauriRuntime()) return [];
  return invoke<QueuedImage[]>('select_images');
}

export async function selectInputFolderNative(includeSubfolders: boolean): Promise<QueuedImage[]> {
  if (!isTauriRuntime()) return [];
  return invoke<QueuedImage[]>('select_input_folder', { includeSubfolders });
}

export async function inspectDroppedPathsNative(
  paths: string[],
  includeSubfolders: boolean
): Promise<QueuedImage[]> {
  if (!isTauriRuntime() || paths.length === 0) return [];
  return invoke<QueuedImage[]>('inspect_dropped_paths', { paths, includeSubfolders });
}

export interface NativePreviewResult {
  outputDataUri: string;
  outputWidth: number;
  outputHeight: number;
  outputSize: number;
  outputFormat: QueuedImage['format'];
}

export async function previewProcessedImageNative(
  path: string,
  config: BatchConfig
): Promise<NativePreviewResult> {
  return invoke<NativePreviewResult>('preview_processed_image', { path, config });
}

export async function selectOutputFolder(): Promise<string | null> {
  if (isTauriRuntime()) {
    return invoke<string | null>('select_output_folder');
  }
  return pickWebOutputDirectory();
}

export function resetSelectedOutputFolder(): void {
  if (!isTauriRuntime()) {
    clearWebOutputDirectory();
  }
}

export async function startBatchProcessing(
  queue: QueuedImage[],
  config: BatchConfig,
  allPresets: DimensionPreset[],
  onProgress: (event: BatchProgressEvent) => void
): Promise<BatchSummary> {
  if (isTauriRuntime()) {
    let unlisten: UnlistenFn | null = null;
    try {
      unlisten = await listen<BatchProgressEvent>('batch-progress', (ev) => {
        onProgress(ev.payload);
      });
      const items = queue.map((q) => ({
        id: q.id,
        path: q.path,
        relativePath: q.relativePath,
        filename: q.filename,
      }));
      const summary = await invoke<BatchSummary>('start_batch_processing', {
        items,
        config,
      });
      return summary;
    } finally {
      if (unlisten) unlisten();
    }
  }

  const summary = await runWebBatch(queue, config, allPresets, onProgress);
  saveWebHistoryRecord(summary);
  return summary;
}

export async function pauseBatchProcessing(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('pause_batch_processing');
  } else {
    requestWebBatchPause();
  }
}

export async function resumeBatchProcessing(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('resume_batch_processing');
  } else {
    requestWebBatchResume();
  }
}

export async function cancelBatchProcessing(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('cancel_batch_processing');
  } else {
    requestWebBatchCancel();
  }
}

export async function openOutputFolder(path: string, summary?: BatchSummary): Promise<string | null> {
  if (isTauriRuntime()) {
    await invoke('open_output_folder', { path });
    return null;
  }
  if (summary) {
    await downloadBatchAsZip(summary);
    return 'Downloaded processed files as a structured ZIP archive.';
  }
  return 'Opening local file manager directories directly requires the native Tauri desktop build.';
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      customPresets: Array.isArray(parsed.customPresets) ? parsed.customPresets : [],
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function saveWebHistoryRecord(summary: BatchSummary): void {
  const record: HistoryRecord = {
    id: summary.batchId,
    timestamp: summary.timestamp,
    totalImages: summary.totalImages,
    succeeded: summary.succeeded,
    failed: summary.failed,
    outputFormat: summary.outputFormatLabel,
    resizeConfig: summary.resizeSummary,
    compressionSettings: summary.compressionSummary,
    outputDirectory: summary.outputDirectory,
    totalOriginalSize: summary.totalOriginalSize,
    totalOutputSize: summary.totalOutputSize,
    elapsedMs: summary.elapsedMs,
  };
  try {
    const existing = loadWebHistory();
    const updated = [record, ...existing].slice(0, 200);
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

function loadWebHistory(): HistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getProcessingHistory(): Promise<HistoryRecord[]> {
  if (isTauriRuntime()) {
    return invoke<HistoryRecord[]>('get_processing_history');
  }
  return loadWebHistory();
}

export async function clearProcessingHistory(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('clear_processing_history');
    return;
  }
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
