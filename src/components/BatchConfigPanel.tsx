import React, { useMemo, useState } from 'react';
import {
  Lock,
  Unlock,
  FolderOutput,
  Play,
  Plus,
  Trash2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type {
  BatchConfig,
  DimensionPreset,
  FitMode,
  OutputFormatOption,
  PngCompressionLevel,
  QueuedImage,
  ResizeMode,
} from '../types';
import {
  BUILTIN_PRESETS,
  PERCENTAGE_OPTIONS,
  buildOutputFilename,
  cn,
  estimateBatchOutput,
  formatBytes,
} from '../lib/utils';
import { Button, Input, Slider, Switch } from './ui/primitives';

interface BatchConfigPanelProps {
  config: BatchConfig;
  onChange: (next: BatchConfig) => void;
  queue: QueuedImage[];
  customPresets: DimensionPreset[];
  onAddCustomPreset: (preset: DimensionPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onSelectOutputFolder: () => void;
  onResetOutputFolder: () => void;
  onStartProcessing: () => void;
  isProcessing: boolean;
  runtime: 'tauri' | 'web';
}

const FIT_MODE_INFO: Record<FitMode, { label: string; description: string }> = {
  contain: {
    label: 'Contain',
    description: 'Fits entirely inside target dimensions without cropping, preserving aspect ratio.',
  },
  cover: {
    label: 'Cover',
    description: 'Fills exact target dimensions and crops excess edges from the center.',
  },
  fill: {
    label: 'Fill',
    description: 'Resizes to exact width and height, stretching aspect ratio if needed.',
  },
};

const BG_COLOR_PRESETS = [
  { label: 'White', hex: '#FFFFFF' },
  { label: 'Black', hex: '#000000' },
  { label: 'Light Gray', hex: '#F1F5F9' },
  { label: 'Charcoal', hex: '#1E293B' },
];

export function BatchConfigPanel({
  config,
  onChange,
  queue,
  customPresets,
  onAddCustomPreset,
  onDeleteCustomPreset,
  onSelectOutputFolder,
  onResetOutputFolder,
  onStartProcessing,
  isProcessing,
  runtime,
}: BatchConfigPanelProps) {
  const [activeTab, setActiveTab] = useState<'resize' | 'format' | 'output'>('resize');
  const [showNewPreset, setShowNewPreset] = useState(false);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetW, setNewPresetW] = useState('1200');
  const [newPresetH, setNewPresetH] = useState('630');

  const allPresets = useMemo(
    () => [...BUILTIN_PRESETS, ...customPresets],
    [customPresets]
  );

  const referenceAspect = useMemo(() => {
    if (queue.length > 0 && queue[0].width > 0 && queue[0].height > 0) {
      return queue[0].width / queue[0].height;
    }
    return 16 / 9;
  }, [queue]);

  const estimate = useMemo(
    () => estimateBatchOutput(queue, config, allPresets),
    [queue, config, allPresets]
  );

  const sampleFilename = useMemo(() => {
    const sample = queue[0];
    const origName = sample?.filename || 'photo.jpg';
    const targetFmt =
      config.compression.outputFormat === 'original'
        ? sample?.format || 'jpeg'
        : config.compression.outputFormat;
    return buildOutputFilename(origName, config.output.filenameSuffix, targetFmt);
  }, [queue, config.compression.outputFormat, config.output.filenameSuffix]);

  const updateResize = (patch: Partial<BatchConfig['resize']>) => {
    onChange({ ...config, resize: { ...config.resize, ...patch } });
  };

  const updateCompression = (patch: Partial<BatchConfig['compression']>) => {
    onChange({ ...config, compression: { ...config.compression, ...patch } });
  };

  const updateOutput = (patch: Partial<BatchConfig['output']>) => {
    onChange({ ...config, output: { ...config.output, ...patch } });
  };

  const handleWidthChange = (rawVal: string) => {
    const val = Math.max(1, Math.min(32000, parseInt(rawVal, 10) || 1));
    if (config.resize.lockAspectRatio) {
      const nextH = Math.max(1, Math.round(val / referenceAspect));
      updateResize({ width: val, height: nextH });
    } else {
      updateResize({ width: val });
    }
  };

  const handleHeightChange = (rawVal: string) => {
    const val = Math.max(1, Math.min(32000, parseInt(rawVal, 10) || 1));
    if (config.resize.lockAspectRatio) {
      const nextW = Math.max(1, Math.round(val * referenceAspect));
      updateResize({ width: nextW, height: val });
    } else {
      updateResize({ height: val });
    }
  };

  const handleSavePreset = () => {
    const w = Math.max(1, Math.min(32000, parseInt(newPresetW, 10) || 0));
    const h = Math.max(1, Math.min(32000, parseInt(newPresetH, 10) || 0));
    if (!w || !h) return;
    const preset: DimensionPreset = {
      id: `custom-${Date.now()}`,
      label: newPresetLabel.trim() || `${w} × ${h} Custom`,
      width: w,
      height: h,
      category: 'Custom',
      isCustom: true,
    };
    onAddCustomPreset(preset);
    updateResize({ mode: 'preset', presetId: preset.id, width: w, height: h });
    setNewPresetLabel('');
    setShowNewPreset(false);
  };

  const showJpegSettings =
    config.compression.outputFormat === 'jpeg' ||
    config.compression.outputFormat === 'original';
  const showWebpSettings =
    config.compression.outputFormat === 'webp' ||
    config.compression.outputFormat === 'original';
  const showPngSettings =
    config.compression.outputFormat === 'png' ||
    config.compression.outputFormat === 'original';

  return (
    <section className="rounded-2xl surface-card flex flex-col overflow-hidden">
      {/* Top Config Tabs */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-200/75 dark:border-white/[0.07] card-wash-violet flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#0D101D] border border-slate-200/60 dark:border-white/[0.06] w-full">
          {(
            [
              { id: 'resize', label: 'Resize' },
              { id: 'format', label: 'Format & Quality' },
              { id: 'output', label: 'Output' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer',
                activeTab === tab.id
                  ? 'bg-white dark:bg-[#1E243C] text-[#4F46E5] dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div className="p-4 space-y-5 flex-1 overflow-y-auto">
        {activeTab === 'resize' && (
          <>
            {/* Resize Mode Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Resize Mode
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'custom', label: 'Custom Dimensions' },
                    { id: 'preset', label: 'Presets' },
                    { id: 'percentage', label: 'Percentage' },
                    { id: 'longest_side', label: 'Longest Side' },
                  ] as Array<{ id: ResizeMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      if (mode.id === 'preset') {
                        const preset =
                          allPresets.find((p) => p.id === config.resize.presetId) ?? allPresets[0];
                        updateResize({
                          mode: 'preset',
                          presetId: preset.id,
                          width: preset.width,
                          height: preset.height,
                          fitMode:
                            config.resize.mode !== 'preset' && config.resize.fitMode === 'contain'
                              ? 'cover'
                              : config.resize.fitMode,
                        });
                      } else {
                        updateResize({ mode: mode.id });
                      }
                    }}
                    className={cn(
                      'px-3 py-2 rounded-xl text-xs font-medium border text-left transition-all cursor-pointer whitespace-nowrap truncate',
                      config.resize.mode === mode.id
                        ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                        : 'border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* A. Custom Dimensions */}
            {config.resize.mode === 'custom' && (
              <div className="space-y-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1 space-y-1.5">
                    <label
                      htmlFor="resize-width"
                      className="block text-xs text-slate-600 dark:text-slate-400"
                    >
                      Width (px)
                    </label>
                    <Input
                      id="resize-width"
                      type="number"
                      min={1}
                      max={32000}
                      value={config.resize.width}
                      onChange={(e) => handleWidthChange(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextLocked = !config.resize.lockAspectRatio;
                      updateResize({
                        lockAspectRatio: nextLocked,
                        fitMode:
                          !nextLocked && config.resize.fitMode === 'contain'
                            ? 'cover'
                            : config.resize.fitMode,
                      });
                    }}
                    title={
                      config.resize.lockAspectRatio
                        ? 'Aspect ratio locked — click to unlock'
                        : 'Aspect ratio unlocked — click to lock'
                    }
                    aria-label="Toggle aspect ratio lock"
                    className={cn(
                      'h-9 w-9 shrink-0 rounded-xl border flex items-center justify-center transition-colors cursor-pointer',
                      config.resize.lockAspectRatio
                        ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                        : 'border-slate-200/90 dark:border-white/[0.1] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    {config.resize.lockAspectRatio ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <Unlock className="w-4 h-4" />
                    )}
                  </button>

                  <div className="flex-1 space-y-1.5">
                    <label
                      htmlFor="resize-height"
                      className="block text-xs text-slate-600 dark:text-slate-400"
                    >
                      Height (px)
                    </label>
                    <Input
                      id="resize-height"
                      type="number"
                      min={1}
                      max={32000}
                      value={config.resize.height}
                      onChange={(e) => handleHeightChange(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {config.resize.lockAspectRatio
                    ? 'Aspect ratio locked to original proportions.'
                    : 'Aspect ratio unlocked — target width and height are independent.'}
                </p>
              </div>
            )}

            {/* B. Presets */}
            {config.resize.mode === 'preset' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Dimension Presets
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewPreset((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5B6EF5] dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Custom Preset</span>
                  </button>
                </div>

                {showNewPreset && (
                  <div className="p-3 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0D101D] space-y-2.5">
                    <Input
                      placeholder="Preset name (e.g. Blog Cover)"
                      value={newPresetLabel}
                      onChange={(e) => setNewPresetLabel(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={32000}
                        placeholder="Width"
                        value={newPresetW}
                        onChange={(e) => setNewPresetW(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                      <Input
                        type="number"
                        min={1}
                        max={32000}
                        placeholder="Height"
                        value={newPresetH}
                        onChange={(e) => setNewPresetH(e.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowNewPreset(false)}
                      >
                        Cancel
                      </Button>
                      <Button size="sm" variant="primary" onClick={handleSavePreset}>
                        Save Preset
                      </Button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 max-h-56 overflow-y-auto pr-1">
                  {allPresets.map((preset) => {
                    const selected = config.resize.presetId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all',
                          selected
                            ? 'border-indigo-400/80 bg-[#EEF2FF] dark:bg-indigo-500/15 dark:border-indigo-500/45'
                            : 'border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateResize({
                              presetId: preset.id,
                              width: preset.width,
                              height: preset.height,
                            })
                          }
                          className="flex-1 flex items-center justify-between text-left cursor-pointer min-w-0"
                        >
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {preset.label}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                            {preset.width} × {preset.height}
                          </span>
                        </button>
                        {preset.isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPreset(preset.id)}
                            aria-label={`Delete preset ${preset.label}`}
                            className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* C. Percentage */}
            {config.resize.mode === 'percentage' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {PERCENTAGE_OPTIONS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        updateResize({
                          percentage: pct,
                          allowUpscaling: pct > 100 ? true : config.resize.allowUpscaling,
                        })
                      }
                      className={cn(
                        'py-2 rounded-xl border text-xs font-mono tabular-nums font-medium transition-all cursor-pointer',
                        config.resize.percentage === pct
                          ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                          : 'border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-pct"
                    className="block text-xs text-slate-600 dark:text-slate-400"
                  >
                    Custom Percentage (%)
                  </label>
                  <Input
                    id="custom-pct"
                    type="number"
                    min={1}
                    max={500}
                    value={config.resize.percentage}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(500, Number(e.target.value) || 1));
                      updateResize({ percentage: val });
                    }}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* D. Longest Side */}
            {config.resize.mode === 'longest_side' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="longest-side-px"
                    className="block text-xs text-slate-600 dark:text-slate-400"
                  >
                    Maximum Longest Side (px)
                  </label>
                  <Input
                    id="longest-side-px"
                    type="number"
                    min={16}
                    max={32000}
                    value={config.resize.longestSide}
                    onChange={(e) =>
                      updateResize({
                        longestSide: Math.max(16, Math.min(32000, parseInt(e.target.value, 10) || 16)),
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1024, 1600, 2048, 3840].map((px) => (
                    <button
                      key={px}
                      type="button"
                      onClick={() => updateResize({ longestSide: px })}
                      className={cn(
                        'py-1.5 rounded-lg border text-xs font-mono tabular-nums transition-colors cursor-pointer',
                        config.resize.longestSide === px
                          ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                          : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      )}
                    >
                      {px}px
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automatically calculates the shorter side while preserving each image’s exact aspect ratio.
                </p>
              </div>
            )}

            {/* E. Fit Modes (Custom & Preset) */}
            {(config.resize.mode === 'custom' || config.resize.mode === 'preset') && (
              <div className="space-y-2 pt-3 border-t border-slate-200/75 dark:border-white/[0.07]">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Fit Mode
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['contain', 'cover', 'fill'] as FitMode[]).map((fit) => (
                    <button
                      key={fit}
                      type="button"
                      onClick={() => updateResize({ fitMode: fit })}
                      className={cn(
                        'py-1.5 px-2 rounded-xl border text-xs font-medium transition-all cursor-pointer',
                        config.resize.fitMode === fit
                          ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                          : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      )}
                    >
                      {FIT_MODE_INFO[fit].label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {FIT_MODE_INFO[config.resize.fitMode].description}
                </p>
                {config.resize.fitMode === 'contain' &&
                  (config.resize.mode === 'preset' || !config.resize.lockAspectRatio) && (
                    <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Contain keeps each image’s original aspect ratio. Use <strong>Cover</strong> to crop to exact 1:1, 4:5, or 9:16 dimensions.
                      </span>
                    </p>
                  )}
              </div>
            )}

            {/* Upscaling Guard */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Allow upscaling
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Disabled by default to prevent enlarging smaller images
                </p>
              </div>
              <Switch
                checked={config.resize.allowUpscaling}
                onCheckedChange={(checked) => updateResize({ allowUpscaling: checked })}
                ariaLabel="Allow upscaling"
              />
            </div>
          </>
        )}

        {activeTab === 'format' && (
          <>
            {/* Output Format */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Output Format
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'original', label: 'Keep Original' },
                    { id: 'jpeg', label: 'JPG / JPEG' },
                    { id: 'png', label: 'PNG' },
                    { id: 'webp', label: 'WebP' },
                  ] as Array<{ id: OutputFormatOption; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateCompression({ outputFormat: opt.id })}
                    className={cn(
                      'px-3 py-2 rounded-xl border text-xs font-medium text-left transition-all cursor-pointer',
                      config.compression.outputFormat === opt.id
                        ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                        : 'border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* JPEG Settings */}
            {showJpegSettings && (
              <div className="space-y-3 pt-3 border-t border-slate-200/75 dark:border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    JPEG Quality
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#5B6EF5] dark:text-indigo-400 font-semibold">
                    {config.compression.jpegQuality}%
                  </span>
                </div>
                <Slider
                  min={1}
                  max={100}
                  value={config.compression.jpegQuality}
                  onChange={(v) => updateCompression({ jpegQuality: v })}
                  ariaLabel="JPEG Quality"
                />

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Progressive JPEG
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Multi-scan encoding (applied by Rust encoder)
                    </p>
                  </div>
                  <Switch
                    checked={config.compression.jpegProgressive}
                    onCheckedChange={(v) => updateCompression({ jpegProgressive: v })}
                    ariaLabel="Progressive JPEG"
                  />
                </div>

                {/* Transparent-to-JPEG Background */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Transparency Background
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase">
                      {config.compression.jpegBackgroundColor}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Used when flattening transparent PNG or WebP images into JPEG.
                  </p>
                  <div className="flex items-center gap-2">
                    {BG_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => updateCompression({ jpegBackgroundColor: c.hex })}
                        title={`${c.label} (${c.hex})`}
                        aria-label={`Set background ${c.label}`}
                        className={cn(
                          'w-7 h-7 rounded-lg border transition-transform cursor-pointer',
                          config.compression.jpegBackgroundColor.toUpperCase() === c.hex
                            ? 'ring-2 ring-[#5B6EF5] ring-offset-2 ring-offset-white dark:ring-offset-[#121626] border-slate-400'
                            : 'border-slate-300 dark:border-slate-700'
                        )}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={config.compression.jpegBackgroundColor}
                      onChange={(e) =>
                        updateCompression({
                          jpegBackgroundColor: e.target.value.toUpperCase(),
                        })
                      }
                      aria-label="Custom background color"
                      className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                    />
                    <Input
                      value={config.compression.jpegBackgroundColor}
                      onChange={(e) =>
                        updateCompression({ jpegBackgroundColor: e.target.value })
                      }
                      maxLength={7}
                      className="h-7 w-24 text-xs font-mono uppercase px-2"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* WebP Settings */}
            {showWebpSettings && (
              <div className="space-y-3 pt-3 border-t border-slate-200/75 dark:border-white/[0.07]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Lossless WebP
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Exact pixel preservation without lossy compression
                    </p>
                  </div>
                  <Switch
                    checked={config.compression.webpLossless}
                    onCheckedChange={(v) => updateCompression({ webpLossless: v })}
                    ariaLabel="Lossless WebP"
                  />
                </div>

                {!config.compression.webpLossless && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        WebP Quality
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#5B6EF5] dark:text-indigo-400 font-semibold">
                        {config.compression.webpQuality}%
                      </span>
                    </div>
                    <Slider
                      min={1}
                      max={100}
                      value={config.compression.webpQuality}
                      onChange={(v) => updateCompression({ webpQuality: v })}
                      ariaLabel="WebP Quality"
                    />
                  </div>
                )}
              </div>
            )}

            {/* PNG Settings */}
            {showPngSettings && (
              <div className="space-y-2.5 pt-3 border-t border-slate-200/75 dark:border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    PNG Compression Level
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Lossless · Preserves transparency
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'fast', label: 'Fast' },
                      { id: 'default', label: 'Balanced' },
                      { id: 'best', label: 'Maximum' },
                    ] as Array<{ id: PngCompressionLevel; label: string }>
                  ).map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => updateCompression({ pngCompression: lvl.id })}
                      className={cn(
                        'py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer',
                        config.compression.pngCompression === lvl.id
                          ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                          : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      )}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Honest Size Estimate */}
            {queue.length > 0 && (
              <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Original total</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatBytes(estimate.totalOriginalBytes)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Estimated output</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    ~{formatBytes(estimate.estimatedMinBytes)} – {formatBytes(estimate.estimatedMaxBytes)}
                  </span>
                </div>
                {estimate.cannotGuaranteeReduction && estimate.reason && (
                  <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400 pt-1 leading-relaxed">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{estimate.reason}</span>
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'output' && (
          <>
            {/* Output Directory */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Use default Processed subfolder
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    OriginalFolder/Processed/
                  </p>
                </div>
                <Switch
                  checked={config.output.useDefaultSubfolder}
                  onCheckedChange={(checked) => {
                    updateOutput({ useDefaultSubfolder: checked });
                    if (checked) onResetOutputFolder();
                  }}
                  ariaLabel="Use default Processed subfolder"
                />
              </div>

              {!config.output.useDefaultSubfolder && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={
                        config.output.outputFolder ||
                        (runtime === 'web'
                          ? 'Choose folder (or export as ZIP)'
                          : 'No custom folder selected')
                      }
                      className="text-xs font-mono"
                    />
                    <Button size="sm" variant="secondary" onClick={onSelectOutputFolder}>
                      <FolderOutput className="w-3.5 h-3.5 text-[#5B6EF5] dark:text-indigo-400" />
                      <span>Browse</span>
                    </Button>
                    {config.output.outputFolder && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={onResetOutputFolder}
                        aria-label="Reset output folder"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Folder Structure */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Preserve folder structure
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mirrors nested subfolders when processing directories
                </p>
              </div>
              <Switch
                checked={config.output.preserveFolderStructure}
                onCheckedChange={(v) => updateOutput({ preserveFolderStructure: v })}
                ariaLabel="Preserve folder structure"
              />
            </div>

            {/* Filename Suffix */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] space-y-1.5">
              <label
                htmlFor="filename-suffix"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Filename Suffix
              </label>
              <Input
                id="filename-suffix"
                placeholder="_resized"
                value={config.output.filenameSuffix}
                onChange={(e) => updateOutput({ filenameSuffix: e.target.value })}
                className="font-mono text-xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Preview:{' '}
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {sampleFilename}
                </span>
              </p>
            </div>

            {/* File Conflict Handling */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                If output file already exists
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateOutput({ conflictPolicy: 'rename' })}
                  className={cn(
                    'px-3 py-2 rounded-xl border text-xs font-medium text-left transition-all cursor-pointer',
                    config.output.conflictPolicy === 'rename'
                      ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                      : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  )}
                >
                  Auto-rename uniquely
                </button>
                <button
                  type="button"
                  onClick={() => updateOutput({ conflictPolicy: 'skip' })}
                  className={cn(
                    'px-3 py-2 rounded-xl border text-xs font-medium text-left transition-all cursor-pointer',
                    config.output.conflictPolicy === 'skip'
                      ? 'border-indigo-400/80 bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/45'
                      : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  )}
                >
                  Skip existing file
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Original source images are strictly read-only and will never be overwritten or deleted.
              </p>
            </div>

            {/* Auto-Open Output Folder */}
            <div className="pt-3 border-t border-slate-200/75 dark:border-white/[0.07] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Open output folder on completion
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automatically reveals processed files when done
                </p>
              </div>
              <Switch
                checked={config.output.autoOpenOutputFolder}
                onCheckedChange={(v) => updateOutput({ autoOpenOutputFolder: v })}
                ariaLabel="Open output folder on completion"
              />
            </div>
          </>
        )}
      </div>

      {/* Primary Action Footer */}
      <div className="p-4 border-t border-slate-200/75 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0E1120]/80 space-y-2.5">
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          disabled={queue.length === 0 || isProcessing}
          onClick={onStartProcessing}
        >
          <Play className="w-4 h-4 fill-current" />
          <span>
            {queue.length === 0
              ? 'Add Images to Start'
              : `Start Processing (${queue.length} ${queue.length === 1 ? 'Image' : 'Images'})`}
          </span>
        </Button>
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>Workers: {config.workerConcurrency}</span>
          <span>
            {queue.length > 0 ? formatBytes(estimate.totalOriginalBytes) : '0 B queued'}
          </span>
        </div>
      </div>
    </section>
  );
}
