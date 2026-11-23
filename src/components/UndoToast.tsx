import React, { useEffect } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export interface UndoToastState {
  id: number;
  message: string;
  onUndo: () => void;
}

interface UndoToastProps {
  toast: UndoToastState | null;
  onDismiss: () => void;
  durationMs?: number;
}

export default function UndoToast({ toast, onDismiss, durationMs = 5000 }: UndoToastProps) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, durationMs, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 bottom-20 md:bottom-6 z-50 w-[calc(100%-1.5rem)] max-w-md"
    >
      <div className="bg-slate-900 dark:bg-slate-800 text-white border border-slate-700 rounded-xl shadow-xl px-4 py-3 flex items-center justify-between gap-3">
        <span className="text-xs sm:text-sm font-medium text-slate-100 leading-snug truncate">
          {toast.message}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              toast.onUndo();
              onDismiss();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('undo')}</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('close')}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
