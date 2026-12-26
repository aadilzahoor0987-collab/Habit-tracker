import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Flame,
  RotateCcw,
  Target,
  Trash2,
} from 'lucide-react';
import type { StudyState } from '../types';
import {
  calculateStudyStreak,
  formatStudyDuration,
  getStudyMinutesForDate,
} from '../utils/study';

interface StudyWorkspaceViewProps {
  studyState: StudyState;
  todayKey: string;
  onLogSession: (input: { durationMinutes: number; note?: string }) => void;
  onDeleteSession: (sessionId: string) => void;
}

const TIMER_PRESETS = [15, 25, 50] as const;

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Custom minimalist hourglass inline SVG rendered directly inside the green Start focus timer button. */
function FocusHourglassIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      data-testid="custom-focus-btn-icon"
    >
      <path
        d="M6.5 3.5H17.5M6.5 20.5H17.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M7.5 3.5V6.6C7.5 8.1 8.3 9.5 9.6 10.3L12 11.8L14.4 10.3C15.7 9.5 16.5 8.1 16.5 6.6V3.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 20.5V17.4C7.5 15.9 8.3 14.5 9.6 13.7L12 12.2L14.4 13.7C15.7 14.5 16.5 15.9 16.5 17.4V20.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.6 19.2L12 16.4L14.4 19.2H9.6Z" fill="currentColor" />
      <path d="M10.4 7.1H13.6L12 9.1L10.4 7.1Z" fill="currentColor" fillOpacity="0.8" />
    </svg>
  );
}

/** Custom minimalist pause glyph inline SVG matching the button stroke language. */
function FocusPauseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      data-testid="custom-focus-pause-icon"
    >
      <rect x="6.5" y="4.5" width="4" height="15" rx="1.5" fill="currentColor" />
      <rect x="13.5" y="4.5" width="4" height="15" rx="1.5" fill="currentColor" />
    </svg>
  );
}

export function StudyWorkspaceView({
  studyState,
  todayKey,
  onLogSession,
  onDeleteSession,
}: StudyWorkspaceViewProps) {
  const [presetMinutes, setPresetMinutes] = useState<number>(25);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionNote, setSessionNote] = useState('');
  const completionHandledRef = useRef(false);

  // Clean countdown tick without side effects inside the state updater
  useEffect(() => {
    if (!isRunning) return;
    completionHandledRef.current = false;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  // Handle timer completion exactly once when remainingSeconds reaches 0
  useEffect(() => {
    if (!isRunning || remainingSeconds > 0 || completionHandledRef.current) return;
    completionHandledRef.current = true;
    setIsRunning(false);
    onLogSession({
      durationMinutes: presetMinutes,
      note: sessionNote.trim() || undefined,
    });
    setSessionNote('');
    setRemainingSeconds(presetMinutes * 60);
  }, [isRunning, remainingSeconds, presetMinutes, sessionNote, onLogSession]);

  const todayMinutes = useMemo(
    () => getStudyMinutesForDate(studyState.sessions, todayKey),
    [studyState.sessions, todayKey]
  );
  const dailyGoalMinutes = studyState.dailyGoalMinutes;
  const goalPct =
    dailyGoalMinutes <= 0
      ? todayMinutes > 0
        ? 100
        : 0
      : Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100));
  const studyStreak = useMemo(
    () => calculateStudyStreak(studyState.sessions, todayKey),
    [studyState.sessions, todayKey]
  );
  const todaySessions = useMemo(
    () => studyState.sessions.filter((s) => s.dateKey === todayKey),
    [studyState.sessions, todayKey]
  );

  // Circular goal ring math (radius 92 inside 220x220 viewBox)
  const ringRadius = 92;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const totalPresetSeconds = presetMinutes * 60;
  const timerProgressPct = Math.max(
    0,
    Math.min(100, ((totalPresetSeconds - remainingSeconds) / totalPresetSeconds) * 100)
  );
  const activeRingPct = isRunning || remainingSeconds < totalPresetSeconds ? timerProgressPct : goalPct;
  const ringOffset = ringCircumference * (1 - activeRingPct / 100);

  const handleSelectPreset = (minutes: number) => {
    setIsRunning(false);
    setPresetMinutes(minutes);
    setRemainingSeconds(minutes * 60);
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    setRemainingSeconds(presetMinutes * 60);
  };

  const handleToggleTimer = () => {
    if (!isRunning && remainingSeconds <= 0) {
      setRemainingSeconds(presetMinutes * 60);
    }
    setIsRunning((running) => !running);
  };

  const handleQuickLog = () => {
    const elapsedSeconds = presetMinutes * 60 - remainingSeconds;
    const loggedMinutes =
      elapsedSeconds >= 60 ? Math.max(1, Math.round(elapsedSeconds / 60)) : presetMinutes;
    onLogSession({
      durationMinutes: loggedMinutes,
      note: sessionNote.trim() || undefined,
    });
    setSessionNote('');
    setIsRunning(false);
    setRemainingSeconds(presetMinutes * 60);
  };

  return (
    <div className="space-y-6" data-testid="study-workspace">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
            Focus Mode
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Study Focus
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Isolated focus ring, daily study goal, and session timer — separate from habits.
          </p>
        </div>

        {/* Preset Duration Switcher */}
        <div
          role="group"
          aria-label="Focus duration presets"
          className="mt-2 inline-flex w-fit items-center gap-1 rounded-full border border-white/[0.08] bg-[#121722] p-1 sm:mt-0"
        >
          {TIMER_PRESETS.map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => handleSelectPreset(mins)}
              aria-pressed={presetMinutes === mins}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold tabular-nums transition-colors ${
                presetMinutes === mins
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>
      </div>

      {/* Hero Dark Focus Card: Circular Goal Ring + Pill Bar + 4 Compact Stat Cards */}
      <section
        aria-label="Focus goal ring and timer"
        className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#131926] to-[#0D111A] p-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)] sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl"
        />

        <div className="relative flex flex-col items-center">
          {/* Circular Goal Ring */}
          <div className="relative flex h-[220px] w-[220px] items-center justify-center sm:h-[248px] sm:w-[248px]">
            <svg
              viewBox="0 0 220 220"
              className="h-full w-full -rotate-90"
              aria-label={`Focus ring at ${Math.round(activeRingPct)}%`}
              data-testid="study-goal-ring"
            >
              <defs>
                <linearGradient id="focusRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#8B5CF6" />
                </linearGradient>
              </defs>
              <circle
                cx="110"
                cy="110"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="12"
              />
              <circle
                cx="110"
                cy="110"
                r={ringRadius}
                fill="none"
                stroke="url(#focusRingGrad)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                {isRunning ? 'Focusing' : remainingSeconds < totalPresetSeconds ? 'Paused' : 'Daily Goal'}
              </span>
              <span
                data-testid="study-timer-display"
                className="mt-1 font-mono text-4xl font-bold tracking-tight text-white tabular-nums sm:text-[42px]"
              >
                {formatTimerClock(remainingSeconds)}
              </span>
              <span className="mt-1 text-xs font-medium text-slate-400 tabular-nums">
                {isRunning || remainingSeconds < totalPresetSeconds
                  ? `${Math.round(timerProgressPct)}% of ${presetMinutes}m block`
                  : `${formatStudyDuration(todayMinutes)} / ${formatStudyDuration(dailyGoalMinutes)} · ${goalPct}%`}
              </span>
            </div>
          </div>

          {/* "Start focus timer" Pill Bar — no subjects, always ready to start */}
          <div
            data-testid="focus-timer-pill-bar"
            className="mt-6 flex w-full max-w-2xl flex-col gap-2.5 rounded-3xl border border-white/[0.1] bg-[#0B0F17]/95 p-2.5 shadow-xl sm:flex-row sm:items-center sm:rounded-full sm:p-2 sm:pl-4"
          >
            <input
              type="text"
              maxLength={120}
              value={sessionNote}
              onChange={(e) => setSessionNote(e.target.value)}
              placeholder="Focus note (optional)"
              aria-label="Focus session note"
              className="min-h-[40px] w-full min-w-0 flex-1 rounded-xl bg-transparent px-3 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none sm:min-h-[42px] sm:px-2"
            />

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleResetTimer}
                aria-label="Reset timer"
                className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="study-log-session-btn"
                onClick={handleQuickLog}
                className="inline-flex h-[42px] shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.12] hover:text-white"
              >
                +{presetMinutes}m Log
              </button>

              <button
                type="button"
                data-testid="start-focus-timer-btn"
                onClick={handleToggleTimer}
                className="inline-flex h-[44px] flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-emerald-500 px-5 text-sm font-semibold text-[#04140E] shadow-[0_0_24px_-4px_rgba(16,185,129,0.65)] transition-all hover:bg-emerald-400 active:scale-[0.98] sm:flex-initial"
              >
                {isRunning ? (
                  <>
                    <FocusPauseIcon className="h-4.5 w-4.5" />
                    <span>Pause timer</span>
                  </>
                ) : (
                  <>
                    <FocusHourglassIcon className="h-4.5 w-4.5" />
                    <span>Start focus timer</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 4 Focus KPI Cards */}
          <div className="mt-6 grid w-full grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            <div className="rounded-2xl border border-white/[0.07] bg-[#0F141F]/90 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Today’s focus</span>
                <Clock className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              </div>
              <p
                data-testid="study-today-minutes"
                className="mt-2 font-mono text-2xl font-bold text-white tabular-nums"
              >
                {formatStudyDuration(todayMinutes)}
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#0F141F]/90 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Daily goal</span>
                <Target className="h-4 w-4 text-violet-400" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {goalPct}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                of {formatStudyDuration(dailyGoalMinutes)} target
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#0F141F]/90 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Focus streak</span>
                <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {studyStreak}d
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.07] bg-[#0F141F]/90 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Sessions today</span>
                <BookOpen className="h-4 w-4 text-violet-300" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                {todaySessions.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width Today's Sessions Log Card */}
      <section
        aria-label="Today's study sessions"
        className="rounded-2xl border border-white/[0.08] bg-[#131823] p-5"
      >
        <h2 className="font-display text-lg font-semibold text-white">Today’s Sessions</h2>
        {todaySessions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            No focus sessions logged today yet. Hit Start focus timer or log a block above.
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5" data-testid="study-session-list">
            {todaySessions.map((session) => (
              <li
                key={session.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0E14]/80 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {session.note || 'Focus session'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(session.completedAt).toLocaleTimeString('en-US', {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                    +{session.durationMinutes}m
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(session.id)}
                    aria-label={`Delete ${session.durationMinutes}m focus session`}
                    className="rounded-md p-1 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
