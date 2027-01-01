import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Flame,
  Moon,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveFocusSession, StudySessionStatus, StudyState } from '../types';
import {
  calculateStudyStreak,
  clearActiveFocusSession,
  formatStudyDuration,
  generateStudySessionId,
  getStudyMinutesForDate,
  getUpcomingStudyBlock,
  loadActiveFocusSession,
  loadStudyStateFromStorage,
  logStudySession,
  saveActiveFocusSession,
  saveStudyStateToStorage,
  type UpcomingStudyBlock,
} from '../utils/study';

export interface CommitStudySessionInput {
  sessionId: string;
  status: StudySessionStatus;
  durationMinutes: number;
  durationSeconds: number;
  plannedMinutes: number;
  startedAt: string;
  completedAt: string;
  note?: string;
}

interface StudyWorkspaceViewProps {
  studyState: StudyState;
  todayKey: string;
  onCommitSession: (input: CommitStudySessionInput) => void;
  onDeleteSession: (sessionId: string) => void;
  onUpdateDailyGoal: (minutes: number) => void;
}

const TIMER_PRESETS = [15, 25, 50, 90] as const;
const DAILY_GOAL_OPTIONS = [60, 120, 180, 240] as const;

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSessionDurationBadge(durationMinutes: number, durationSeconds?: number): string {
  if (durationMinutes > 0) return formatStudyDuration(durationMinutes);
  const secs = Math.max(1, Math.round(durationSeconds ?? 0));
  return `${secs}s`;
}

function sendInterruptedBeacon(payload: CommitStudySessionInput & { dateKey: string }): void {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
  try {
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    navigator.sendBeacon('/api/study/sessions', blob);
  } catch {
    // Ignore beacon failure; reload recovery commits and retries automatically
  }
}

/**
 * Custom minimalist hourglass-to-play hybrid with concentric focus ring arc.
 * Pure white strokes, viewBox="0 0 24 24", strokeWidth="2.5".
 */
function FocusStartHybridIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      data-testid="custom-focus-btn-icon"
    >
      {/* Outer focus ring arc */}
      <path
        d="M12 2.75A9.25 9.25 0 1 1 5.02 5.9"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Stylized hourglass-to-play hybrid core */}
      <path
        d="M9.6 7.9L16.35 12L9.6 16.1V7.9Z"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Top focus tick dot */}
      <circle cx="8.1" cy="3.85" r="1.1" fill="#FFFFFF" />
    </svg>
  );
}

/** Custom minimalist pause glyph matching strokeWidth="2.5" language. */
function FocusPauseIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      data-testid="custom-focus-pause-icon"
    >
      <circle cx="12" cy="12" r="9.25" stroke="#FFFFFF" strokeWidth="2.5" strokeOpacity="0.45" />
      <path
        d="M9.75 8.5V15.5M14.25 8.5V15.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SchedulePeriodIcon({ period }: { period: UpcomingStudyBlock['period'] }) {
  const cls = 'h-5 w-5 text-amber-400';
  if (period === 'morning') return <Sunrise className={cls} aria-hidden="true" />;
  if (period === 'evening') return <Sunset className={cls} aria-hidden="true" />;
  if (period === 'night') return <Moon className={cls} aria-hidden="true" />;
  return <Sun className={cls} aria-hidden="true" />;
}

export function StudyWorkspaceView({
  studyState,
  todayKey,
  onCommitSession,
  onDeleteSession,
  onUpdateDailyGoal,
}: StudyWorkspaceViewProps) {
  const [presetMinutes, setPresetMinutes] = useState<number>(25);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [activeSheet, setActiveSheet] = useState<'none' | 'goal' | 'status' | 'schedule'>('none');
  const [sessionNote, setSessionNote] = useState('');
  const [clockTick, setClockTick] = useState(() => Date.now());

  // Ref holds canonical active session metadata for completion, quit, and pagehide commits
  const activeSessionRef = useRef<ActiveFocusSession | null>(null);
  const committedSessionIdsRef = useRef<Set<string>>(new Set());
  const sessionNoteRef = useRef('');
  const todayKeyRef = useRef(todayKey);
  const onCommitRef = useRef(onCommitSession);

  useEffect(() => {
    sessionNoteRef.current = sessionNote;
  }, [sessionNote]);

  useEffect(() => {
    todayKeyRef.current = todayKey;
  }, [todayKey]);

  useEffect(() => {
    onCommitRef.current = onCommitSession;
  }, [onCommitSession]);

  const commitActiveSession = useCallback(
    (status: StudySessionStatus, overrideElapsedSeconds?: number, useBeacon = false) => {
      const active = activeSessionRef.current;
      if (!active) return;
      if (committedSessionIdsRef.current.has(active.sessionId) && status === 'interrupted') {
        clearActiveFocusSession();
        activeSessionRef.current = null;
        return;
      }

      const totalPlannedSeconds = active.plannedMinutes * 60;
      const elapsedSeconds =
        status === 'completed'
          ? totalPlannedSeconds
          : Math.max(
              0,
              Math.min(
                totalPlannedSeconds,
                Math.round(overrideElapsedSeconds ?? active.elapsedSeconds)
              )
            );

      // Ignore empty 0-second interrupted sessions so we never pollute logs
      if (status === 'interrupted' && elapsedSeconds < 1) {
        clearActiveFocusSession();
        activeSessionRef.current = null;
        return;
      }

      committedSessionIdsRef.current.add(active.sessionId);

      const durationMinutes =
        status === 'completed'
          ? active.plannedMinutes
          : elapsedSeconds >= 60
            ? Math.round(elapsedSeconds / 60)
            : 0;

      const payload: CommitStudySessionInput = {
        sessionId: active.sessionId,
        status,
        durationMinutes,
        durationSeconds: elapsedSeconds,
        plannedMinutes: active.plannedMinutes,
        startedAt: active.startedAt,
        completedAt: new Date().toISOString(),
        note: sessionNoteRef.current.trim() || active.note,
      };

      if (useBeacon) {
        // Persist synchronously to localStorage before clearing active session so reloads never drop the record
        const latestLocal = loadStudyStateFromStorage(todayKeyRef.current);
        const committedLocal = logStudySession(latestLocal, payload, todayKeyRef.current);
        saveStudyStateToStorage(committedLocal);
        sendInterruptedBeacon({ ...payload, dateKey: todayKeyRef.current });
      }

      clearActiveFocusSession();
      activeSessionRef.current = null;

      onCommitRef.current(payload);
    },
    []
  );

  // Recover any unfinished session left over from a previous tab close / reload as interrupted
  useEffect(() => {
    const stale = loadActiveFocusSession();
    if (!stale) return;
    if (committedSessionIdsRef.current.has(stale.sessionId)) {
      clearActiveFocusSession();
      return;
    }

    const totalPlannedSeconds = stale.plannedMinutes * 60;
    const elapsedSinceTick = stale.isRunning
      ? Math.max(0, Math.floor((Date.now() - Date.parse(stale.lastTickAt)) / 1000))
      : 0;
    const recoveredElapsed = Math.min(totalPlannedSeconds, Math.max(stale.elapsedSeconds, stale.elapsedSeconds + elapsedSinceTick));

    activeSessionRef.current = { ...stale, elapsedSeconds: recoveredElapsed, isRunning: false };
    commitActiveSession('interrupted', recoveredElapsed, false);
  }, [commitActiveSession]);

  // Live focus countdown tick backed by persisted ActiveFocusSession
  useEffect(() => {
    if (!isRunning) return;

    const timer = window.setInterval(() => {
      const nowIso = new Date().toISOString();
      setRemainingSeconds((prev) => {
        const next = prev > 1 ? prev - 1 : 0;
        const active = activeSessionRef.current;
        if (active) {
          const totalPlannedSeconds = active.plannedMinutes * 60;
          const updated: ActiveFocusSession = {
            ...active,
            remainingSeconds: next,
            elapsedSeconds: Math.max(0, totalPlannedSeconds - next),
            lastTickAt: nowIso,
            note: sessionNoteRef.current.trim() || undefined,
            isRunning: next > 0,
          };
          activeSessionRef.current = updated;
          saveActiveFocusSession(updated);
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRunning]);

  // Commit as 'completed' exactly once when countdown hits 00:00
  useEffect(() => {
    if (!isRunning || remainingSeconds > 0) return;
    setIsRunning(false);
    commitActiveSession('completed');
    setSessionNote('');
    setRemainingSeconds(presetMinutes * 60);
  }, [isRunning, remainingSeconds, presetMinutes, commitActiveSession]);

  // Save & exit behavior: commit interrupted session via beacon + localStorage on tab close / reload
  useEffect(() => {
    const handleExit = () => {
      const active = activeSessionRef.current;
      if (!active) return;
      const totalPlannedSeconds = active.plannedMinutes * 60;
      const extraSeconds = active.isRunning
        ? Math.max(0, Math.floor((Date.now() - Date.parse(active.lastTickAt)) / 1000))
        : 0;
      const finalElapsed = Math.min(totalPlannedSeconds, active.elapsedSeconds + extraSeconds);
      if (finalElapsed >= 1) {
        commitActiveSession('interrupted', finalElapsed, true);
      } else {
        clearActiveFocusSession();
        activeSessionRef.current = null;
      }
    };

    window.addEventListener('pagehide', handleExit);
    window.addEventListener('beforeunload', handleExit);
    return () => {
      window.removeEventListener('pagehide', handleExit);
      window.removeEventListener('beforeunload', handleExit);
    };
  }, [commitActiveSession]);

  // Refresh upcoming schedule countdown once per minute
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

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
  const upcomingBlock = useMemo(() => getUpcomingStudyBlock(new Date(clockTick)), [clockTick]);

  // Screen Time Analytics derived cleanly from real local state (read-only — no manual Log button)
  const screenTimeMinutes = studyState.screenTimeByDate?.[todayKey] ?? 0;
  const totalTrackedRatioMinutes = Math.max(1, todayMinutes + screenTimeMinutes);
  const focusBarPct =
    todayMinutes === 0 && screenTimeMinutes === 0
      ? Math.max(0, Math.min(100, goalPct))
      : Math.round((todayMinutes / totalTrackedRatioMinutes) * 100);
  const screenBarPct =
    todayMinutes === 0 && screenTimeMinutes === 0
      ? 100 - focusBarPct
      : Math.max(0, 100 - focusBarPct);

  // Circular goal ring math (252px viewBox)
  const totalPresetSeconds = presetMinutes * 60;
  const hasActiveCountdown = isRunning || remainingSeconds < totalPresetSeconds;
  const timerProgressPct = Math.max(
    0,
    Math.min(100, ((totalPresetSeconds - remainingSeconds) / totalPresetSeconds) * 100)
  );
  const activeRingPct = hasActiveCountdown ? timerProgressPct : goalPct;
  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - activeRingPct / 100);

  const ensureActiveSessionStarted = () => {
    const nowIso = new Date().toISOString();
    if (!activeSessionRef.current) {
      const created: ActiveFocusSession = {
        sessionId: generateStudySessionId(),
        plannedMinutes: presetMinutes,
        remainingSeconds,
        elapsedSeconds: Math.max(0, presetMinutes * 60 - remainingSeconds),
        startedAt: nowIso,
        lastTickAt: nowIso,
        note: sessionNote.trim() || undefined,
        isRunning: true,
      };
      activeSessionRef.current = created;
      saveActiveFocusSession(created);
    } else {
      const updated: ActiveFocusSession = {
        ...activeSessionRef.current,
        lastTickAt: nowIso,
        note: sessionNote.trim() || undefined,
        isRunning: true,
      };
      activeSessionRef.current = updated;
      saveActiveFocusSession(updated);
    }
  };

  const handleToggleTimer = () => {
    if (isRunning) {
      // Pausing keeps active sessionId alive and stores exact elapsed time
      setIsRunning(false);
      if (activeSessionRef.current) {
        const paused: ActiveFocusSession = {
          ...activeSessionRef.current,
          remainingSeconds,
          elapsedSeconds: Math.max(0, activeSessionRef.current.plannedMinutes * 60 - remainingSeconds),
          lastTickAt: new Date().toISOString(),
          note: sessionNote.trim() || undefined,
          isRunning: false,
        };
        activeSessionRef.current = paused;
        saveActiveFocusSession(paused);
      }
      return;
    }

    if (remainingSeconds <= 0) {
      setRemainingSeconds(presetMinutes * 60);
    }
    ensureActiveSessionStarted();
    setIsRunning(true);
  };

  const handleSelectPreset = (minutes: number) => {
    // Switching presets mid-session cleanly commits the elapsed time as interrupted
    if (activeSessionRef.current) {
      const elapsed = Math.max(0, activeSessionRef.current.plannedMinutes * 60 - remainingSeconds);
      commitActiveSession('interrupted', elapsed, false);
    }
    setIsRunning(false);
    setPresetMinutes(minutes);
    setRemainingSeconds(minutes * 60);
  };

  const handleEndAndSave = () => {
    const active = activeSessionRef.current;
    if (active) {
      const elapsed = Math.max(0, active.plannedMinutes * 60 - remainingSeconds);
      commitActiveSession('interrupted', elapsed, false);
    }
    setIsRunning(false);
    setSessionNote('');
    setRemainingSeconds(presetMinutes * 60);
  };

  const primaryRingText = hasActiveCountdown
    ? formatTimerClock(remainingSeconds)
    : formatStudyDuration(todayMinutes);

  const pillLabel = isRunning
    ? `Focusing · ${formatTimerClock(remainingSeconds)}`
    : remainingSeconds < totalPresetSeconds
      ? `Resume focus timer`
      : `Start focus timer`;

  return (
    <div className="space-y-5 pb-32 lg:pb-4" data-testid="study-workspace">
      {/* 1. Top Focus Header: Profile avatar · Streak flame · Status/Bell icon */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveSheet('goal')}
            aria-label="Open focus goal and profile settings"
            data-testid="study-profile-btn"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-gradient-to-br from-[#1A2922] to-[#101713] font-display text-sm font-bold text-emerald-300 shadow-[0_0_20px_-6px_rgba(16,185,129,0.5)] transition-transform hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            SX
          </button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A7F3D0]/80">
              Focus Workspace
            </p>
            <h1 className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] sm:text-xl">
              Study Mode
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveSheet('status')}
            aria-label={`Focus streak: ${studyStreak} days`}
            data-testid="study-streak-badge"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-amber-500/30 bg-[#1B1810]/90 px-3.5 text-sm font-bold text-amber-400 tabular-nums transition-colors hover:border-amber-400/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Flame className="h-4 w-4 fill-amber-500/20 text-[#F59E0B]" aria-hidden="true" />
            <span>{studyStreak}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('status')}
            aria-label="Open focus status and reminders"
            data-testid="study-bell-btn"
            className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#232B26] bg-[#161B18] text-[#F8FAFC] transition-colors hover:border-emerald-500/40 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Bell className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Responsive Focus Grid (Single clean stack on mobile, balanced 2-col on desktop) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.08fr_0.92fr] lg:items-start lg:gap-6">
        {/* LEFT COLUMN: Hero Obsidian Circular Goal Ring + Action Pill */}
        <section
          aria-label="Focus goal ring and timer"
          className="relative overflow-hidden rounded-3xl border border-[#232B26] bg-[#161B18]/92 p-6 shadow-[0_28px_64px_-28px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(167,243,208,0.06)] sm:p-8"
        >
          {/* Ambient radial dark-emerald halo behind ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-16 h-64 w-64 -translate-x-1/2 rounded-full bg-emerald-500/14 blur-3xl"
          />

          <div className="relative flex flex-col items-center">
            {/* 2. Circular Goal Ring with emerald arrow badge centered on 12 o'clock stroke */}
            <div className="relative mt-1 flex h-[238px] w-[238px] items-center justify-center sm:h-[272px] sm:w-[272px]">
              <button
                type="button"
                onClick={() => setActiveSheet('goal')}
                aria-label={`Adjust daily focus goal (${formatStudyDuration(dailyGoalMinutes)})`}
                data-testid="study-ring-apex-badge"
                className="absolute left-1/2 top-[2px] z-10 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] text-white shadow-[0_0_20px_rgba(16,185,129,0.65)] ring-4 ring-[#161B18] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:top-[6px]"
              >
                <svg viewBox="0 0 24 24" fill="none" className="h-4.5 w-4.5" aria-hidden="true">
                  <path
                    d="M7 17L17 7M17 7H9M17 7V15"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              <svg
                viewBox="0 0 252 252"
                className="h-full w-full -rotate-90"
                aria-label={`Focus progress ring at ${Math.round(activeRingPct)}%`}
                data-testid="study-goal-ring"
              >
                <defs>
                  <linearGradient id="obsidianEmeraldRing" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="55%" stopColor="#10B981" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                  <filter id="ringEmeraldGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#10B981" floodOpacity="0.45" />
                  </filter>
                </defs>

                <circle
                  cx="126"
                  cy="126"
                  r={ringRadius}
                  fill="none"
                  stroke="#1E2722"
                  strokeWidth="16"
                />
                <circle
                  cx="126"
                  cy="126"
                  r="82"
                  fill="none"
                  stroke="rgba(167, 243, 208, 0.06)"
                  strokeWidth="1"
                />
                <circle
                  cx="126"
                  cy="126"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#obsidianEmeraldRing)"
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  filter="url(#ringEmeraldGlow)"
                  className="transition-[stroke-dashoffset] duration-500 ease-out"
                />
              </svg>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A7F3D0]">
                  {isRunning ? 'Focusing' : hasActiveCountdown ? 'Paused' : `${goalPct}% of goal`}
                </span>
                <span
                  data-testid="study-timer-display"
                  className="mt-1 font-display text-5xl font-bold tracking-tight text-[#F8FAFC] tabular-nums sm:text-[54px]"
                >
                  {primaryRingText}
                </span>
                <span className="mt-1.5 text-sm font-medium text-[#94A3B8] tabular-nums">
                  Focus goal {formatStudyDuration(dailyGoalMinutes)}
                </span>
              </div>
            </div>

            {/* Duration Presets + End & Save (only visible while a session is active/paused) */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:mt-6">
              <div
                role="group"
                aria-label="Focus duration presets"
                className="inline-flex items-center gap-0.5 rounded-full border border-[#232B26] bg-[#0F1411] p-1 sm:gap-1"
              >
                {TIMER_PRESETS.map((mins) => {
                  const active = presetMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => handleSelectPreset(mins)}
                      aria-pressed={active}
                      className={`min-h-[34px] rounded-full px-3 text-xs font-semibold tabular-nums transition-colors sm:px-3.5 ${
                        active
                          ? 'bg-emerald-500/20 text-[#A7F3D0]'
                          : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>

              {hasActiveCountdown && (
                <button
                  type="button"
                  data-testid="study-end-save-btn"
                  onClick={handleEndAndSave}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#232B26] bg-[#0F1411] px-3.5 text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-amber-400/50 hover:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>End &amp; save</span>
                </button>
              )}
            </div>

            {/* Desktop inline Floating Action Pill */}
            <div className="mt-7 hidden w-full max-w-md lg:block">
              <div
                data-testid="focus-timer-pill-bar"
                className="flex items-center justify-between gap-3 rounded-full bg-[#F8FAFC] p-2 pl-6 shadow-[0_18px_48px_-14px_rgba(0,0,0,0.85),0_0_32px_-12px_rgba(16,185,129,0.4)]"
              >
                <span className="truncate font-display text-base font-bold text-[#0B0F0D] tabular-nums">
                  {pillLabel}
                </span>
                <button
                  type="button"
                  data-testid="start-focus-timer-btn"
                  onClick={handleToggleTimer}
                  aria-label={isRunning ? 'Pause focus timer' : 'Start focus timer'}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] shadow-[0_8px_24px_-4px_rgba(16,185,129,0.68)] transition-all hover:brightness-110 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC]"
                >
                  {isRunning ? (
                    <FocusPauseIcon className="h-6 w-6" />
                  ) : (
                    <FocusStartHybridIcon className="h-6 w-6" />
                  )}
                </button>
              </div>
            </div>

            {/* Optional focus note input */}
            <div className="mt-4 w-full max-w-md">
              <input
                type="text"
                maxLength={120}
                value={sessionNote}
                onChange={(e) => setSessionNote(e.target.value)}
                placeholder="Add a focus note (optional)..."
                aria-label="Focus session note"
                className="min-h-[42px] w-full rounded-2xl border border-[#232B26] bg-[#0F1411]/90 px-4 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-emerald-500/50 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Clean Screen Time Analytics · Upcoming Schedule · Today's Sessions */}
        <div className="space-y-4">
          {/* Screen Time Analytics Card (read-only, zero manual Log button) */}
          <section
            aria-label="Focus and screen time analytics"
            className="rounded-3xl border border-[#232B26] bg-[#161B18]/95 p-5 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.85)]"
          >
            <div>
              <p
                data-testid="study-screen-time-value"
                className="font-display text-3xl font-bold tracking-tight text-[#F8FAFC] tabular-nums"
              >
                {formatStudyDuration(screenTimeMinutes > 0 ? screenTimeMinutes : todayMinutes)}
              </p>
              <p className="mt-0.5 text-sm font-medium text-[#94A3B8]">
                {screenTimeMinutes > 0 ? 'Screen Time' : 'Focus Time Today'}
              </p>
            </div>

            <div
              role="img"
              aria-label={`Focus time ${formatStudyDuration(todayMinutes)} vs Screen time ${formatStudyDuration(screenTimeMinutes)}`}
              className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-[#0F1411]"
            >
              <div
                style={{ width: `${focusBarPct}%` }}
                className="h-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-300"
              />
              <div
                style={{ width: `${screenBarPct}%` }}
                className="h-full bg-gradient-to-r from-[#F97316] to-[#FB7185] transition-all duration-300"
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-xs font-medium tabular-nums">
              <span className="text-[#A7F3D0]">
                Focus · {formatStudyDuration(todayMinutes)}
              </span>
              <span className="text-orange-300">
                Screen · {formatStudyDuration(screenTimeMinutes)}
              </span>
            </div>
          </section>

          {/* Upcoming Schedule Card */}
          <div className="space-y-2.5">
            <h2 className="px-0.5 font-display text-base font-semibold text-[#F8FAFC]">
              Upcoming schedule
            </h2>
            <button
              type="button"
              onClick={() => setActiveSheet('schedule')}
              data-testid="study-upcoming-schedule-card"
              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-4 text-left transition-all hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/10">
                  <SchedulePeriodIcon period={upcomingBlock.period} />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-semibold text-[#F8FAFC] sm:text-[15px]">
                    {upcomingBlock.label}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[#94A3B8] tabular-nums">
                    {upcomingBlock.timeRange}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Flame className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                    upcomingBlock.isActiveNow
                      ? 'bg-emerald-500/20 text-[#A7F3D0]'
                      : 'bg-[#0F1411] text-[#94A3B8]'
                  }`}
                >
                  {upcomingBlock.startsInLabel}
                </span>
              </div>
            </button>
          </div>

          {/* Today's Sessions Card (shows completed vs interrupted status cleanly) */}
          <section
            aria-label="Today's study sessions"
            className="rounded-2xl border border-[#232B26] bg-[#161B18]/95 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                Today’s Sessions
              </h2>
              <span
                data-testid="study-today-minutes"
                className="font-mono text-xs font-semibold text-[#A7F3D0] tabular-nums"
              >
                {formatStudyDuration(todayMinutes)} · {todaySessions.length} saved
              </span>
            </div>

            {todaySessions.length === 0 ? (
              <p className="mt-3 text-sm text-[#94A3B8]">
                No focus sessions saved today yet. Tap Start focus timer to begin.
              </p>
            ) : (
              <ul className="mt-3 space-y-2" data-testid="study-session-list">
                {todaySessions.slice(0, 6).map((session) => {
                  const isCompleted = session.status !== 'interrupted';
                  return (
                    <li
                      key={session.id}
                      data-testid={`study-session-row-${session.status}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#232B26]/80 bg-[#0F1411]/85 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#F8FAFC]">
                          {session.note || 'Focus session'}
                        </p>
                        <p className="text-xs text-[#94A3B8]">
                          <span>
                            {new Date(session.completedAt).toLocaleTimeString('en-US', {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                          <span className={isCompleted ? 'text-emerald-400' : 'text-amber-300'}>
                            {isCompleted ? 'Completed' : 'Interrupted'}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isCompleted ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          +{formatSessionDurationBadge(session.durationMinutes, session.durationSeconds)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(session.id)}
                          aria-label={`Delete ${formatSessionDurationBadge(session.durationMinutes, session.durationSeconds)} focus session`}
                          className="rounded-lg p-1 text-[#94A3B8] transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Floating Bottom Action Pill */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[78px] z-30 flex justify-center px-4 lg:hidden">
        <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-full bg-[#F8FAFC] p-1.5 pl-6 shadow-[0_18px_44px_-12px_rgba(0,0,0,0.9),0_0_28px_-10px_rgba(16,185,129,0.45)]">
          <span className="truncate font-display text-[15px] font-bold text-[#0B0F0D] tabular-nums">
            {pillLabel}
          </span>
          <button
            type="button"
            onClick={handleToggleTimer}
            aria-label={isRunning ? 'Pause focus timer' : 'Start focus timer'}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] shadow-[0_8px_20px_-4px_rgba(16,185,129,0.65)] transition-transform active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {isRunning ? (
              <FocusPauseIcon className="h-6 w-6" />
            ) : (
              <FocusStartHybridIcon className="h-6 w-6" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Sheet Modals for Goal, Status, and Schedule (zero ads/paywalls) */}
      {activeSheet !== 'none' && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveSheet('none');
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="animate-modal-in w-full max-w-md rounded-t-3xl border border-[#232B26] bg-[#161B18] p-5 pb-8 shadow-2xl sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
                {activeSheet === 'goal' && 'Daily Focus Goal'}
                {activeSheet === 'status' && 'Focus Status'}
                {activeSheet === 'schedule' && 'Upcoming Study Block'}
              </h2>
              <button
                type="button"
                onClick={() => setActiveSheet('none')}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/[0.06] hover:text-[#F8FAFC]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {activeSheet === 'goal' && (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-[#94A3B8]">
                  Choose how much deep focus time you want to hit every day in Study Mode.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {DAILY_GOAL_OPTIONS.map((mins) => {
                    const selected = dailyGoalMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          onUpdateDailyGoal(mins);
                          setActiveSheet('none');
                        }}
                        className={`min-h-[48px] rounded-2xl border font-display text-sm font-bold tabular-nums transition-colors ${
                          selected
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-[#A7F3D0]'
                            : 'border-[#232B26] bg-[#0F1411] text-[#F8FAFC] hover:border-emerald-500/40'
                        }`}
                      >
                        {formatStudyDuration(mins)} / day
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSheet === 'status' && (
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between rounded-2xl border border-[#232B26] bg-[#0F1411] p-3.5">
                  <span className="text-[#94A3B8]">Today’s focus</span>
                  <span className="font-mono font-bold text-[#A7F3D0] tabular-nums">
                    {formatStudyDuration(todayMinutes)} / {formatStudyDuration(dailyGoalMinutes)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#232B26] bg-[#0F1411] p-3.5">
                  <span className="text-[#94A3B8]">Current focus streak</span>
                  <span className="font-mono font-bold text-[#F59E0B] tabular-nums">
                    {studyStreak} days
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-[#232B26] bg-[#0F1411] p-3.5">
                  <span className="text-[#94A3B8]">Next block</span>
                  <span className="font-semibold text-[#F8FAFC]">
                    {upcomingBlock.label} · {upcomingBlock.startsInLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSheet('none')}
                  className="mt-2 min-h-[44px] w-full rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] text-sm font-bold text-[#04140E]"
                >
                  Back to Focus
                </button>
              </div>
            )}

            {activeSheet === 'schedule' && (
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-3 rounded-2xl border border-[#232B26] bg-[#0F1411] p-4">
                  <SchedulePeriodIcon period={upcomingBlock.period} />
                  <div>
                    <p className="font-display text-sm font-bold text-[#F8FAFC]">
                      {upcomingBlock.label}
                    </p>
                    <p className="text-xs text-[#94A3B8] tabular-nums">
                      {upcomingBlock.timeRange} · {upcomingBlock.startsInLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet('none');
                    if (!isRunning) {
                      ensureActiveSessionStarted();
                      setIsRunning(true);
                    }
                  }}
                  className="min-h-[46px] w-full rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] text-sm font-bold text-white shadow-[0_8px_24px_-6px_rgba(16,185,129,0.6)]"
                >
                  Start {presetMinutes}m Focus Now
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
