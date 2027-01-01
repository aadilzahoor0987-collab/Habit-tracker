import { Flame, Plus } from 'lucide-react';
import type { AppMode, AppTab } from '../types';

interface TopBarProps {
  mode: AppMode;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onPrimaryAction: () => void;
}

const HABIT_NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'proofs', label: 'Proofs' },
  { id: 'stats', label: 'Stats' },
  { id: 'achievements', label: 'Achievements' },
];

const STUDY_NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'today', label: 'Focus' },
  { id: 'stats', label: 'Stats' },
  { id: 'achievements', label: 'Achievements' },
];

export function TopBar({ mode, activeTab, onSelectTab, onPrimaryAction }: TopBarProps) {
  const isStudy = mode === 'study';
  const navItems = isStudy ? STUDY_NAV_ITEMS : HABIT_NAV_ITEMS;

  return (
    <header
      className={`sticky top-0 z-30 border-b backdrop-blur-xl ${
        isStudy
          ? 'border-[#1A221E] bg-[#080B0A]/92'
          : 'border-white/[0.08] bg-[#090C12]/85'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('today')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg text-left font-display text-lg font-bold tracking-tight text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C12]"
        >
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-inset ${
              isStudy
                ? 'from-emerald-400/25 to-emerald-600/20 ring-emerald-400/40'
                : 'from-emerald-400/25 to-violet-500/20 ring-emerald-400/35'
            }`}
          >
            <Flame className="h-4.5 w-4.5 text-emerald-300" strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span>
            Streak<span className="text-emerald-400">XP</span>
          </span>
        </button>

        {/* Zone 2: Desktop scoped navigation tabs (Proofs hidden in Study mode) */}
        <nav aria-label="Primary navigation" className="hidden h-full items-center gap-7 md:flex">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`desktop-nav-${item.id}`}
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-0.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-md ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-gradient-to-r ${
                      isStudy
                        ? 'from-[#10B981] to-[#34D399]'
                        : 'from-emerald-400 to-violet-400'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action (hidden in Study mode — no subjects) */}
        <div className="flex shrink-0 items-center">
          {!isStudy ? (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-[#04140E] shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)] transition-all duration-150 hover:bg-emerald-400 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C12] sm:px-4"
            >
              <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
              <span>Add Habit</span>
            </button>
          ) : (
            <div className="hidden md:block md:w-[116px]" aria-hidden="true" />
          )}
        </div>
      </div>
    </header>
  );
}
