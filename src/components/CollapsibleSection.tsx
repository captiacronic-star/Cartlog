import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  summary?: React.ReactNode;
  icon?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  accent?: 'default' | 'emerald' | 'amber' | 'red';
  /** When true, renders children directly below the header without an extra padded wrapper */
  flush?: boolean;
  children: React.ReactNode;
}

export default function CollapsibleSection({
  title,
  subtitle,
  summary,
  icon,
  isOpen,
  onToggle,
  accent = 'default',
  flush = false,
  children,
}: CollapsibleSectionProps) {
  const borderStyles =
    accent === 'red'
      ? 'border-red-300 bg-red-50/40'
      : accent === 'amber'
      ? 'border-amber-300 bg-amber-50/30'
      : accent === 'emerald'
      ? 'border-emerald-200 bg-white'
      : 'border-slate-200 bg-white';

  return (
    <section
      className={`rounded-xl border transition-colors overflow-hidden ${borderStyles}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer min-h-[48px] ${
          isOpen
            ? 'border-b border-slate-100 hover:bg-slate-50/80'
            : 'hover:bg-slate-50/90'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {icon && <div className="shrink-0">{icon}</div>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-bold text-slate-900 truncate">{title}</h2>
              {!isOpen && summary && (
                <span className="text-xs font-medium text-slate-600 truncate">
                  {summary}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isOpen && summary && (
            <span className="hidden sm:inline text-xs font-medium text-slate-500">
              {summary}
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold">
            <span className="hidden sm:inline">{isOpen ? 'Hide' : 'Show'}</span>
            {isOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </span>
        </div>
      </button>

      {isOpen && (
        <div className={flush ? '' : 'p-4 sm:p-5'}>
          {children}
        </div>
      )}
    </section>
  );
}
