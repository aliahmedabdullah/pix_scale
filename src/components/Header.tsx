import React from 'react';
import {
  Settings,
  Layers,
  Loader2,
  CheckCircle2,
  PauseCircle,
  Sun,
  Moon,
} from 'lucide-react';
import type { BatchProgressEvent, ProcessingState, ThemeMode } from '../types';
import { Button } from './ui/primitives';

interface HeaderProps {
  processingState: ProcessingState;
  progress: BatchProgressEvent | null;
  queueCount: number;
  theme: ThemeMode;
  resolvedDark: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenActiveBatch?: () => void;
}

export function Header({
  processingState,
  progress,
  queueCount,
  resolvedDark,
  onToggleTheme,
  onOpenSettings,
  onOpenActiveBatch,
}: HeaderProps) {
  return (
    <header className="h-14 shrink-0 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#101322]/90 backdrop-blur-md px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Two-tone Brand Lockup inspired by reference */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#5B6EF5] to-[#7C6AF6] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(91,110,245,0.5)]">
          <Layers className="w-4 h-4" />
        </div>
        <span className="text-[17px] font-bold tracking-tight whitespace-nowrap">
          <span className="text-slate-900 dark:text-white">Pix</span>
          <span className="text-[#5B6EF5] dark:text-[#818CF8]">Scale</span>
        </span>
      </div>

      {/* Zone 2: Current processing status */}
      <div className="flex items-center justify-center min-w-0 text-xs text-slate-600 dark:text-slate-400">
        {processingState === 'running' && progress ? (
          <button
            type="button"
            onClick={onOpenActiveBatch}
            className="flex items-center gap-2 text-[#5B6EF5] dark:text-indigo-400 hover:underline cursor-pointer truncate"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="font-mono tabular-nums whitespace-nowrap">
              Processing {progress.completed} / {progress.total} ({Math.round(progress.percentage)}%)
            </span>
            <span className="text-slate-400 dark:text-slate-600">·</span>
            <span className="truncate max-w-[220px]">{progress.currentFilename}</span>
          </button>
        ) : processingState === 'paused' && progress ? (
          <button
            type="button"
            onClick={onOpenActiveBatch}
            className="flex items-center gap-2 text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
          >
            <PauseCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono tabular-nums whitespace-nowrap">
              Paused at {progress.completed} / {progress.total}
            </span>
          </button>
        ) : processingState === 'completed' ? (
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 whitespace-nowrap font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Batch complete</span>
          </span>
        ) : (
          <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
            {queueCount === 0
              ? 'Ready · Drop images or select a folder to begin'
              : `Ready · ${queueCount} ${queueCount === 1 ? 'image' : 'images'} queued`}
          </span>
        )}
      </div>

      {/* Zone 3: Theme Switch & Settings shortcut */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          title={resolvedDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          aria-label={resolvedDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          className="h-8 w-8 rounded-full border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#191F35] text-slate-600 dark:text-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-200 hover:border-indigo-300 dark:hover:border-indigo-500/40 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
        >
          {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <Button
          variant="secondary"
          size="sm"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="rounded-full"
        >
          <Settings className="w-3.5 h-3.5 text-[#5B6EF5] dark:text-indigo-400" />
          <span>Settings</span>
        </Button>
      </div>
    </header>
  );
}
