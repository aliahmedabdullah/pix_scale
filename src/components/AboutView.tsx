import React from 'react';
import { Layers, ShieldCheck, Cpu, HardDrive, Lock } from 'lucide-react';
import type { SystemInfo } from '../types';

interface AboutViewProps {
  systemInfo: SystemInfo;
}

export function AboutView({ systemInfo }: AboutViewProps) {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl surface-card overflow-hidden relative p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 card-wash-indigo" />
        <div className="relative flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#5B6EF5] to-[#7C6AF6] text-white shadow-[0_6px_18px_-4px_rgba(91,110,245,0.5)] flex items-center justify-center shrink-0">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Pix<span className="text-[#5B6EF5] dark:text-[#818CF8]">Scale</span> — Bulk Image Resizer &amp; Format Converter
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
              Version {systemInfo.version} · Runtime: {systemInfo.runtime === 'tauri' ? 'Tauri v2 Native (Rust)' : 'Local Browser Preview'} · {systemInfo.cpuCores} Logical Cores
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
              PixScale is a completely offline desktop utility engineered for fast, safe, local batch image resizing and format conversion across JPEG, PNG, and WebP. All decoding, EXIF orientation correction, Lanczos3 resampling, and compression execute directly on your machine.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-2">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-12 card-wash-mint" />
          <div className="relative flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <span>Strict Offline Architecture</span>
          </div>
          <p className="relative text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Zero cloud APIs, zero telemetry, zero remote font loading, and zero user accounts. Everything continues operating identically with Wi-Fi and Ethernet completely disconnected.
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-2">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-12 card-wash-indigo" />
          <div className="relative flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/70 dark:border-indigo-500/25 flex items-center justify-center">
              <Lock className="w-4 h-4 text-[#5B6EF5] dark:text-indigo-400" />
            </div>
            <span>Original File Protection</span>
          </div>
          <p className="relative text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Source images are opened read-only and never modified or deleted. Outputs are written atomically via temporary files with automatic unique filename collision avoidance and path traversal checks.
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-2">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-12 card-wash-violet" />
          <div className="relative flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            <div className="w-8 h-8 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-200/70 dark:border-violet-500/25 flex items-center justify-center">
              <Cpu className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            </div>
            <span>Native Rust Pipeline</span>
          </div>
          <p className="relative text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Powered by Tauri v2, Rust <code className="font-mono">image</code>, <code className="font-mono">jpeg-encoder</code> (progressive JPEG), <code className="font-mono">webp</code> (lossy &amp; lossless), <code className="font-mono">kamadak-exif</code>, bounded <code className="font-mono">rayon</code> concurrency, and bundled SQLite history.
          </p>
        </div>

        <div className="rounded-2xl surface-card overflow-hidden relative p-5 space-y-2">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-12 card-wash-mint" />
          <div className="relative flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200/70 dark:border-sky-500/25 flex items-center justify-center">
              <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <span>Cross-Platform Desktop Packaging</span>
          </div>
          <p className="relative text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Configured for native offline distribution on Windows (.exe / .msi), Linux (.AppImage / .deb), and macOS (.dmg for Apple Silicon and Intel architectures).
          </p>
        </div>
      </div>
    </div>
  );
}
