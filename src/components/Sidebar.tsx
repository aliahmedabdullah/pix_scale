import React from 'react';
import {
  Home,
  Images,
  History,
  Settings,
  Info,
  ShieldCheck,
} from 'lucide-react';
import type { NavSection } from '../types';
import { cn } from '../lib/utils';

interface SidebarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  queueCount: number;
  historyCount: number;
  runtime: 'tauri' | 'web';
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'queue', label: 'Image Queue', icon: Images },
  { id: 'history', label: 'Processing History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
];

export function Sidebar({
  activeSection,
  onNavigate,
  queueCount,
  historyCount,
  runtime,
}: SidebarProps) {
  return (
    <aside className="w-60 shrink-0 border-r border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#101322] flex flex-col justify-between select-none">
      <div className="p-3 pt-4">
        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const count =
              item.id === 'queue'
                ? queueCount
                : item.id === 'history'
                  ? historyCount
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap',
                  isActive
                    ? 'bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-white/[0.04] border border-transparent'
                )}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon
                    className={cn(
                      'w-4 h-4 shrink-0',
                      isActive
                        ? 'text-[#5B6EF5] dark:text-indigo-400'
                        : 'text-slate-400 dark:text-slate-500'
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {count !== null && count > 0 && (
                  <span
                    className={cn(
                      'text-xs font-mono tabular-nums font-semibold',
                      isActive
                        ? 'text-[#5B6EF5] dark:text-indigo-300'
                        : 'text-slate-400 dark:text-slate-500'
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200/80 dark:border-white/[0.07]">
        <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="leading-relaxed min-w-0">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              100% Offline
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {runtime === 'tauri'
                ? 'Local Rust engine · Safe originals'
                : 'Local engine · Zero uploads'}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
