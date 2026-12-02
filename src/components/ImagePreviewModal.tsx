import React, { useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Columns2,
  SlidersHorizontal,
  Loader2,
  X,
  Download,
  MoveHorizontal,
} from 'lucide-react';
import type {
  BatchConfig,
  DimensionPreset,
  ImageFormat,
  ProcessedImageResult,
  QueuedImage,
} from '../types';
import { cn, formatBytes, formatFormatLabel } from '../lib/utils';
import { isTauriRuntime, previewProcessedImageNative } from '../lib/backend';
import { describeExifOrientation } from '../lib/exif';
import { downloadSingleResult, generateSingleWebPreview } from '../lib/webEngine';
import { Button } from './ui/primitives';

export interface PreviewTarget {
  mode: 'queued' | 'result';
  queuedItem?: QueuedImage;
  resultItem?: ProcessedImageResult;
}

interface ImagePreviewModalProps {
  target: PreviewTarget | null;
  config: BatchConfig;
  allPresets: DimensionPreset[];
  onClose: () => void;
}

type CompareViewMode = 'slider' | 'side-by-side' | 'original' | 'processed';

export function ImagePreviewModal({
  target,
  config,
  allPresets,
  onClose,
}: ImagePreviewModalProps) {
  const [viewMode, setViewMode] = useState<CompareViewMode>('slider');
  const [zoom, setZoom] = useState<number>(1);
  const [sliderPct, setSliderPct] = useState<number>(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewData, setPreviewData] = useState<{
    filename: string;
    originalUrl: string;
    outputUrl: string;
    origW: number;
    origH: number;
    outW: number;
    outH: number;
    origSize: number;
    outSize: number;
    origFormat?: ImageFormat;
    outFormat: ImageFormat;
    exifOrientation?: number;
  } | null>(null);

  const sliderContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target) {
      setPreviewData(null);
      return;
    }

    let cancelled = false;
    const urlsToRevoke: string[] = [];

    const load = async () => {
      setLoading(true);
      setError(null);
      setZoom(1);
      setSliderPct(50);

      try {
        if (target.mode === 'result' && target.resultItem) {
          const r = target.resultItem;
          const inTauri = isTauriRuntime();
          setPreviewData({
            filename: r.outputFilename || r.originalFilename,
            originalUrl:
              r.originalUrl || (inTauri && r.sourcePath ? convertFileSrc(r.sourcePath) : r.thumbnailUrl),
            outputUrl:
              r.outputUrl || (inTauri && r.outputPath ? convertFileSrc(r.outputPath) : r.thumbnailUrl),
            origW: r.originalWidth,
            origH: r.originalHeight,
            outW: r.outputWidth,
            outH: r.outputHeight,
            origSize: r.originalSize,
            outSize: r.outputSize,
            outFormat: r.outputFormat,
          });
        } else if (target.mode === 'queued' && target.queuedItem) {
          const q = target.queuedItem;
          if (q.file) {
            const live = await generateSingleWebPreview(q, config, allPresets);
            if (cancelled) {
              URL.revokeObjectURL(live.originalUrl);
              URL.revokeObjectURL(live.outputUrl);
              return;
            }
            urlsToRevoke.push(live.originalUrl, live.outputUrl);
            setPreviewData({
              filename: q.filename,
              originalUrl: live.originalUrl,
              outputUrl: live.outputUrl,
              origW: q.width,
              origH: q.height,
              outW: live.outputWidth,
              outH: live.outputHeight,
              origSize: q.fileSize,
              outSize: live.outputSize,
              origFormat: q.format,
              outFormat: live.outputFormat,
              exifOrientation: q.exifOrientation,
            });
          } else if (isTauriRuntime() && q.path) {
            const live = await previewProcessedImageNative(q.path, config);
            if (cancelled) return;
            setPreviewData({
              filename: q.filename,
              originalUrl: convertFileSrc(q.path),
              outputUrl: live.outputDataUri,
              origW: q.width,
              origH: q.height,
              outW: live.outputWidth,
              outH: live.outputHeight,
              origSize: q.fileSize,
              outSize: live.outputSize,
              origFormat: q.format,
              outFormat: live.outputFormat,
              exifOrientation: q.exifOrientation,
            });
          } else {
            setPreviewData({
              filename: q.filename,
              originalUrl: q.thumbnailUrl,
              outputUrl: q.thumbnailUrl,
              origW: q.width,
              origH: q.height,
              outW: q.width,
              outH: q.height,
              origSize: q.fileSize,
              outSize: q.fileSize,
              origFormat: q.format,
              outFormat: q.format,
              exifOrientation: q.exifOrientation,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to generate preview');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [target, config, allPresets]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
      if (e.key === '-') setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)));
      if (e.key === '0') setZoom(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  const updateSliderFromClientX = (clientX: number) => {
    const rect = sliderContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPct(Math.max(0, Math.min(100, pct)));
  };

  if (!target) return null;

  const sizeDeltaPct =
    previewData && previewData.origSize > 0
      ? ((previewData.outSize - previewData.origSize) / previewData.origSize) * 100
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl h-[88vh] rounded-2xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#131728] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">
              {previewData?.filename || 'Image Preview'}
            </h2>
            {previewData && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                {previewData.origW} × {previewData.origH} → {previewData.outW} × {previewData.outH} px
                <span className="mx-1.5">·</span>
                {formatBytes(previewData.origSize)} → {formatBytes(previewData.outSize)}{' '}
                <span
                  className={cn(
                    sizeDeltaPct <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  ({sizeDeltaPct > 0 ? '+' : ''}
                  {sizeDeltaPct.toFixed(1)}%)
                </span>
                <span className="mx-1.5">·</span>
                {formatFormatLabel(previewData.outFormat)}
                {previewData.exifOrientation && previewData.exifOrientation > 1 && (
                  <>
                    <span className="mx-1.5">·</span>
                    <span className="font-sans">
                      EXIF: {describeExifOrientation(previewData.exifOrientation)}
                    </span>
                  </>
                )}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Compare Mode Segmented Control */}
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0D101D]">
              {(
                [
                  { id: 'slider', label: 'Split Slider', icon: SlidersHorizontal },
                  { id: 'side-by-side', label: 'Side by Side', icon: Columns2 },
                  { id: 'original', label: 'Original' },
                  { id: 'processed', label: 'Processed' },
                ] as Array<{
                  id: CompareViewMode;
                  label: string;
                  icon?: React.ComponentType<{ className?: string }>;
                }>
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
                      viewMode === m.id
                        ? 'bg-white dark:bg-[#1E2540] text-[#4F46E5] dark:text-indigo-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    )}
                  >
                    {Icon && <Icon className="w-3.5 h-3.5" />}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1 border-l border-slate-200 dark:border-white/[0.08] pl-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
                aria-label="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
              <span className="text-xs font-mono tabular-nums w-12 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
                aria-label="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setZoom(1)}
                title="Reset zoom to fit"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fit</span>
              </Button>
            </div>

            {target.mode === 'result' && target.resultItem?.outputBlob && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => downloadSingleResult(target.resultItem!)}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save</span>
              </Button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas Viewport */}
        <div className="flex-1 overflow-auto checkerboard-bg relative flex items-center justify-center p-6 select-none">
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-slate-600 dark:text-slate-300 bg-white/95 dark:bg-[#131728]/95 px-6 py-4 rounded-2xl border border-slate-200 dark:border-white/[0.1] shadow-lg">
              <Loader2 className="w-5 h-5 animate-spin text-[#5B6EF5]" />
              <span className="text-xs font-medium">Rendering live comparison preview…</span>
            </div>
          ) : error ? (
            <div className="text-xs text-red-600 dark:text-red-400 bg-white dark:bg-[#131728] px-5 py-3 rounded-xl border border-red-200 dark:border-red-900">
              {error}
            </div>
          ) : previewData ? (
            <>
              {viewMode === 'slider' && (
                <div
                  ref={sliderContainerRef}
                  onPointerDown={(e) => {
                    setIsDraggingSlider(true);
                    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                    updateSliderFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (isDraggingSlider) updateSliderFromClientX(e.clientX);
                  }}
                  onPointerUp={() => setIsDraggingSlider(false)}
                  className="relative overflow-hidden rounded-xl shadow-xl border border-slate-300/60 dark:border-white/[0.12] cursor-ew-resize"
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'center center',
                    transition: isDraggingSlider ? 'none' : 'transform 150ms ease',
                  }}
                >
                  <img
                    src={previewData.outputUrl}
                    alt="Processed output"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="block max-h-[68vh] max-w-[78vw] object-contain"
                  />

                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                  >
                    <img
                      src={previewData.originalUrl}
                      alt="Original input"
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-[11px] font-medium text-white backdrop-blur-xs">
                    Original · {formatBytes(previewData.origSize)}
                  </div>
                  <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-[11px] font-medium text-white backdrop-blur-xs">
                    Processed · {formatBytes(previewData.outSize)}
                  </div>

                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]"
                    style={{ left: `${sliderPct}%` }}
                  >
                    <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-[#4F46E5] shadow-lg flex items-center justify-center border border-indigo-200">
                      <MoveHorizontal className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              )}

              {viewMode === 'side-by-side' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full h-full items-center">
                  <div className="flex flex-col items-center gap-2 overflow-auto">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-slate-950/75 text-white font-mono tabular-nums">
                      Original · {previewData.origW}×{previewData.origH} · {formatBytes(previewData.origSize)}
                    </span>
                    <img
                      src={previewData.originalUrl}
                      alt="Original"
                      referrerPolicy="no-referrer"
                      className="max-h-[62vh] max-w-full object-contain rounded-xl border border-slate-300 dark:border-white/[0.12] shadow-lg"
                      style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    />
                  </div>
                  <div className="flex flex-col items-center gap-2 overflow-auto">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-slate-950/75 text-white font-mono tabular-nums">
                      Processed · {previewData.outW}×{previewData.outH} · {formatBytes(previewData.outSize)}
                    </span>
                    <img
                      src={previewData.outputUrl}
                      alt="Processed"
                      referrerPolicy="no-referrer"
                      className="max-h-[62vh] max-w-full object-contain rounded-xl border border-slate-300 dark:border-white/[0.12] shadow-lg"
                      style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    />
                  </div>
                </div>
              )}

              {viewMode === 'original' && (
                <img
                  src={previewData.originalUrl}
                  alt="Original"
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] max-w-[82vw] object-contain rounded-xl border border-slate-300 dark:border-white/[0.12] shadow-xl"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                />
              )}

              {viewMode === 'processed' && (
                <img
                  src={previewData.outputUrl}
                  alt="Processed"
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] max-w-[82vw] object-contain rounded-xl border border-slate-300 dark:border-white/[0.12] shadow-xl"
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                />
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
