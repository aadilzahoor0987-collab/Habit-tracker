import { BarChart3, BookOpen, CheckSquare, Flame, ShieldCheck, Trophy } from 'lucide-react';
import type { AppMode, AppTab } from '../types';

interface BottomNavProps {
  mode: AppMode;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onToggleMode: () => void;
}

export function BottomNav({ mode, activeTab, onSelectTab, onToggleMode }: BottomNavProps) {
  const isStudy = mode === 'study';

  const tabClass = (isActive: boolean) =>
    `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 sm:px-3 ${
      isStudy
        ? isActive
          ? 'text-violet-300 focus-visible:ring-violet-400'
          : 'text-slate-400 hover:text-slate-200 focus-visible:ring-violet-400'
        : isActive
          ? 'text-emerald-400 focus-visible:ring-emerald-400'
          : 'text-slate-400 hover:text-slate-200 focus-visible:ring-emerald-400'
    }`;

  return (
    <nav
      aria-label="Bottom navigation"
      className="pb-safe fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#0B0E14]/95 backdrop-blur-xl"
    >
      <div className="mx-auto grid h-[68px] max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-1 px-2 sm:gap-3 sm:px-4">
        {/* Left tabs: Today + Proofs (Habit mode) | Focus (Study mode — Proofs hidden) */}
        <div className="flex items-center justify-around gap-1">
          <button
            type="button"
            data-testid="mobile-nav-today"
            onClick={() => onSelectTab('today')}
            aria-current={activeTab === 'today' ? 'page' : undefined}
            className={tabClass(activeTab === 'today')}
          >
            {isStudy ? (
              <BookOpen className="h-5 w-5" strokeWidth={activeTab === 'today' ? 2.4 : 1.9} aria-hidden="true" />
            ) : (
              <CheckSquare className="h-5 w-5" strokeWidth={activeTab === 'today' ? 2.4 : 1.9} aria-hidden="true" />
            )}
            <span className="whitespace-nowrap text-[11px] font-medium tracking-tight">
              {isStudy ? 'Focus' : 'Today'}
            </span>
          </button>

          {!isStudy && (
            <button
              type="button"
              data-testid="mobile-nav-proofs"
              onClick={() => onSelectTab('proofs')}
              aria-current={activeTab === 'proofs' ? 'page' : undefined}
              className={tabClass(activeTab === 'proofs')}
            >
              <ShieldCheck className="h-5 w-5" strokeWidth={activeTab === 'proofs' ? 2.4 : 1.9} aria-hidden="true" />
              <span className="whitespace-nowrap text-[11px] font-medium tracking-tight">
                Proofs
              </span>
            </button>
          )}
        </div>

        {/* Center Mode Toggle: "Study" outside Study mode, "Habit Tracker" inside Study mode */}
        <button
          type="button"
          data-testid="mode-toggle-btn"
          onClick={onToggleMode}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold shadow-lg transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E14] sm:px-5 sm:text-sm ${
            isStudy
              ? 'border-emerald-400/45 bg-emerald-500/18 text-emerald-200 hover:bg-emerald-500/26 focus-visible:ring-emerald-400'
              : 'border-violet-400/45 bg-violet-500/18 text-violet-200 hover:bg-violet-500/26 focus-visible:ring-violet-400'
          }`}
        >
          {isStudy ? (
            <>
              <Flame className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <span>Habit Tracker</span>
            </>
          ) : (
            <>
              <BookOpen className="h-4 w-4 text-violet-300" aria-hidden="true" />
              <span>Study</span>
            </>
          )}
        </button>

        {/* Right tabs: Stats & Achievements (visible in both modes, strictly scoped) */}
        <div className="flex items-center justify-around gap-1">
          <button
            type="button"
            data-testid="mobile-nav-stats"
            onClick={() => onSelectTab('stats')}
            aria-current={activeTab === 'stats' ? 'page' : undefined}
            className={tabClass(activeTab === 'stats')}
          >
            <BarChart3 className="h-5 w-5" strokeWidth={activeTab === 'stats' ? 2.4 : 1.9} aria-hidden="true" />
            <span className="whitespace-nowrap text-[11px] font-medium tracking-tight">
              Stats
            </span>
          </button>

          <button
            type="button"
            data-testid="mobile-nav-achievements"
            onClick={() => onSelectTab('achievements')}
            aria-current={activeTab === 'achievements' ? 'page' : undefined}
            className={tabClass(activeTab === 'achievements')}
          >
            <Trophy className="h-5 w-5" strokeWidth={activeTab === 'achievements' ? 2.4 : 1.9} aria-hidden="true" />
            <span className="whitespace-nowrap text-[11px] font-medium tracking-tight">
              Achievements
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
