import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0B0E18] disabled:opacity-45 disabled:pointer-events-none cursor-pointer',
        size === 'sm' && 'h-8 px-3.5 text-xs',
        size === 'md' && 'h-9 px-4 text-sm',
        size === 'lg' && 'h-10.5 px-5 text-sm',
        variant === 'primary' &&
          'bg-gradient-to-r from-[#5B6EF5] to-[#6D5DF6] text-white hover:from-[#4C5FEB] hover:to-[#5E4DEB] shadow-[0_4px_14px_-2px_rgba(91,110,245,0.45)] dark:shadow-[0_6px_18px_-3px_rgba(91,110,245,0.45)]',
        variant === 'secondary' &&
          'bg-white text-slate-700 hover:bg-indigo-50/60 hover:text-indigo-700 border border-slate-200/90 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06)] dark:bg-[#191F35] dark:text-slate-100 dark:hover:bg-[#222945] dark:border-white/[0.09] dark:shadow-none',
        variant === 'outline' &&
          'bg-white/60 text-slate-700 hover:bg-white dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/[0.05] border border-slate-200/90 dark:border-white/[0.12]',
        variant === 'ghost' &&
          'bg-transparent text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70 dark:text-slate-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-500/10',
        variant === 'danger' &&
          'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 shadow-xs',
        className
      )}
      {...props}
    />
  );
}

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  id?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

export function Switch({ checked, onCheckedChange, id, disabled, ariaLabel }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#121626] disabled:opacity-45 disabled:cursor-not-allowed',
        checked
          ? 'bg-gradient-to-r from-[#5B6EF5] to-[#6D5DF6]'
          : 'bg-slate-300/90 dark:bg-slate-700'
      )}
    >
      <span
        className={cn(
          'pointer-events-none block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-150',
          checked ? 'translate-x-4' : 'translate-x-0.5'
        )}
      />
    </button>
  );
}

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function Slider({ value, min, max, step = 1, onChange, disabled, ariaLabel }: SliderProps) {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1, max - min)) * 100));
  return (
    <div className="relative flex items-center w-full h-5">
      <div className="w-full h-1.5 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#5B6EF5] to-[#7C6AF6] transition-[width] duration-75"
          style={{ width: `${pct}%` }}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
      <div
        className="pointer-events-none absolute h-4 w-4 rounded-full bg-white border-2 border-[#5B6EF5] shadow-[0_2px_6px_rgba(91,110,245,0.35)] -translate-x-1/2"
        style={{ left: `${pct}%` }}
      />
    </div>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export function Input({ className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'h-9 w-full rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#0D101D] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export interface ProgressBarProps {
  value: number;
  className?: string;
}

export function ProgressBar({ value, className }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(
        'w-full h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden',
        className
      )}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full bg-gradient-to-r from-[#5B6EF5] to-[#7C6AF6] transition-[width] duration-150 ease-out rounded-full"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  maxWidthClass = 'max-w-lg',
  children,
}: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'w-full rounded-2xl border border-slate-200/90 dark:border-white/[0.1] bg-white dark:bg-[#131728] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden',
          maxWidthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
