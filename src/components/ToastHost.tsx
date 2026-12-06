'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';

const TONE_STYLES: Record<string, string> = {
  success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  error: 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300',
  info: 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200',
};

/**
 * One quiet notification surface for the whole app: every action that leaves the
 * device (spark, tether, save, sync) reports back here instead of silently
 * succeeding. Positioned above the bottom tab bar, safe-area aware.
 */
export function ToastHost() {
  const { toasts, dismissToast } = useBooklit();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[60] px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pointer-events-none flex flex-col items-center gap-2 lg:pb-4"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto w-full max-w-sm rounded-2xl border px-3.5 py-2.5 shadow-lg backdrop-blur-md flex items-start gap-2.5 animate-[toast-in_180ms_ease-out] ${
            TONE_STYLES[toast.tone ?? 'info'] ?? TONE_STYLES.info
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : toast.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <p className="text-xs leading-snug flex-1 min-w-0 break-words">{toast.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded text-current/70 hover:opacity-70 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
