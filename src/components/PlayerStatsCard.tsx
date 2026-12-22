import { Award, Flame, ShieldCheck, Zap } from 'lucide-react';
import { getLevelInfo, getRankTitle } from '../utils/gamification';

interface PlayerStatsCardProps {
  totalXp: number;
  longestStreak: number;
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  earnedTodayXp?: number;
  proofsCount?: number;
}

export function PlayerStatsCard({
  totalXp,
  longestStreak,
  completedCount,
  totalCount,
  completionPercent,
  earnedTodayXp = 0,
  proofsCount = 0,
}: PlayerStatsCardProps) {
  const { level, currentXp, xpForNextLevel, progressPercent } = getLevelInfo(totalXp);
  const rankTitle = getRankTitle(level);

  const ringSize = 90;
  const strokeWidth = 7.5;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (completionPercent / 100) * circumference;

  return (
    <section
      aria-label="Player statistics"
      className="relative overflow-hidden rounded-2xl border border-white/[0.09] border-t-white/[0.15] bg-[#121722]/95 p-5 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.85)]"
    >
      {/* Subtle corner radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-emerald-500/10 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 -left-10 h-28 w-28 rounded-full bg-violet-500/12 blur-2xl"
      />

      <div className="relative flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
            <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{rankTitle}</span>
          </div>

          <div className="mt-1 flex items-baseline gap-2.5">
            <h2
              data-testid="player-level"
              className="font-display text-3xl font-bold tracking-tight text-white tabular-nums"
            >
              Level {level}
            </h2>
            <span className="font-mono text-xs font-medium text-violet-300 tabular-nums">
              {totalXp} XP total
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-300">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Flame
                className={`h-4 w-4 shrink-0 ${longestStreak > 0 ? 'text-amber-400' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              <strong
                className={`font-mono font-semibold ${longestStreak > 0 ? 'text-amber-300' : 'text-slate-300'}`}
              >
                {longestStreak}d
              </strong>
              <span className="text-slate-400">best streak</span>
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums text-slate-400">
              {completedCount}/{totalCount} today
            </span>
          </div>
        </div>

        {/* Gradient SVG Completion Ring */}
        <div className="relative flex h-[90px] w-[90px] shrink-0 items-center justify-center">
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="-rotate-90"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="streakRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#A78BFA" />
              </linearGradient>
            </defs>
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="url(#streakRingGrad)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-500 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              data-testid="today-percent"
              className="font-mono text-lg font-bold leading-none text-white tabular-nums"
            >
              {completionPercent}%
            </span>
            <span className="mt-1 text-[11px] font-medium text-slate-400">Done</span>
          </div>
        </div>
      </div>

      {/* XP Progress Bar */}
      <div className="relative mt-5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-violet-300">
            <Zap className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>Progress to Level {level + 1}</span>
          </span>
          <span
            data-testid="xp-progress-text"
            className="font-mono font-medium text-slate-200 tabular-nums"
          >
            {currentXp} / {xpForNextLevel} XP
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={currentXp}
          aria-valuemin={0}
          aria-valuemax={xpForNextLevel}
          aria-label={`XP progress toward Level ${level + 1}`}
          className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-300 to-violet-400 transition-[width] duration-500 ease-out"
            style={{ width: `${Math.max(progressPercent, currentXp > 0 ? 4 : 0)}%` }}
          />
        </div>
      </div>

      {/* Compact sub-metrics divider row */}
      <div className="relative mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-3.5 text-xs">
        <div className="flex items-center justify-between rounded-xl bg-[#0B0F17]/80 px-3 py-2">
          <span className="text-slate-400">Earned today</span>
          <span className="font-mono font-semibold text-emerald-300 tabular-nums">
            +{earnedTodayXp} XP
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#0B0F17]/80 px-3 py-2">
          <span className="inline-flex items-center gap-1 text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>Proofs</span>
          </span>
          <span className="font-mono font-semibold text-white tabular-nums">{proofsCount}</span>
        </div>
      </div>
    </section>
  );
}
