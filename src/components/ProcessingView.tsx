import React, { useState } from 'react';
import { Pause, Play, Square, AlertTriangle, Loader2 } from 'lucide-react';
import type { BatchProgressEvent } from '../types';
import { formatDuration } from '../lib/utils';
import { Button, Dialog, ProgressBar } from './ui/primitives';

interface ProcessingViewProps {
  progress: BatchProgressEvent;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export function ProcessingView({
  progress,
  onPause,
  onResume,
  onCancel,
}: ProcessingViewProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const isPaused = progress.state === 'paused';

  return (
    <div className="max-w-3xl mx-auto py-8">
      <div className="rounded-2xl surface-card overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200/75 dark:border-white/[0.07] card-wash-indigo flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {isPaused ? (
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Pause className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#1B223B] border border-indigo-200/80 dark:border-indigo-500/30 text-[#5B6EF5] dark:text-indigo-400 shadow-xs flex items-center justify-center">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                {isPaused ? 'Batch Paused' : `Processing ${progress.completed} / ${progress.total} images`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isPaused
                  ? 'Active workers paused. Resume anytime or cancel cleanly.'
                  : 'Processing locally without modifying original source files.'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#4F46E5] dark:text-indigo-300">
              {Math.round(progress.percentage)}%
            </span>
          </div>
        </div>

        {/* Progress Bars */}
        <div className="p-6 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Overall Progress</span>
              <span className="font-mono tabular-nums">
                {progress.completed} of {progress.total}
              </span>
            </div>
            <ProgressBar value={progress.percentage} className="h-2.5" />
          </div>

          {/* Current File */}
          <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/[0.07]">
            <div className="flex items-center justify-between gap-4 text-xs">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Current file</span>
              <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                {progress.currentFilename || 'Preparing…'}
              </span>
            </div>
            <ProgressBar value={progress.currentFileProgress} className="h-1.5" />
          </div>

          {/* Counters Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-200/70 dark:border-white/[0.07]">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {progress.succeeded}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Failed</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400">
                {progress.failed}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Remaining</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {progress.remaining}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Speed</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {progress.imagesPerSecond > 0
                  ? `${progress.imagesPerSecond.toFixed(1)}/s`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Timing Row */}
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200/70 dark:border-white/[0.07] font-mono tabular-nums">
            <span>Elapsed: {formatDuration(progress.elapsedMs)}</span>
            <span>Estimated remaining: {formatDuration(progress.estimatedRemainingMs)}</span>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="px-6 py-4 border-t border-slate-200/75 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0E1120]/80 flex items-center justify-end gap-3">
          {isPaused ? (
            <Button variant="primary" onClick={onResume}>
              <Play className="w-4 h-4 fill-current" />
              <span>Resume</span>
            </Button>
          ) : (
            <Button variant="secondary" onClick={onPause}>
              <Pause className="w-4 h-4" />
              <span>Pause</span>
            </Button>
          )}
          <Button variant="outline" onClick={() => setConfirmCancel(true)}>
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Cancel Processing</span>
          </Button>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel Batch Processing?"
        description="Images already completed will remain saved. Any in-progress temporary files will be safely removed."
        maxWidthClass="max-w-md"
      >
        <div className="flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400 mb-5">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p>
            Original source files remain completely untouched. Are you sure you want to stop the remaining{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
              {progress.remaining}
            </span>{' '}
            images?
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmCancel(false)}>
            Continue Processing
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setConfirmCancel(false);
              onCancel();
            }}
          >
            Stop Batch
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
