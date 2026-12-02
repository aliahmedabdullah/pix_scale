import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { AlertCircle, CheckCircle2, Play, X } from 'lucide-react';
import type {
  AppSettings,
  BatchConfig,
  BatchProgressEvent,
  BatchSummary,
  DimensionPreset,
  HistoryRecord,
  NavSection,
  ProcessedImageResult,
  ProcessingState,
  QueuedImage,
  SystemInfo,
} from './types';
import { BUILTIN_PRESETS, settingsToBatchConfig } from './lib/utils';
import {
  cancelBatchProcessing,
  clearProcessingHistory,
  getProcessingHistory,
  getSystemInfo,
  inspectDroppedPathsNative,
  isTauriRuntime,
  loadSettings,
  openOutputFolder,
  pauseBatchProcessing,
  resetSelectedOutputFolder,
  resumeBatchProcessing,
  saveSettings,
  selectImagesNative,
  selectInputFolderNative,
  selectOutputFolder,
  startBatchProcessing,
} from './lib/backend';
import { extractDroppedFiles, inspectWebFile } from './lib/webEngine';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { DropZone } from './components/DropZone';
import { QueueView } from './components/QueueView';
import { BatchConfigPanel } from './components/BatchConfigPanel';
import { ProcessingView } from './components/ProcessingView';
import { ResultsView } from './components/ResultsView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';
import { ImagePreviewModal, type PreviewTarget } from './components/ImagePreviewModal';
import { Button } from './components/ui/primitives';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [config, setConfig] = useState<BatchConfig>(() => settingsToBatchConfig(loadSettings()));
  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [systemInfo, setSystemInfo] = useState<SystemInfo>({
    runtime: isTauriRuntime() ? 'tauri' : 'web',
    cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    platform: 'Desktop',
    version: '1.0.0',
  });

  const [queue, setQueue] = useState<QueuedImage[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [nativeDragging, setNativeDragging] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    type: 'info' | 'warning';
    message: string;
  } | null>(null);

  const [processingState, setProcessingState] = useState<ProcessingState>('idle');
  const [progress, setProgress] = useState<BatchProgressEvent | null>(null);
  const [lastSummary, setLastSummary] = useState<BatchSummary | null>(null);
  const [resultNotice, setResultNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [resolvedDark, setResolvedDark] = useState<boolean>(true);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const allPresets = useMemo(
    () => [...BUILTIN_PRESETS, ...settings.customPresets],
    [settings.customPresets]
  );

  const includeSubfoldersRef = useRef(settings.includeSubfolders);
  includeSubfoldersRef.current = settings.includeSubfolders;

  // Apply Dark / Light / System theme cleanly
  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      root.classList.toggle('dark', dark);
      setResolvedDark(dark);
    };

    if (settings.theme === 'dark') {
      apply(true);
      return;
    }
    if (settings.theme === 'light') {
      apply(false);
      return;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings.theme]);

  const handleToggleTheme = useCallback(() => {
    const nextTheme = resolvedDark ? 'light' : 'dark';
    const next = { ...settings, theme: nextTheme as AppSettings['theme'] };
    setSettings(next);
    saveSettings(next);
  }, [resolvedDark, settings]);

  // Persist settings locally whenever changed
  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    setConfig((prev) => ({
      ...prev,
      workerConcurrency: next.workerConcurrency,
    }));
  }, []);

  const handleApplyDefaultsToBatch = useCallback(() => {
    setConfig(settingsToBatchConfig(settings));
    setImportNotice({
      type: 'info',
      message: 'Workspace configuration updated from your saved defaults.',
    });
    setActiveNav('home');
  }, [settings]);

  // Deduplicate and merge newly scanned images into queue
  const mergeIntoQueue = useCallback(
    (incoming: QueuedImage[], skippedErrors: string[]) => {
      let addedCount = 0;
      let duplicateCount = 0;

      setQueue((prev) => {
        const existingKeys = new Set(
          prev.map((img) =>
            img.file
              ? `${img.relativePath}::${img.fileSize}::${img.file.lastModified}`
              : img.path.toLowerCase()
          )
        );

        const next = [...prev];
        for (const item of incoming) {
          const key = item.file
            ? `${item.relativePath}::${item.fileSize}::${item.file.lastModified}`
            : item.path.toLowerCase();
          if (existingKeys.has(key)) {
            duplicateCount++;
            continue;
          }
          existingKeys.add(key);
          next.push(item);
          addedCount++;
        }
        return next;
      });

      const parts: string[] = [];
      if (addedCount > 0) {
        parts.push(`Added ${addedCount} ${addedCount === 1 ? 'image' : 'images'}`);
      }
      if (duplicateCount > 0) {
        parts.push(`skipped ${duplicateCount} duplicate${duplicateCount === 1 ? '' : 's'}`);
      }
      if (skippedErrors.length > 0) {
        parts.push(
          `ignored ${skippedErrors.length} unsupported or unreadable file${skippedErrors.length === 1 ? '' : 's'}`
        );
      }

      if (parts.length > 0) {
        setImportNotice({
          type: skippedErrors.length > 0 ? 'warning' : 'info',
          message: `${parts.join(', ')}.`,
        });
      }
    },
    []
  );

  // Load system info & history on mount, and attach native Tauri drag-and-drop listener
  useEffect(() => {
    getSystemInfo().then(setSystemInfo).catch(() => {});
    getProcessingHistory().then(setHistory).catch(() => {});

    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        const payload = event.payload;
        if (payload.type === 'enter' || payload.type === 'over') {
          setNativeDragging(true);
        } else if (payload.type === 'leave') {
          setNativeDragging(false);
        } else if (payload.type === 'drop') {
          setNativeDragging(false);
          if (!payload.paths || payload.paths.length === 0) return;
          setIsImporting(true);
          try {
            const items = await inspectDroppedPathsNative(
              payload.paths,
              includeSubfoldersRef.current
            );
            mergeIntoQueue(items, []);
          } catch (err) {
            setImportNotice({
              type: 'warning',
              message: err instanceof Error ? err.message : 'Failed to import dropped files',
            });
          } finally {
            setIsImporting(false);
          }
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, [mergeIntoQueue]);

  // Process a list of browser File objects with controlled inspection batches
  const ingestWebFiles = useCallback(
    async (entries: Array<{ file: File; relativePath: string }>) => {
      if (entries.length === 0) return;
      setIsImporting(true);
      setImportNotice(null);

      const inspected: QueuedImage[] = [];
      const errors: string[] = [];

      // Inspect in small chunks of 6 so large folder drops never freeze UI
      const chunkSize = 6;
      for (let i = 0; i < entries.length; i += chunkSize) {
        const slice = entries.slice(i, i + chunkSize);
        const results = await Promise.all(
          slice.map(({ file, relativePath }) => inspectWebFile(file, relativePath))
        );
        for (const res of results) {
          if (res.item) inspected.push(res.item);
          else if (res.error) errors.push(res.error);
        }
      }

      mergeIntoQueue(inspected, errors);
      setIsImporting(false);
    },
    [mergeIntoQueue]
  );

  const handlePickImages = useCallback(async () => {
    if (isTauriRuntime()) {
      setIsImporting(true);
      try {
        const items = await selectImagesNative();
        mergeIntoQueue(items, []);
      } catch (err) {
        setImportNotice({
          type: 'warning',
          message: err instanceof Error ? err.message : 'Failed to open file dialog',
        });
      } finally {
        setIsImporting(false);
      }
      return;
    }
    fileInputRef.current?.click();
  }, [mergeIntoQueue]);

  const handlePickFolder = useCallback(async () => {
    if (isTauriRuntime()) {
      setIsImporting(true);
      try {
        const items = await selectInputFolderNative(settings.includeSubfolders);
        mergeIntoQueue(items, []);
      } catch (err) {
        setImportNotice({
          type: 'warning',
          message: err instanceof Error ? err.message : 'Failed to scan folder',
        });
      } finally {
        setIsImporting(false);
      }
      return;
    }
    folderInputRef.current?.click();
  }, [mergeIntoQueue, settings.includeSubfolders]);

  const handleFileInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      await ingestWebFiles(
        files.map((file) => ({ file, relativePath: file.name }))
      );
    },
    [ingestWebFiles]
  );

  const handleFolderInputChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;

      const filtered = settings.includeSubfolders
        ? files
        : files.filter((f) => {
            const rel = f.webkitRelativePath || f.name;
            // Root folder files have depth 2: "FolderName/image.jpg"
            return rel.split('/').length <= 2;
          });

      await ingestWebFiles(
        filtered.map((file) => ({
          file,
          relativePath: file.webkitRelativePath || file.name,
        }))
      );
    },
    [ingestWebFiles, settings.includeSubfolders]
  );

  const handleDropDataTransfer = useCallback(
    async (dataTransfer: DataTransfer) => {
      if (isTauriRuntime()) return;
      setIsImporting(true);
      try {
        const entries = await extractDroppedFiles(
          dataTransfer,
          settings.includeSubfolders
        );
        await ingestWebFiles(entries);
      } finally {
        setIsImporting(false);
      }
    },
    [ingestWebFiles, settings.includeSubfolders]
  );

  const handleRemoveImage = useCallback((id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearQueue = useCallback(() => {
    setQueue([]);
    setImportNotice(null);
  }, []);

  const handleAddCustomPreset = useCallback(
    (preset: DimensionPreset) => {
      const next = {
        ...settings,
        customPresets: [...settings.customPresets, preset],
      };
      handleUpdateSettings(next);
    },
    [settings, handleUpdateSettings]
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string) => {
      const next = {
        ...settings,
        customPresets: settings.customPresets.filter((p) => p.id !== id),
      };
      handleUpdateSettings(next);
    },
    [settings, handleUpdateSettings]
  );

  const handleSelectOutputFolder = useCallback(async () => {
    const picked = await selectOutputFolder();
    if (picked) {
      setConfig((prev) => ({
        ...prev,
        output: {
          ...prev.output,
          outputFolder: picked,
          useDefaultSubfolder: false,
        },
      }));
    } else if (!isTauriRuntime()) {
      setImportNotice({
        type: 'info',
        message:
          'Direct folder picking requires Chrome/Edge desktop or the native Tauri app. Processed files can still be downloaded as a structured ZIP archive.',
      });
    }
  }, []);

  const handleResetOutputFolder = useCallback(() => {
    resetSelectedOutputFolder();
    setConfig((prev) => ({
      ...prev,
      output: {
        ...prev.output,
        outputFolder: '',
        useDefaultSubfolder: true,
      },
    }));
  }, []);

  const handleBrowseDefaultFolder = useCallback(async () => {
    const picked = await selectOutputFolder();
    if (picked) {
      handleUpdateSettings({ ...settings, defaultOutputFolder: picked });
    }
  }, [settings, handleUpdateSettings]);

  const releaseSummaryObjectUrls = useCallback((summary: BatchSummary | null) => {
    if (!summary) return;
    for (const r of summary.results) {
      if (r.originalUrl?.startsWith('blob:')) URL.revokeObjectURL(r.originalUrl);
      if (r.outputUrl?.startsWith('blob:')) URL.revokeObjectURL(r.outputUrl);
    }
  }, []);

  const handleStartProcessing = useCallback(async () => {
    if (queue.length === 0 || processingState === 'running') return;

    releaseSummaryObjectUrls(lastSummary);
    setLastSummary(null);
    setResultNotice(null);
    setActiveNav('home');
    setProcessingState('running');
    setProgress({
      batchId: '',
      state: 'running',
      total: queue.length,
      completed: 0,
      succeeded: 0,
      failed: 0,
      remaining: queue.length,
      percentage: 0,
      currentFilename: queue[0]?.filename || '',
      currentFileProgress: 0,
      imagesPerSecond: 0,
      elapsedMs: 0,
      estimatedRemainingMs: null,
    });

    try {
      const summary = await startBatchProcessing(
        queue,
        config,
        allPresets,
        (ev) => {
          setProgress(ev);
          setProcessingState(ev.state);
        }
      );
      setLastSummary(summary);
      setProcessingState(summary.state === 'cancelled' ? 'cancelled' : 'completed');

      const updatedHistory = await getProcessingHistory();
      setHistory(updatedHistory);
    } catch (err) {
      setProcessingState('idle');
      setImportNotice({
        type: 'warning',
        message: err instanceof Error ? err.message : 'Batch processing encountered an error.',
      });
    }
  }, [queue, processingState, lastSummary, releaseSummaryObjectUrls, config, allPresets]);

  const handlePause = useCallback(async () => {
    await pauseBatchProcessing();
    setProcessingState('paused');
    setProgress((p) => (p ? { ...p, state: 'paused' } : p));
  }, []);

  const handleResume = useCallback(async () => {
    await resumeBatchProcessing();
    setProcessingState('running');
    setProgress((p) => (p ? { ...p, state: 'running' } : p));
  }, []);

  const handleCancel = useCallback(async () => {
    await cancelBatchProcessing();
  }, []);

  const handleOpenResultFolder = useCallback(async () => {
    if (!lastSummary) return;
    try {
      const msg = await openOutputFolder(lastSummary.outputDirectory, lastSummary);
      if (msg) setResultNotice(msg);
    } catch (err) {
      setResultNotice(
        err instanceof Error ? err.message : 'Unable to open output folder.'
      );
    }
  }, [lastSummary]);

  const handleOpenHistoryFolder = useCallback(async (path: string) => {
    try {
      const msg = await openOutputFolder(path);
      if (msg) setHistoryNotice(msg);
    } catch (err) {
      setHistoryNotice(
        err instanceof Error ? err.message : 'Unable to open directory.'
      );
    }
  }, []);

  const handleClearHistory = useCallback(async () => {
    await clearProcessingHistory();
    setHistory([]);
    setHistoryNotice(null);
  }, []);

  const handleProcessAnother = useCallback(() => {
    releaseSummaryObjectUrls(lastSummary);
    setLastSummary(null);
    setProgress(null);
    setProcessingState('idle');
    setResultNotice(null);
    setQueue([]);
    setActiveNav('home');
  }, [lastSummary, releaseSummaryObjectUrls]);

  const isBusy = processingState === 'running' || processingState === 'paused';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#EEF3FB] dark:bg-[#0B0E18] text-slate-900 dark:text-slate-100">
      {/* Hidden local file & folder pickers for offline web runtime */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={handleFolderInputChange}
        className="hidden"
      />

      {/* Top Application Header */}
      <Header
        processingState={processingState}
        progress={progress}
        queueCount={queue.length}
        theme={settings.theme}
        resolvedDark={resolvedDark}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setActiveNav('settings')}
        onOpenActiveBatch={() => setActiveNav('home')}
      />

      {/* Main Body: Sidebar + Ambient Mesh Content Viewport */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          activeSection={activeNav}
          onNavigate={setActiveNav}
          queueCount={queue.length}
          historyCount={history.length}
          runtime={systemInfo.runtime}
        />

        <main className="flex-1 min-w-0 overflow-y-auto p-6 app-mesh-canvas">
          {/* Import / Validation Notice */}
          {importNotice && (activeNav === 'home' || activeNav === 'queue') && (
            <div
              className={`mb-5 rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-xs shadow-xs ${
                importNotice.type === 'warning'
                  ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                  : 'surface-card text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {importNotice.type === 'warning' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-500" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                )}
                <span>{importNotice.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setImportNotice(null)}
                aria-label="Dismiss notice"
                className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* HOME WORKSPACE */}
          {activeNav === 'home' && (
            <>
              {isBusy && progress ? (
                <ProcessingView
                  progress={progress}
                  onPause={handlePause}
                  onResume={handleResume}
                  onCancel={handleCancel}
                />
              ) : lastSummary ? (
                <ResultsView
                  summary={lastSummary}
                  runtime={systemInfo.runtime}
                  onOpenOutputFolder={handleOpenResultFolder}
                  onInspectResult={(item: ProcessedImageResult) =>
                    setPreviewTarget({ mode: 'result', resultItem: item })
                  }
                  onProcessAnother={handleProcessAnother}
                  actionMessage={resultNotice}
                />
              ) : (
                <div className="flex flex-col lg:flex-row gap-6 items-start">
                  {/* Left Primary Column: DropZone + Queue */}
                  <div className="flex-1 min-w-0 w-full space-y-5">
                    <DropZone
                      compact={queue.length > 0}
                      isImporting={isImporting}
                      nativeDragging={nativeDragging}
                      includeSubfolders={settings.includeSubfolders}
                      onToggleSubfolders={(v) =>
                        handleUpdateSettings({ ...settings, includeSubfolders: v })
                      }
                      onPickImages={handlePickImages}
                      onPickFolder={handlePickFolder}
                      onDropDataTransfer={handleDropDataTransfer}
                    />

                    {queue.length > 0 && (
                      <QueueView
                        queue={queue}
                        config={config}
                        allPresets={allPresets}
                        onRemoveImage={handleRemoveImage}
                        onClearQueue={handleClearQueue}
                        onPreviewImage={(img) =>
                          setPreviewTarget({ mode: 'queued', queuedItem: img })
                        }
                        onPickImages={handlePickImages}
                        onPickFolder={handlePickFolder}
                        compactHeader
                      />
                    )}
                  </div>

                  {/* Right Configuration Column */}
                  <div className="w-full lg:w-[370px] xl:w-[395px] shrink-0 lg:sticky lg:top-0">
                    <BatchConfigPanel
                      config={config}
                      onChange={setConfig}
                      queue={queue}
                      customPresets={settings.customPresets}
                      onAddCustomPreset={handleAddCustomPreset}
                      onDeleteCustomPreset={handleDeleteCustomPreset}
                      onSelectOutputFolder={handleSelectOutputFolder}
                      onResetOutputFolder={handleResetOutputFolder}
                      onStartProcessing={handleStartProcessing}
                      isProcessing={isBusy}
                      runtime={systemInfo.runtime}
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {/* DEDICATED IMAGE QUEUE VIEW */}
          {activeNav === 'queue' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Image Queue
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Inspect dimensions, verify target sizes, preview before/after output, or manage queued files.
                  </p>
                </div>

                {queue.length > 0 && !isBusy && (
                  <Button variant="primary" onClick={handleStartProcessing}>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Processing ({queue.length})</span>
                  </Button>
                )}
              </div>

              <QueueView
                queue={queue}
                config={config}
                allPresets={allPresets}
                onRemoveImage={handleRemoveImage}
                onClearQueue={handleClearQueue}
                onPreviewImage={(img) =>
                  setPreviewTarget({ mode: 'queued', queuedItem: img })
                }
                onPickImages={handlePickImages}
                onPickFolder={handlePickFolder}
              />
            </div>
          )}

          {/* PROCESSING HISTORY */}
          {activeNav === 'history' && (
            <HistoryView
              records={history}
              onOpenFolder={handleOpenHistoryFolder}
              onClearHistory={handleClearHistory}
              statusNotice={historyNotice}
            />
          )}

          {/* SETTINGS */}
          {activeNav === 'settings' && (
            <SettingsView
              settings={settings}
              systemInfo={systemInfo}
              onUpdateSettings={handleUpdateSettings}
              onBrowseDefaultFolder={handleBrowseDefaultFolder}
              onApplyDefaultsToCurrentBatch={handleApplyDefaultsToBatch}
            />
          )}

          {/* ABOUT */}
          {activeNav === 'about' && <AboutView systemInfo={systemInfo} />}
        </main>
      </div>

      {/* Before / After Image Comparison Modal */}
      <ImagePreviewModal
        target={previewTarget}
        config={config}
        allPresets={allPresets}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
