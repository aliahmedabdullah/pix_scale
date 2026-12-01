import React, { useState } from 'react';
import { History, FolderOpen, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import type { HistoryRecord } from '../types';
import { cn, formatBytes, formatDuration } from '../lib/utils';
import { Button, Dialog } from './ui/primitives';

interface HistoryViewProps {
  records: HistoryRecord[];
  onOpenFolder: (path: string) => void;
  onClearHistory: () => void;
  statusNotice?: string | null;
}

export function HistoryView({
  records,
  onOpenFolder,
  onClearHistory,
  statusNotice,
}: HistoryViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Processing History
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Stored locally on this machine. Only batch metadata is saved — image binaries are never stored in the database.
          </p>
        </div>

        {records.length > 0 && (
          <Button variant="secondary" size="sm" onClick={() => setConfirmClear(true)}>
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </Button>
        )}
      </div>

      {statusNotice && (
        <div className="rounded-xl surface-card px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
          {statusNotice}
        </div>
      )}

      {records.length === 0 ? (
        <div className="rounded-2xl surface-card overflow-hidden relative p-14 text-center">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 card-wash-indigo" />
          <div className="relative">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1A2036] border border-indigo-200/70 dark:border-indigo-500/25 text-[#5B6EF5] dark:text-indigo-400 shadow-xs flex items-center justify-center mx-auto">
              <History className="w-5 h-5" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
              No batches recorded yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Completed image resize and conversion runs will automatically appear here with their configuration, output directory, and size savings.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/75 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0E1120]/70 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Date &amp; Time</th>
                  <th className="py-2.5 px-3">Batch</th>
                  <th className="py-2.5 px-3">Configuration</th>
                  <th className="py-2.5 px-3">Size Change</th>
                  <th className="py-2.5 px-3">Output Directory</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/65 dark:divide-white/[0.06] text-xs">
                {records.map((rec) => {
                  const dt = new Date(rec.timestamp);
                  const saved = rec.totalOriginalSize - rec.totalOutputSize;
                  const pct =
                    rec.totalOriginalSize > 0
                      ? ((rec.totalOutputSize - rec.totalOriginalSize) / rec.totalOriginalSize) * 100
                      : 0;

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-indigo-50/35 dark:hover:bg-indigo-500/[0.06] transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <div>{dt.toLocaleDateString()}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {dt.toLocaleTimeString()} · {formatDuration(rec.elapsedMs)}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {rec.totalImages} {rec.totalImages === 1 ? 'image' : 'images'}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] mt-0.5">
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            {rec.succeeded}
                          </span>
                          {rec.failed > 0 && (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                              <AlertCircle className="w-3 h-3" />
                              {rec.failed}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {rec.resizeConfig}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {rec.outputFormat} · {rec.compressionSettings}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums">
                        <div className="text-slate-700 dark:text-slate-300">
                          {formatBytes(rec.totalOriginalSize)} → {formatBytes(rec.totalOutputSize)}
                        </div>
                        <div
                          className={cn(
                            'text-[11px] mt-0.5',
                            saved >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          )}
                        >
                          {saved >= 0
                            ? `Saved ${formatBytes(saved)} (${pct.toFixed(1)}%)`
                            : `+${formatBytes(Math.abs(saved))} (+${Math.abs(pct).toFixed(1)}%)`}
                        </div>
                      </td>

                      <td className="py-3 px-3 max-w-[220px]">
                        <span
                          className="block truncate font-mono text-[11px] text-slate-600 dark:text-slate-400"
                          title={rec.outputDirectory}
                        >
                          {rec.outputDirectory}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onOpenFolder(rec.outputDirectory)}
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Open Folder</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear Processing History?"
        description="This removes all batch history records from local storage. Processed image files on disk are unaffected."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmClear(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setConfirmClear(false);
              onClearHistory();
            }}
          >
            Clear History
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
