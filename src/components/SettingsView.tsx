import React from 'react';
import { FolderOutput, RotateCcw, Sun, Moon, Monitor } from 'lucide-react';
import type {
  AppSettings,
  OutputFormatOption,
  ResizeMode,
  SystemInfo,
  ThemeMode,
} from '../types';
import { cn, getDefaultSettings } from '../lib/utils';
import { Button, Input, Slider, Switch } from './ui/primitives';

interface SettingsViewProps {
  settings: AppSettings;
  systemInfo: SystemInfo;
  onUpdateSettings: (next: AppSettings) => void;
  onBrowseDefaultFolder: () => void;
  onApplyDefaultsToCurrentBatch: () => void;
}

export function SettingsView({
  settings,
  systemInfo,
  onUpdateSettings,
  onBrowseDefaultFolder,
  onApplyDefaultsToCurrentBatch,
}: SettingsViewProps) {
  const update = (patch: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
  };

  const maxWorkers = Math.max(2, Math.min(16, systemInfo.cpuCores));

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Settings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Preferences are stored locally on your device. No account or cloud sync is used.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onApplyDefaultsToCurrentBatch}>
            Apply Defaults to Workspace
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onUpdateSettings(getDefaultSettings())}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </Button>
        </div>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-4">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 card-wash-indigo" />
        <h2 className="relative text-sm font-semibold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <div className="relative flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Application Theme
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Choose Dark, Light, or follow your operating system preference
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0D101D] border border-slate-200/70 dark:border-white/[0.06]">
            {(
              [
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'System', icon: Monitor },
              ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ theme: opt.id })}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
                    settings.theme === opt.id
                      ? 'bg-white dark:bg-[#1E2540] text-[#4F46E5] dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Default Output & Files */}
      <section className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 card-wash-mint" />
        <h2 className="relative text-sm font-semibold text-slate-900 dark:text-white">
          Output &amp; Scanning Defaults
        </h2>

        <div className="relative space-y-1.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Default Output Folder
          </label>
          <div className="flex items-center gap-2">
            <Input
              value={settings.defaultOutputFolder}
              onChange={(e) => update({ defaultOutputFolder: e.target.value })}
              className="font-mono text-xs"
            />
            <Button variant="secondary" size="sm" onClick={onBrowseDefaultFolder}>
              <FolderOutput className="w-3.5 h-3.5 text-[#5B6EF5] dark:text-indigo-400" />
              <span>Browse</span>
            </Button>
          </div>
        </div>

        <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="def-suffix"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Filename Suffix
            </label>
            <Input
              id="def-suffix"
              value={settings.defaultFilenameSuffix}
              onChange={(e) => update({ defaultFilenameSuffix: e.target.value })}
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="def-format"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Output Format
            </label>
            <select
              id="def-format"
              value={settings.defaultOutputFormat}
              onChange={(e) =>
                update({ defaultOutputFormat: e.target.value as OutputFormatOption })
              }
              className="h-9 w-full rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#0D101D] px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="original">Keep Original Format</option>
              <option value="jpeg">JPG / JPEG</option>
              <option value="png">PNG</option>
              <option value="webp">WebP</option>
            </select>
          </div>
        </div>

        <div className="relative pt-3 border-t border-slate-200/75 dark:border-white/[0.07] space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Include subfolders when scanning folders
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Recursively discover supported images in nested directories
              </p>
            </div>
            <Switch
              checked={settings.includeSubfolders}
              onCheckedChange={(v) => update({ includeSubfolders: v })}
              ariaLabel="Include subfolders"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Automatically open output folder after processing
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Opens the destination folder in your OS file manager upon batch completion
              </p>
            </div>
            <Switch
              checked={settings.autoOpenOutputFolder}
              onCheckedChange={(v) => update({ autoOpenOutputFolder: v })}
              ariaLabel="Auto open output folder"
            />
          </div>
        </div>
      </section>

      {/* Default Resize & Quality */}
      <section className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 card-wash-violet" />
        <h2 className="relative text-sm font-semibold text-slate-900 dark:text-white">
          Resize &amp; Compression Defaults
        </h2>

        <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="def-resize-mode"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Resize Mode
            </label>
            <select
              id="def-resize-mode"
              value={settings.defaultResizeMode}
              onChange={(e) => update({ defaultResizeMode: e.target.value as ResizeMode })}
              className="h-9 w-full rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#0D101D] px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="custom">Custom Dimensions</option>
              <option value="preset">Preset Dimensions</option>
              <option value="percentage">Percentage</option>
              <option value="longest_side">Longest Side</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="def-w"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Width (px)
            </label>
            <Input
              id="def-w"
              type="number"
              min={16}
              max={32000}
              value={settings.defaultWidth}
              onChange={(e) =>
                update({ defaultWidth: Math.max(16, parseInt(e.target.value, 10) || 1920) })
              }
              className="font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="def-h"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Height (px)
            </label>
            <Input
              id="def-h"
              type="number"
              min={16}
              max={32000}
              value={settings.defaultHeight}
              onChange={(e) =>
                update({ defaultHeight: Math.max(16, parseInt(e.target.value, 10) || 1080) })
              }
              className="font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Default JPEG Quality
              </span>
              <span className="font-mono tabular-nums text-[#5B6EF5] dark:text-indigo-400 font-semibold">
                {settings.defaultJpegQuality}%
              </span>
            </div>
            <Slider
              min={1}
              max={100}
              value={settings.defaultJpegQuality}
              onChange={(v) => update({ defaultJpegQuality: v })}
              ariaLabel="Default JPEG Quality"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Default WebP Quality
              </span>
              <span className="font-mono tabular-nums text-[#5B6EF5] dark:text-indigo-400 font-semibold">
                {settings.defaultWebpQuality}%
              </span>
            </div>
            <Slider
              min={1}
              max={100}
              value={settings.defaultWebpQuality}
              onChange={(v) => update({ defaultWebpQuality: v })}
              ariaLabel="Default WebP Quality"
            />
          </div>
        </div>
      </section>

      {/* Performance */}
      <section className="rounded-2xl surface-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Worker Concurrency
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Controls parallel image processing threads ({systemInfo.cpuCores} logical CPU cores detected). Lower values reduce peak RAM usage on very large images.
            </p>
          </div>
          <span className="text-sm font-mono tabular-nums font-semibold text-[#5B6EF5] dark:text-indigo-400">
            {settings.workerConcurrency} {settings.workerConcurrency === 1 ? 'worker' : 'workers'}
          </span>
        </div>

        <Slider
          min={1}
          max={maxWorkers}
          value={Math.min(settings.workerConcurrency, maxWorkers)}
          onChange={(v) => update({ workerConcurrency: v })}
          ariaLabel="Worker concurrency"
        />
      </section>
    </div>
  );
}
