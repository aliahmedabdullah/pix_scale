import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  Eye,
  ImagePlus,
  FolderOpen,
  X,
  ArrowRight,
  Images,
} from 'lucide-react';
import type { BatchConfig, DimensionPreset, ImageFormat, QueuedImage } from '../types';
import {
  cn,
  computeTargetDimensions,
  formatBytes,
  formatFormatLabel,
} from '../lib/utils';
import { Button, Input } from './ui/primitives';

interface QueueViewProps {
  queue: QueuedImage[];
  config: BatchConfig;
  allPresets: DimensionPreset[];
  onRemoveImage: (id: string) => void;
  onClearQueue: () => void;
  onPreviewImage: (image: QueuedImage) => void;
  onPickImages: () => void;
  onPickFolder: () => void;
  compactHeader?: boolean;
}

export function QueueView({
  queue,
  config,
  allPresets,
  onRemoveImage,
  onClearQueue,
  onPreviewImage,
  onPickImages,
  onPickFolder,
  compactHeader = false,
}: QueueViewProps) {
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | ImageFormat>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queue.filter((item) => {
      if (formatFilter !== 'all' && item.format !== formatFilter) return false;
      if (
        q &&
        !item.filename.toLowerCase().includes(q) &&
        !item.relativePath.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [queue, search, formatFilter]);

  const totalSize = useMemo(
    () => queue.reduce((acc, item) => acc + item.fileSize, 0),
    [queue]
  );

  if (queue.length === 0) {
    return (
      <div className="rounded-2xl surface-card overflow-hidden relative p-12 text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 card-wash-mint" />
        <div className="relative">
          <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1A2036] border border-indigo-200/70 dark:border-indigo-500/25 text-[#5B6EF5] dark:text-indigo-400 shadow-xs flex items-center justify-center mx-auto">
            <Images className="w-5 h-5" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
            Your image queue is empty
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Add individual images or scan an entire folder. Files are inspected locally and never processed automatically upon upload.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Button variant="primary" size="sm" onClick={onPickImages}>
              <ImagePlus className="w-4 h-4" />
              <span>Add Images</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={onPickFolder}>
              <FolderOpen className="w-4 h-4 text-[#5B6EF5] dark:text-indigo-400" />
              <span>Add Folder</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl surface-card flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-3.5 border-b border-slate-200/75 dark:border-white/[0.07] card-wash-mint flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            Image Queue
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {queue.length} {queue.length === 1 ? 'file' : 'files'} · {formatBytes(totalSize)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!compactHeader && (
            <>
              <Button variant="secondary" size="sm" onClick={onPickImages}>
                <ImagePlus className="w-3.5 h-3.5 text-[#5B6EF5] dark:text-indigo-400" />
                <span>Add Images</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={onPickFolder}>
                <FolderOpen className="w-3.5 h-3.5 text-[#5B6EF5] dark:text-indigo-400" />
                <span>Add Folder</span>
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={onClearQueue}>
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Queue</span>
          </Button>
        </div>
      </div>

      {/* Filter & Search Row */}
      <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/50 dark:bg-[#0F1322]/70 flex items-center justify-between gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by filename or folder…"
            className="h-8 pl-8 pr-7 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/70 dark:bg-[#171C30]">
          {(['all', 'jpeg', 'png', 'webp'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormatFilter(fmt)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                formatFilter === fmt
                  ? 'bg-white dark:bg-[#232A45] text-[#4F46E5] dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              )}
            >
              {fmt === 'all' ? 'All' : formatFormatLabel(fmt)}
            </button>
          ))}
        </div>
      </div>

      {/* Image Rows */}
      <div className="divide-y divide-slate-200/65 dark:divide-white/[0.06] max-h-[540px] overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No queued images match your current filter.
          </div>
        ) : (
          filtered.map((item) => {
            const targetDims = computeTargetDimensions(
              item.width,
              item.height,
              config.resize,
              allPresets
            );
            const targetFmt =
              config.compression.outputFormat === 'original'
                ? item.format
                : config.compression.outputFormat;

            return (
              <div
                key={item.id}
                className="px-4 py-2.5 flex items-center gap-3.5 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/[0.06] transition-colors group"
              >
                {/* Thumbnail */}
                <button
                  type="button"
                  onClick={() => onPreviewImage(item)}
                  className="w-11 h-11 rounded-xl overflow-hidden border border-slate-200/90 dark:border-white/[0.1] shrink-0 checkerboard-bg flex items-center justify-center cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500"
                  title="Preview before & after"
                >
                  <img
                    src={item.thumbnailUrl}
                    alt={item.filename}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>

                {/* File Name & Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p
                      className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate"
                      title={item.relativePath}
                    >
                      {item.filename}
                    </p>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex-wrap">
                    <span>{formatFormatLabel(item.format)}</span>
                    {targetFmt !== item.format && (
                      <span className="inline-flex items-center gap-1 text-[#5B6EF5] dark:text-indigo-400 font-medium">
                        <ArrowRight className="w-3 h-3" />
                        {formatFormatLabel(targetFmt)}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.width} × {item.height}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      {targetDims.width} × {targetDims.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(item.fileSize)}</span>
                    {item.hasAlpha && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">Alpha</span>
                      </>
                    )}
                    {item.exifOrientation > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">EXIF #{item.exifOrientation}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewImage(item)}
                    title="Before & After Preview"
                    aria-label={`Preview ${item.filename}`}
                    className="p-2 rounded-xl text-slate-500 hover:text-[#4F46E5] hover:bg-indigo-50 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-500/15 transition-colors cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(item.id)}
                    title="Remove from queue"
                    aria-label={`Remove ${item.filename}`}
                    className="p-2 rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
