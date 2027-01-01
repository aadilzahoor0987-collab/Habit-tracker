import { BarChart3, CheckSquare, ShieldCheck, Trophy } from 'lucide-react';
import type { AppMode, AppTab } from '../types';

interface BottomNavProps {
  mode: AppMode;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onToggleMode: () => void;
}

/** Minimalist timer/study glyph for the bottom center Study toggle button. */
function StudyToggleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="2.1" />
      <path d="M9.5 3h5M12 3v2.5M12 10v3.5l2.5 1.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Minimalist streak/checkbox glyph for switching back to Habit Tracker. */
function HabitToggleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4.5" stroke="currentColor" strokeWidth="2.1" />
      <path d="M8.5 12.2l2.4 2.4 4.8-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Focus ring glyph for the active Study home tab. */
function FocusTabIcon({ className = 'h-5 w-5', active }: { className?: string; active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth={active ? 2.4 : 1.9} />
      <circle cx="12" cy="12" r="3" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={active ? 1.5 : 1.9} />
    </svg>
  );
}

export function BottomNav({ mode, activeTab, onSelectTab, onToggleMode }: BottomNavProps) {
  const isStudy = mode === 'study';

  const tabClass = (isActive: boolean) =>
    `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:px-3 ${
      isActive
        ? 'text-[#10B981]'
        : isStudy
          ? 'text-[#94A3B8] hover:text-[#F8FAFC]'
          : 'text-slate-400 hover:text-slate-200'
    }`;

  return (
    <nav
      aria-label="Bottom navigation"
      className={`pb-safe fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-xl ${
        isStudy
          ? 'border-[#1A221E] bg-[#080B0A]/96'
          : 'border-white/[0.08] bg-[#080B0A]/95'
      }`}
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
              <FocusTabIcon className="h-5 w-5" active={activeTab === 'today'} />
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
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold shadow-lg transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080B0A] sm:px-5 sm:text-sm ${
            isStudy
              ? 'border-[#10B981]/45 bg-[#10B981]/16 text-[#A7F3D0] hover:bg-[#10B981]/24'
              : 'border-[#10B981]/35 bg-[#161B18] text-[#A7F3D0] hover:border-[#10B981]/55 hover:bg-[#1B241F]'
          }`}
        >
          {isStudy ? (
            <>
              <HabitToggleIcon className="h-4 w-4 text-[#10B981]" />
              <span>Habit Tracker</span>
            </>
          ) : (
            <>
              <StudyToggleIcon className="h-4 w-4 text-[#10B981]" />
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
