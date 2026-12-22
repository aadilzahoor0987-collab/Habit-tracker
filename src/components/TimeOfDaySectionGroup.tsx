import type { ReactNode } from 'react';
import { ChevronDown, Moon, Plus, Sun, Sunrise, Sunset } from 'lucide-react';
import type { TimeOfDaySection } from '../types';
import type { TimeOfDayMeta } from '../utils/gamification';

interface TimeOfDaySectionGroupProps {
  section: TimeOfDayMeta;
  completedCount: number;
  totalCount: number;
  totalXp: number;
  isCurrentBlock?: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  onQuickAdd: (timeOfDay: TimeOfDaySection) => void;
  children: ReactNode;
}

const SECTION_ICON: Record<TimeOfDaySection, typeof Sunrise> = {
  morning: Sunrise,
  afternoon: Sun,
  evening: Sunset,
  night: Moon,
};

const ICON_ACCENT_CLASS: Record<TimeOfDayMeta['accent'], string> = {
  amber: 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/25',
  emerald: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/25',
  violet: 'bg-violet-500/15 text-violet-300 ring-1 ring-inset ring-violet-400/25',
  indigo: 'bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-400/25',
};

const BAR_ACCENT_CLASS: Record<TimeOfDayMeta['accent'], string> = {
  amber: 'bg-gradient-to-r from-amber-500 to-amber-300',
  emerald: 'bg-gradient-to-r from-emerald-500 to-emerald-300',
  violet: 'bg-gradient-to-r from-violet-500 to-violet-300',
  indigo: 'bg-gradient-to-r from-indigo-500 to-indigo-300',
};

export function TimeOfDaySectionGroup({
  section,
  completedCount,
  totalCount,
  totalXp,
  isCurrentBlock = false,
  isExpanded,
  onToggle,
  onQuickAdd,
  children,
}: TimeOfDaySectionGroupProps) {
  const Icon = SECTION_ICON[section.id];
  const progressPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const allDone = totalCount > 0 && completedCount === totalCount;
  const panelId = `section-panel-${section.id}`;

  return (
    <section
      id={`section-${section.id}`}
      data-testid={`time-section-${section.id}`}
      aria-label={`${section.label} habits`}
      className={`scroll-mt-24 overflow-hidden rounded-2xl border bg-[#101520]/90 transition-colors ${
        isCurrentBlock
          ? 'border-emerald-400/30 border-t-emerald-300/45 shadow-[0_12px_36px_-22px_rgba(16,185,129,0.28)]'
          : 'border-white/[0.08] border-t-white/[0.12]'
      }`}
    >
      {/* Header row */}
      <div className="flex items-center gap-2 px-3.5 py-3.5 sm:px-4">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-controls={panelId}
          data-testid={`toggle-section-${section.id}`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl"
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ICON_ACCENT_CLASS[section.accent]}`}
          >
            <Icon className="h-4.5 w-4.5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="font-display text-[15.5px] font-bold leading-tight text-white sm:text-base">
                {section.label}
              </h2>
              {isCurrentBlock && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>Now</span>
                </span>
              )}
              <span className="whitespace-nowrap font-mono text-[11px] text-slate-400">
                {section.timeRange}
              </span>
            </div>

            <div className="mt-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                <span
                  data-testid={`section-progress-${section.id}`}
                  className={`whitespace-nowrap font-mono tabular-nums ${
                    allDone ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {completedCount} / {totalCount} completed
                </span>
                <span className="whitespace-nowrap font-mono text-violet-300 tabular-nums">
                  {totalXp} XP
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    allDone ? 'bg-emerald-400' : BAR_ACCENT_CLASS[section.accent]
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          <ChevronDown
            className={`h-4.5 w-4.5 shrink-0 text-slate-400 transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : 'rotate-0'
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => onQuickAdd(section.id)}
          aria-label={`Add habit to ${section.label}`}
          title={`Add habit to ${section.label}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Collapsible content */}
      {isExpanded && (
        <div
          id={panelId}
          className="space-y-3 border-t border-white/[0.06] bg-[#0A0E16]/65 p-3 sm:p-4"
        >
          {children}
        </div>
      )}
    </section>
  );
}
