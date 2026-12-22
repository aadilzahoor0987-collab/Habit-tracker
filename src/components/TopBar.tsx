import { Plus, Flame } from 'lucide-react';
import type { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onAddHabit: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'proofs', label: 'Proofs' },
  { id: 'stats', label: 'Stats' },
  { id: 'achievements', label: 'Achievements' },
];

export function TopBar({ activeTab, onSelectTab, onAddHabit }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090C12]/82 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('today')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left font-display text-lg font-bold tracking-tight text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C12] rounded-lg"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400/25 to-violet-500/20 ring-1 ring-inset ring-emerald-400/35">
            <Flame className="h-4.5 w-4.5 text-emerald-300" strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span>
            Streak<span className="text-emerald-400">XP</span>
          </span>
        </button>

        {/* Zone 2: Desktop primary navigation */}
        <nav aria-label="Primary navigation" className="hidden h-full items-center gap-7 md:flex">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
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
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-emerald-400 to-violet-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onAddHabit}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-[#04140E] shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)] transition-all duration-150 hover:bg-emerald-400 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090C12] sm:px-4"
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />
            <span>Add Habit</span>
          </button>
        </div>
      </div>
    </header>
  );
}
