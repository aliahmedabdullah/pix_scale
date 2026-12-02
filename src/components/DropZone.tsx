import React, { useRef, useState } from 'react';
import { Upload, FolderOpen, ImagePlus, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { Button, Switch } from './ui/primitives';

interface DropZoneProps {
  compact?: boolean;
  isImporting: boolean;
  nativeDragging?: boolean;
  includeSubfolders: boolean;
  onToggleSubfolders: (value: boolean) => void;
  onPickImages: () => void;
  onPickFolder: () => void;
  onDropDataTransfer: (dataTransfer: DataTransfer) => void;
}

export function DropZone({
  compact = false,
  isImporting,
  nativeDragging = false,
  includeSubfolders,
  onToggleSubfolders,
  onPickImages,
  onPickFolder,
  onDropDataTransfer,
}: DropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragActive = isDragging || nativeDragging;
  const dragDepthRef = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer) {
      onDropDataTransfer(e.dataTransfer);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={cn(
        'relative overflow-hidden rounded-2xl transition-all duration-150 surface-card',
        dragActive
          ? 'ring-2 ring-[#5B6EF5] bg-indigo-50/90 dark:bg-indigo-950/40'
          : 'hover:border-indigo-300/80 dark:hover:border-indigo-500/35',
        compact ? 'px-5 py-4' : 'px-8 py-12'
      )}
    >
      {/* Subtle pastel top wash matching reference cards */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 card-wash-indigo" />

      <div
        className={cn(
          'relative flex items-center justify-between gap-6',
          compact ? 'flex-wrap' : 'flex-col text-center'
        )}
      >
        <div className={cn('flex items-center gap-4', !compact && 'flex-col')}>
          <div
            className={cn(
              'rounded-2xl flex items-center justify-center border border-indigo-200/70 dark:border-indigo-500/25 bg-white dark:bg-[#1A2036] text-[#5B6EF5] dark:text-indigo-400 shadow-[0_6px_18px_-6px_rgba(91,110,245,0.28)]',
              compact ? 'w-11 h-11 shrink-0' : 'w-14 h-14'
            )}
          >
            {isImporting ? (
              <Loader2 className={cn('animate-spin', compact ? 'w-5 h-5' : 'w-6 h-6')} />
            ) : (
              <Upload className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
            )}
          </div>

          <div className={cn(!compact && 'max-w-md')}>
            <h2
              className={cn(
                'font-bold tracking-tight text-slate-900 dark:text-white',
                compact ? 'text-sm' : 'text-xl'
              )}
            >
              {isImporting
                ? 'Scanning and inspecting images…'
                : dragActive
                  ? 'Drop images or folders to add to queue'
                  : compact
                    ? 'Drop more images or folders here'
                    : 'Drag and drop images or folders here'}
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Supports JPG / JPEG, PNG, and WebP · Preserves EXIF orientation · Original files are never modified
            </p>
          </div>
        </div>

        <div className={cn('flex items-center gap-3 flex-wrap', !compact && 'justify-center')}>
          <Button
            variant="primary"
            size={compact ? 'sm' : 'md'}
            onClick={onPickImages}
            disabled={isImporting}
          >
            <ImagePlus className="w-4 h-4" />
            <span>Add Images</span>
          </Button>
          <Button
            variant="secondary"
            size={compact ? 'sm' : 'md'}
            onClick={onPickFolder}
            disabled={isImporting}
          >
            <FolderOpen className="w-4 h-4 text-[#5B6EF5] dark:text-indigo-400" />
            <span>Add Folder</span>
          </Button>

          <label className="inline-flex items-center gap-2 pl-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
            <Switch
              checked={includeSubfolders}
              onCheckedChange={onToggleSubfolders}
              ariaLabel="Include subfolders when adding folders"
            />
            <span className="whitespace-nowrap">Include subfolders</span>
          </label>
        </div>
      </div>
    </div>
  );
}
