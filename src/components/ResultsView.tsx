import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  FolderOpen,
  Download,
  RotateCcw,
  Eye,
  ArrowRight,
  Search,
} from 'lucide-react';
import type { BatchSummary, ProcessedImageResult } from '../types';
import { cn, formatBytes, formatDuration, formatFormatLabel } from '../lib/utils';
import { downloadSingleResult } from '../lib/webEngine';
import { Button, Input } from './ui/primitives';

interface ResultsViewProps {
  summary: BatchSummary;
  runtime: 'tauri' | 'web';
  onOpenOutputFolder: () => void;
  onInspectResult: (item: ProcessedImageResult) => void;
  onProcessAnother: () => void;
  actionMessage?: string | null;
}

export function ResultsView({
  summary,
  runtime,
  onOpenOutputFolder,
  onInspectResult,
  onProcessAnother,
  actionMessage,
}: ResultsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.results.filter((r) => {
      if (statusFilter === 'success' && r.status !== 'success') return false;
      if (statusFilter === 'failed' && r.status === 'success') return false;
      if (
        q &&
        !r.originalFilename.toLowerCase().includes(q) &&
        !r.outputFilename.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [summary.results, statusFilter, search]);

  const savedPositive = summary.storageSavedBytes >= 0;
  const pctLabel = `${summary.percentageChange > 0 ? '+' : ''}${summary.percentageChange.toFixed(1)}%`;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl surface-card overflow-hidden relative p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 card-wash-indigo" />
        <div className="relative flex items-center gap-3.5">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
              summary.state === 'cancelled'
                ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-600 dark:text-amber-400'
                : summary.failed > 0
                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
            )}
          >
            {summary.state === 'cancelled' ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {summary.state === 'cancelled'
                ? 'Batch Cancelled'
                : 'Batch Processing Complete'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Completed in {formatDuration(summary.elapsedMs)} · Output: {summary.outputDirectory}
            </p>
          </div>
        </div>

        <div className="relative flex items-center gap-2.5 flex-wrap">
          {summary.succeeded > 0 && (
            <Button variant="primary" onClick={onOpenOutputFolder}>
              {runtime === 'tauri' ? (
                <>
                  <FolderOpen className="w-4 h-4" />
                  <span>Open Output Folder</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download All (ZIP)</span>
                </>
              )}
            </Button>
          )}
          <Button variant="secondary" onClick={onProcessAnother}>
            <RotateCcw className="w-4 h-4" />
            <span>Process Another Batch</span>
          </Button>
        </div>
      </div>

      {actionMessage && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-950/35 px-4 py-2.5 text-xs text-indigo-800 dark:text-indigo-200">
          {actionMessage}
        </div>
      )}

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl surface-card overflow-hidden relative p-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10 card-wash-indigo" />
          <p className="relative text-xs text-slate-500 dark:text-slate-400">Processed Images</p>
          <p className="relative mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary.results.length}
            <span className="text-sm font-normal text-slate-400"> / {summary.totalImages}</span>
          </p>
          <p className="relative mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span className="text-emerald-600 dark:text-emerald-400">{summary.succeeded} succeeded</span>
            {' · '}
            <span className={summary.failed > 0 ? 'text-red-600 dark:text-red-400' : ''}>
              {summary.failed} failed
            </span>
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10 card-wash-mint" />
          <p className="relative text-xs text-slate-500 dark:text-slate-400">Total Original Size</p>
          <p className="relative mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytes(summary.totalOriginalSize)}
          </p>
          <p className="relative mt-1 text-xs text-slate-500 dark:text-slate-400">
            Original files untouched
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10 card-wash-violet" />
          <p className="relative text-xs text-slate-500 dark:text-slate-400">Total Output Size</p>
          <p className="relative mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytes(summary.totalOutputSize)}
          </p>
          <p className="relative mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {summary.compressionSummary}
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10 card-wash-indigo" />
          <p className="relative text-xs text-slate-500 dark:text-slate-400">
            {savedPositive ? 'Total Storage Saved' : 'Size Increase'}
          </p>
          <p
            className={cn(
              'relative mt-1.5 text-2xl font-semibold font-mono tabular-nums',
              savedPositive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            )}
          >
            {savedPositive ? formatBytes(summary.storageSavedBytes) : `+${formatBytes(Math.abs(summary.storageSavedBytes))}`}
          </p>
          <p className="relative mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {pctLabel} overall change
          </p>
        </div>
      </div>

      {/* Results Table */}
      <div className="rounded-2xl surface-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/75 dark:border-white/[0.07] flex items-center justify-between gap-3 flex-wrap">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search results…"
              className="h-8 pl-8 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-[#0D101D]">
            {(
              [
                { id: 'all', label: `All (${summary.results.length})` },
                { id: 'success', label: `Succeeded (${summary.succeeded})` },
                { id: 'failed', label: `Failed (${summary.failed + summary.skipped})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-[#1E2540] text-[#4F46E5] dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/75 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0E1120]/70 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Image</th>
                <th className="py-2.5 px-3">Dimensions</th>
                <th className="py-2.5 px-3">File Size</th>
                <th className="py-2.5 px-3">Format</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/65 dark:divide-white/[0.06] text-xs">
              {filtered.map((item) => {
                const deltaPct =
                  item.originalSize > 0 && item.status === 'success'
                    ? ((item.outputSize - item.originalSize) / item.originalSize) * 100
                    : 0;

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-indigo-50/35 dark:hover:bg-indigo-500/[0.06] transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3 min-w-[200px] max-w-xs">
                        <div className="w-10 h-10 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] shrink-0 checkerboard-bg">
                          {item.thumbnailUrl && (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.originalFilename}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.outputFilename || item.originalFilename}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            Source: {item.originalFilename}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {item.originalWidth > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <span>
                            {item.originalWidth}×{item.originalHeight}
                          </span>
                          {item.outputWidth > 0 && (
                            <>
                              <ArrowRight className="w-3 h-3 text-slate-400" />
                              <span className="text-slate-900 dark:text-white font-medium">
                                {item.outputWidth}×{item.outputHeight}
                              </span>
                            </>
                          )}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {item.status === 'success' ? (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatBytes(item.originalSize)}
                          </span>
                          <span className="mx-1 text-slate-400">→</span>
                          <span className="text-slate-900 dark:text-white font-medium">
                            {formatBytes(item.outputSize)}
                          </span>
                          <span
                            className={cn(
                              'ml-1.5',
                              deltaPct <= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            )}
                          >
                            ({deltaPct > 0 ? '+' : ''}
                            {deltaPct.toFixed(0)}%)
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">{formatBytes(item.originalSize)}</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatFormatLabel(item.outputFormat)}
                    </td>

                    <td className="py-2.5 px-3">
                      {item.status === 'success' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Saved</span>
                        </span>
                      ) : item.status === 'skipped' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[200px]" title={item.error}>
                            Skipped
                          </span>
                        </span>
                      ) : (
                        <div className="flex items-start gap-1 text-red-600 dark:text-red-400">
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="max-w-[220px] leading-snug" title={item.error}>
                            {item.error || 'Processing failed'}
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {item.status === 'success' && (
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onInspectResult(item)}
                            title="Compare Before & After"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Compare</span>
                          </Button>
                          {item.outputBlob && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => downloadSingleResult(item)}
                              title="Download file"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
