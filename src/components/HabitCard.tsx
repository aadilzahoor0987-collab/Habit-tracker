import { ArrowRight, Check, Flame, Lock, RotateCcw, ShieldCheck, Trash2, Video } from 'lucide-react';
import type { Habit } from '../types';
import {
  calculateStreak,
  getHabitXp,
  getLast7Days,
  getShortDayLabel,
} from '../utils/gamification';

interface HabitCardProps {
  habit: Habit;
  todayKey: string;
  strictMode: boolean;
  hasProofToday: boolean;
  isDayLocked?: boolean;
  onOpenProof: (habit: Habit) => void;
  onOpenAdGate?: () => void;
  onMarkUnverified: (habitId: string) => void;
  onUndoUnverified: (habitId: string) => void;
  onViewProofs: () => void;
  onDelete: (habitId: string) => void;
}

const DIFFICULTY_TEXT_CLASS: Record<Habit['difficulty'], string> = {
  Easy: 'text-emerald-400',
  Medium: 'text-amber-400',
  Hard: 'text-violet-400',
};

export function HabitCard({
  habit,
  todayKey,
  strictMode,
  hasProofToday,
  isDayLocked = false,
  onOpenProof,
  onOpenAdGate,
  onMarkUnverified,
  onUndoUnverified,
  onViewProofs,
  onDelete,
}: HabitCardProps) {
  const isVerified = Boolean(habit.history[todayKey]);
  const isUnverified = !isVerified && Boolean(habit.unverifiedHistory?.[todayKey]);
  const streak = calculateStreak(habit.history, todayKey);
  const xpReward = getHabitXp(habit);
  const last7Days = getLast7Days(todayKey);

  return (
    <article
      data-testid={`habit-card-${habit.id}`}
      className={`group relative rounded-2xl border p-3.5 transition-all duration-200 sm:p-4 ${
        isVerified
          ? 'border-emerald-500/35 bg-[#111D1B]'
          : isUnverified
            ? 'border-amber-500/30 bg-[#1B1814]'
            : 'border-white/[0.07] border-t-white/[0.11] bg-[#131926]/95 hover:border-white/[0.16] hover:bg-[#171E2E]'
      }`}
    >
      {/* Top row: Habit info + streak + delete */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-start gap-2.5 font-display text-[15.5px] font-semibold leading-snug tracking-tight sm:text-[16.5px]">
            <span aria-hidden="true" className="mt-0.5 shrink-0 text-lg leading-none">
              {habit.emoji}
            </span>
            <span className={isVerified ? 'text-slate-100 line-clamp-2' : 'text-white line-clamp-2'}>
              {habit.name}
            </span>
          </h3>

          {/* Unboxed metadata row (zero-pill discipline) */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
            <span>{habit.category}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className={DIFFICULTY_TEXT_CLASS[habit.difficulty]}>{habit.difficulty}</span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono font-medium text-emerald-300 tabular-nums">
              {isUnverified ? '0 XP (Unverified)' : `+${xpReward} XP`}
            </span>
          </div>
        </div>

        {/* Streak & Delete */}
        <div className="-mr-1 flex shrink-0 items-center gap-0.5">
          <div
            aria-label={`${streak} day streak`}
            className="flex items-center gap-1 px-1 py-1 text-sm font-semibold tabular-nums"
          >
            <Flame
              className={`h-4 w-4 ${streak > 0 ? 'text-amber-400' : 'text-slate-600'}`}
              aria-hidden="true"
            />
            <span className={streak > 0 ? 'font-mono text-amber-300' : 'font-mono text-slate-500'}>
              {streak}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onDelete(habit.id)}
            aria-label={`Delete "${habit.name}"`}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Completion Action Row (NO simple checkbox allowed!) */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {isVerified ? (
          <div className="flex w-full items-center justify-between gap-2 rounded-xl bg-emerald-500/12 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Verified today</span>
            </span>
            {hasProofToday && (
              <button
                type="button"
                onClick={onViewProofs}
                className="whitespace-nowrap text-xs font-semibold text-emerald-200 underline decoration-emerald-400/50 underline-offset-2 transition-colors hover:text-white"
              >
                View proof
              </button>
            )}
          </div>
        ) : isUnverified ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-300">
              Unverified (0 XP)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUndoUnverified(habit.id)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.1] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenProof(habit)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-[#06130E] transition-colors hover:bg-emerald-400"
              >
                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Proof (+{xpReward} XP)</span>
              </button>
            </div>
          </div>
        ) : isDayLocked ? (
          <button
            type="button"
            onClick={() => onOpenAdGate?.()}
            aria-label={`Unlock "${habit.name}" by watching 2 short ads`}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400/55 hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:flex-initial"
          >
            <Lock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Locked · Watch 2 Ads to Unlock</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onOpenProof(habit)}
              aria-label={`Record or upload proof for "${habit.name}"`}
              className="group/btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-all hover:border-emerald-400/60 hover:bg-emerald-500/20 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:flex-initial"
            >
              <Video className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              <span>Record / Upload Proof</span>
              <ArrowRight className="h-3.5 w-3.5 text-emerald-300/70 transition-transform group-hover/btn:translate-x-0.5" aria-hidden="true" />
            </button>

            {!strictMode && (
              <button
                type="button"
                onClick={() => onMarkUnverified(habit.id)}
                aria-label={`Mark "${habit.name}" unverified (0 XP)`}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                Unverified (0 XP)
              </button>
            )}
          </>
        )}
      </div>

      {/* Full-width 7-day mini heatmap / checkmarks bar */}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2.5">
        <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-500">
          Last 7 days
        </span>
        <div className="flex items-center gap-1.5" aria-label={`Last 7 days history for ${habit.name}`}>
          {last7Days.map((dateKey) => {
            const done = Boolean(habit.history[dateKey]);
            const unverifiedDay = !done && Boolean(habit.unverifiedHistory?.[dateKey]);
            const isToday = dateKey === todayKey;
            const dayLetter = getShortDayLabel(dateKey).slice(0, 1);
            return (
              <div
                key={dateKey}
                title={`${dateKey}: ${done ? 'Verified' : unverifiedDay ? 'Unverified (0 XP)' : 'Pending'}`}
                className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-semibold transition-colors ${
                  done
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : unverifiedDay
                      ? 'bg-amber-500/20 text-amber-300'
                      : isToday
                        ? 'bg-white/[0.08] text-slate-200 ring-1 ring-inset ring-white/25'
                        : 'bg-white/[0.03] text-slate-600'
                }`}
              >
                {done ? (
                  <Check className="h-3 w-3" strokeWidth={2.8} aria-hidden="true" />
                ) : (
                  <span>{dayLetter}</span>
                )}
                <span className="sr-only">
                  {dateKey} {done ? 'verified' : unverifiedDay ? 'unverified' : 'not completed'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}
