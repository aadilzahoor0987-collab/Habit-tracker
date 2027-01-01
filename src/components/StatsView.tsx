import {
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AchievementStatus, AppMode, AppState, StudyState } from '../types';
import {
  calculateLongestStreakEver,
  getWeeklyChartData,
  HABIT_CATEGORIES,
} from '../utils/gamification';
import {
  calculateStudyStreak,
  formatStudyDuration,
  getWeeklyStudyChartData,
} from '../utils/study';

interface StatsViewProps {
  mode?: AppMode;
  state: AppState;
  studyState?: StudyState;
  todayKey: string;
  achievements: AchievementStatus[];
  onViewAllAchievements: () => void;
}

const ICON_MAP: Record<string, typeof Trophy> = {
  Sparkles,
  Flame,
  Trophy,
  CheckCircle2,
  Zap,
  Crown,
  Star,
  Layers,
};

const ACCENT_ICON_CLASS: Record<AchievementStatus['accent'], string> = {
  emerald: 'text-emerald-400 bg-emerald-500/15',
  violet: 'text-violet-400 bg-violet-500/15',
  amber: 'text-amber-400 bg-amber-500/15',
};

export function StatsView({
  mode = 'habit',
  state,
  studyState,
  todayKey,
  achievements,
  onViewAllAchievements,
}: StatsViewProps) {
  const unlockedBadges = achievements.filter((a) => a.unlocked);

  if (mode === 'study' && studyState) {
    const studyWeekly = getWeeklyStudyChartData(
      studyState.sessions,
      studyState.dailyGoalMinutes,
      todayKey
    );
    const studyStreak = calculateStudyStreak(studyState.sessions, todayKey);
    const studyAvgPct =
      studyWeekly.length > 0
        ? Math.round(studyWeekly.reduce((acc, d) => acc + d.percentage, 0) / studyWeekly.length)
        : 0;

    return (
      <div className="space-y-6" data-testid="study-stats-view">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A7F3D0]/80">
            Focus Analytics
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            Study Stats
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Your 7-day focus minutes, daily consistency, and study milestones.
          </p>
        </div>

        {/* Study Summary Metrics Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-4">
            <p className="text-xs font-medium text-[#94A3B8]">7-day goal avg</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
              {studyAvgPct}%
            </p>
          </div>
          <div className="rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-4">
            <p className="text-xs font-medium text-[#94A3B8]">Total study time</p>
            <p
              data-testid="study-stats-total-time"
              className="mt-1.5 font-mono text-2xl font-bold text-[#A7F3D0] tabular-nums"
            >
              {formatStudyDuration(studyState.totalStudyMinutes)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-4">
            <p className="text-xs font-medium text-[#94A3B8]">Study streak</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
              {studyStreak}d
            </p>
          </div>
          <div className="rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-4">
            <p className="text-xs font-medium text-[#94A3B8]">Sessions logged</p>
            <p
              data-testid="study-stats-session-count"
              className="mt-1.5 font-mono text-2xl font-bold text-[#F8FAFC] tabular-nums"
            >
              {studyState.sessions.length}
            </p>
          </div>
        </div>

        {/* Weekly Focus Minutes Chart (Full Width — strictly Study-scoped) */}
        <section
          aria-label="Weekly study minutes bar chart"
          className="rounded-3xl border border-[#232B26] bg-[#161B18]/95 p-5 sm:p-6"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">Focus Minutes</h2>
            <span className="text-xs text-[#94A3B8]">
              Last 7 days · {formatStudyDuration(studyState.dailyGoalMinutes)}/day goal
            </span>
          </div>

          <div
            data-testid="study-weekly-bar-chart"
            className="mt-6 grid h-52 grid-cols-7 items-end gap-2 sm:gap-4"
          >
            {studyWeekly.map((day) => {
              const barHeight = day.percentage > 0 ? Math.max(day.percentage, 8) : 4;
              return (
                <div
                  key={day.dateKey}
                  className="flex h-full flex-col items-center justify-end gap-2"
                >
                  <span className="font-mono text-[11px] font-medium text-[#94A3B8] tabular-nums">
                    {day.minutes}m
                  </span>
                  <div className="relative flex w-full flex-1 items-end justify-center">
                    <div
                      title={`${day.dayLabel}: ${day.minutes}/${day.goalMinutes}m (${day.percentage}%)`}
                      className={`w-full max-w-[48px] rounded-t-lg transition-all duration-300 ${
                        day.minutes === 0
                          ? 'bg-[#232B26]/80'
                          : day.isToday
                            ? 'bg-gradient-to-t from-[#059669] to-[#34D399] shadow-[0_0_18px_rgba(16,185,129,0.4)]'
                            : 'bg-gradient-to-t from-[#065F46] to-[#10B981]'
                      }`}
                      style={{ height: `${barHeight}%` }}
                    />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      day.isToday ? 'font-semibold text-[#A7F3D0]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {day.dayLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Unlocked Study Badges */}
        <section
          aria-label="Unlocked study milestones"
          className="rounded-3xl border border-[#232B26] bg-[#161B18]/95 p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                Unlocked Study Badges
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                {unlockedBadges.length} of {achievements.length} study milestones earned
              </p>
            </div>
            <button
              type="button"
              onClick={onViewAllAchievements}
              className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold text-[#10B981] transition-colors hover:text-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              View all
            </button>
          </div>

          {unlockedBadges.length === 0 ? (
            <p className="mt-4 text-sm text-[#94A3B8]">
              Log a focus session on the Focus tab to unlock your first study milestone.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {unlockedBadges.map((badge) => {
                const Icon = ICON_MAP[badge.icon] ?? Trophy;
                return (
                  <div
                    key={badge.id}
                    className="flex items-center gap-3 rounded-2xl border border-[#232B26] bg-[#0F1411] p-3.5"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ACCENT_ICON_CLASS[badge.accent]}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#F8FAFC]">{badge.title}</p>
                      <p className="truncate text-xs text-[#94A3B8]">{badge.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  const weeklyData = getWeeklyChartData(state.habits, todayKey);
  const bestStreak = calculateLongestStreakEver(state.habits, todayKey);
  const avgPercent =
    weeklyData.length > 0
      ? Math.round(weeklyData.reduce((acc, d) => acc + d.percentage, 0) / weeklyData.length)
      : 0;

  const categoryRows = HABIT_CATEGORIES.map((category) => {
    const items = state.habits.filter((h) => h.category === category);
    if (items.length === 0) return null;
    const weekPossible = items.length * 7;
    const weekDone = weeklyData.reduce(
      (sum, day) =>
        sum + items.filter((h) => Boolean(h.history[day.dateKey])).length,
      0
    );
    const pct = weekPossible === 0 ? 0 : Math.round((weekDone / weekPossible) * 100);
    return { category, count: items.length, weekDone, weekPossible, pct };
  }).filter((row): row is NonNullable<typeof row> => row !== null);

  return (
    <div className="space-y-6" data-testid="habit-stats-view">
      {/* Page Title */}
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Weekly Stats
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Your 7-day consistency, category balance, and earned badges.
        </p>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <p className="text-xs font-medium text-slate-400">7-day average</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {avgPercent}%
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <p className="text-xs font-medium text-slate-400">Total XP</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-violet-400 tabular-nums">
            {state.totalXp}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <p className="text-xs font-medium text-slate-400">Best streak</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {bestStreak}d
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131823] p-4">
          <p className="text-xs font-medium text-slate-400">Total check-ins</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {state.totalCheckIns}
          </p>
        </div>
      </div>

      {/* Main 2-column chart + breakdown on desktop */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        {/* Weekly Completion Bar Chart */}
        <section
          aria-label="Weekly completion bar chart"
          className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 sm:p-6"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-white">
              Completion Rate
            </h2>
            <span className="text-xs text-slate-400">Last 7 days</span>
          </div>

          <div
            data-testid="weekly-bar-chart"
            className="mt-6 grid h-52 grid-cols-7 items-end gap-2 sm:gap-4"
          >
            {weeklyData.map((day) => {
              const barHeight = day.percentage > 0 ? Math.max(day.percentage, 8) : 4;
              return (
                <div
                  key={day.dateKey}
                  className="flex h-full flex-col items-center justify-end gap-2"
                >
                  <span className="font-mono text-[11px] font-medium text-slate-400 tabular-nums">
                    {day.percentage}%
                  </span>
                  <div className="relative flex w-full flex-1 items-end justify-center">
                    <div
                      title={`${day.dayLabel}: ${day.completed}/${day.total} (${day.percentage}%)`}
                      className={`w-full max-w-[40px] rounded-t-lg transition-all duration-300 ${
                        day.percentage === 0
                          ? 'bg-white/[0.06]'
                          : day.isToday
                            ? 'bg-gradient-to-t from-emerald-500 to-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                            : 'bg-gradient-to-t from-violet-600/85 to-emerald-400/85'
                      }`}
                      style={{ height: `${barHeight}%` }}
                    />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      day.isToday ? 'text-emerald-300 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {day.dayLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Category Breakdown */}
        <section
          aria-label="Category consistency"
          className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 sm:p-6"
        >
          <h2 className="font-display text-lg font-semibold text-white">By Category</h2>
          {categoryRows.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Add a habit to see how your week breaks down by category.
            </p>
          ) : (
            <ul className="mt-5 space-y-4">
              {categoryRows.map((row) => (
                <li key={row.category}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      {row.category}
                      <span className="ml-1.5 text-slate-500">
                        · {row.count} {row.count === 1 ? 'habit' : 'habits'}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-300 tabular-nums">
                      {row.pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-all duration-300"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Unlocked Achievement Badges */}
      <section
        aria-label="Unlocked achievement badges"
        className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Unlocked Badges
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {unlockedBadges.length} of {achievements.length} milestones earned
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllAchievements}
            className="shrink-0 whitespace-nowrap text-xs font-semibold text-emerald-400 transition-colors hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-md px-2 py-1"
          >
            View all
          </button>
        </div>

        {unlockedBadges.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">
            Check off a habit on the Today tab to unlock your first badge.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unlockedBadges.map((badge) => {
              const Icon = ICON_MAP[badge.icon] ?? Trophy;
              return (
                <div
                  key={badge.id}
                  className="flex items-center gap-3 rounded-xl bg-[#0B0E14]/80 p-3.5"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ACCENT_ICON_CLASS[badge.accent]}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{badge.title}</p>
                    <p className="truncate text-xs text-slate-400">{badge.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
