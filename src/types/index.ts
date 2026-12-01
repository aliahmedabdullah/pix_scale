export type ImageFormat = 'jpeg' | 'png' | 'webp';
export type OutputFormatOption = 'original' | ImageFormat;

export type ResizeMode = 'custom' | 'preset' | 'percentage' | 'longest_side';
export type FitMode = 'contain' | 'cover' | 'fill';
export type PngCompressionLevel = 'fast' | 'default' | 'best';
export type ConflictPolicy = 'rename' | 'skip';
export type ThemeMode = 'dark' | 'light' | 'system';

export type NavSection = 'home' | 'queue' | 'history' | 'settings' | 'about';

export interface DimensionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  category?: string;
  isCustom?: boolean;
}

export interface QueuedImage {
  id: string;
  /** Canonical file path (Tauri) or virtual path / relative path (Web) */
  path: string;
  /** Relative path from selected root folder for structure preservation */
  relativePath: string;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  fileSize: number;
  exifOrientation: number;
  hasAlpha: boolean;
  thumbnailUrl: string;
  /** Original File handle for browser offline runtime */
  file?: File;
  error?: string;
}

export interface ResizeConfig {
  mode: ResizeMode;
  width: number;
  height: number;
  lockAspectRatio: boolean;
  presetId: string;
  percentage: number;
  longestSide: number;
  fitMode: FitMode;
  allowUpscaling: boolean;
}

export interface CompressionConfig {
  outputFormat: OutputFormatOption;
  jpegQuality: number;
  jpegProgressive: boolean;
  jpegBackgroundColor: string;
  webpQuality: number;
  webpLossless: boolean;
  pngCompression: PngCompressionLevel;
}

export interface OutputConfig {
  outputFolder: string;
  useDefaultSubfolder: boolean;
  preserveFolderStructure: boolean;
  filenameSuffix: string;
  conflictPolicy: ConflictPolicy;
  autoOpenOutputFolder: boolean;
}

export interface BatchConfig {
  resize: ResizeConfig;
  compression: CompressionConfig;
  output: OutputConfig;
  workerConcurrency: number;
}

export type ProcessingState = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled';

export interface BatchProgressEvent {
  batchId: string;
  state: ProcessingState;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  remaining: number;
  percentage: number;
  currentFilename: string;
  currentFileProgress: number;
  imagesPerSecond: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
}

export interface ProcessedImageResult {
  id: string;
  sourcePath: string;
  originalFilename: string;
  outputPath: string;
  outputFilename: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  originalSize: number;
  outputSize: number;
  outputFormat: ImageFormat;
  status: 'success' | 'failed' | 'skipped';
  error?: string;
  thumbnailUrl: string;
  /** Available in web runtime for instant preview & export */
  originalUrl?: string;
  outputUrl?: string;
  outputBlob?: Blob;
  relativePath?: string;
}

export interface BatchSummary {
  batchId: string;
  timestamp: string;
  state: 'completed' | 'cancelled';
  totalImages: number;
  succeeded: number;
  failed: number;
  skipped: number;
  totalOriginalSize: number;
  totalOutputSize: number;
  storageSavedBytes: number;
  percentageChange: number;
  elapsedMs: number;
  outputDirectory: string;
  outputFormatLabel: string;
  resizeSummary: string;
  compressionSummary: string;
  results: ProcessedImageResult[];
}

export interface HistoryRecord {
  id: string;
  timestamp: string;
  totalImages: number;
  succeeded: number;
  failed: number;
  outputFormat: string;
  resizeConfig: string;
  compressionSettings: string;
  outputDirectory: string;
  totalOriginalSize: number;
  totalOutputSize: number;
  elapsedMs: number;
}

export interface AppSettings {
  defaultOutputFolder: string;
  defaultOutputFormat: OutputFormatOption;
  defaultJpegQuality: number;
  defaultWebpQuality: number;
  defaultResizeMode: ResizeMode;
  defaultWidth: number;
  defaultHeight: number;
  defaultFilenameSuffix: string;
  workerConcurrency: number;
  includeSubfolders: boolean;
  theme: ThemeMode;
  autoOpenOutputFolder: boolean;
  customPresets: DimensionPreset[];
}

export interface SystemInfo {
  runtime: 'tauri' | 'web';
  cpuCores: number;
  platform: string;
  version: string;
}
