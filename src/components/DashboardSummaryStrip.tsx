import { ArrowDownRight, CheckCircle2, Clock, Flame, Sparkles } from 'lucide-react';
import type { TimeOfDaySection } from '../types';
import type { TimeOfDayMeta } from '../utils/gamification';

interface DashboardSummaryStripProps {
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  longestStreak: number;
  earnedTodayXp: number;
  remainingTodayXp: number;
  totalPossibleTodayXp: number;
  currentSection: TimeOfDayMeta;
  currentSectionCompleted: number;
  currentSectionTotal: number;
  onJumpToSection: (sectionId: TimeOfDaySection) => void;
}

export function DashboardSummaryStrip({
  completedCount,
  totalCount,
  completionPercent,
  longestStreak,
  earnedTodayXp,
  remainingTodayXp,
  totalPossibleTodayXp,
  currentSection,
  currentSectionCompleted,
  currentSectionTotal,
  onJumpToSection,
}: DashboardSummaryStripProps) {
  return (
    <section
      aria-label="Daily overview metrics"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
    >
      {/* KPI 1: Daily Progress */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] border-t-white/[0.13] bg-[#121722]/90 p-4 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">Daily Progress</span>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
            {completionPercent}%
          </span>
          <span className="text-xs text-slate-400 tabular-nums">
            {completedCount}/{totalCount} verified
          </span>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width] duration-300"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
      </div>

      {/* KPI 2: XP Available Today */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] border-t-white/[0.13] bg-[#121722]/90 p-4 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">XP Available</span>
          <Sparkles className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold tracking-tight text-violet-200 tabular-nums">
            {remainingTodayXp}
          </span>
          <span className="text-xs text-slate-400 tabular-nums">
            {earnedTodayXp > 0 ? `${earnedTodayXp} earned` : `of ${totalPossibleTodayXp} XP`}
          </span>
        </div>
        <p className="mt-2.5 text-[11px] font-medium text-slate-500">
          Up to +20 bonus per clip
        </p>
      </div>

      {/* KPI 3: Best Streak */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] border-t-white/[0.13] bg-[#121722]/90 p-4 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">Best Streak</span>
          <Flame
            className={`h-4 w-4 shrink-0 ${longestStreak > 0 ? 'text-amber-400' : 'text-slate-500'}`}
            aria-hidden="true"
          />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span
            className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${
              longestStreak > 0 ? 'text-amber-300' : 'text-white'
            }`}
          >
            {longestStreak}d
          </span>
          <span className="text-xs text-slate-400">
            {longestStreak > 0 ? 'consecutive' : 'start today'}
          </span>
        </div>
        <p className="mt-2.5 truncate text-[11px] font-medium text-slate-500">
          {longestStreak >= 3 ? 'Momentum locked in' : 'Verify 1 habit to ignite'}
        </p>
      </div>

      {/* KPI 4: Active Focus Block */}
      <button
        type="button"
        onClick={() => onJumpToSection(currentSection.id)}
        data-testid="jump-current-section"
        className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] border-t-white/[0.13] bg-gradient-to-br from-[#141A29] to-[#111926] p-4 text-left transition-all duration-150 hover:border-emerald-400/35 hover:from-[#162033] hover:to-[#12202A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>Right Now</span>
          </span>
          <Clock className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-emerald-300" aria-hidden="true" />
        </div>
        <div className="mt-2 min-w-0">
          <p className="truncate font-display text-lg font-bold leading-tight text-white">
            {currentSection.shortLabel}
          </p>
          <p className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="tabular-nums">
              {currentSectionCompleted}/{currentSectionTotal} done
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-emerald-300 transition-transform group-hover:translate-x-0.5">
              <span>Jump</span>
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </p>
        </div>
      </button>
    </section>
  );
}
