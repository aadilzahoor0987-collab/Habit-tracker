import type {
  AchievementStatus,
  ActiveFocusSession,
  AppMode,
  StudyDayChartDatum,
  StudySession,
  StudySessionStatus,
  StudyState,
} from '../types';
import { addDays, getDateKey, getLast7Days } from './gamification';
import type { StudySyncQueueItem } from './studySync';

export const STUDY_STORAGE_KEY = 'streakxp_study_state_v1';
export const ACTIVE_STUDY_SESSION_KEY = 'streakxp_active_focus_session_v1';
export const STUDY_SYNC_QUEUE_KEY = 'streakxp_study_sync_queue_v1';
export const APP_MODE_STORAGE_KEY = 'streakxp_app_mode_v1';
export const DEFAULT_STUDY_DAILY_GOAL_MINUTES = 60;

const MAX_STORED_SESSIONS = 200;

export function generateStudySessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function loadActiveFocusSession(): ActiveFocusSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_STUDY_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveFocusSession>;
    if (
      typeof parsed.sessionId !== 'string' ||
      typeof parsed.plannedMinutes !== 'number' ||
      typeof parsed.remainingSeconds !== 'number' ||
      typeof parsed.elapsedSeconds !== 'number' ||
      typeof parsed.startedAt !== 'string' ||
      typeof parsed.lastTickAt !== 'string'
    ) {
      return null;
    }
    return {
      sessionId: parsed.sessionId,
      plannedMinutes: Math.max(1, Math.min(600, Math.round(parsed.plannedMinutes))),
      remainingSeconds: Math.max(0, Math.round(parsed.remainingSeconds)),
      elapsedSeconds: Math.max(0, Math.round(parsed.elapsedSeconds)),
      startedAt: parsed.startedAt,
      lastTickAt: parsed.lastTickAt,
      note: typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note.trim().slice(0, 120) : undefined,
      isRunning: Boolean(parsed.isRunning),
    };
  } catch {
    return null;
  }
}

export function saveActiveFocusSession(session: ActiveFocusSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_STUDY_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearActiveFocusSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_STUDY_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadStudySyncQueue(): StudySyncQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STUDY_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudySyncQueueItem[]).slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function saveStudySyncQueue(queue: StudySyncQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDY_SYNC_QUEUE_KEY, JSON.stringify(queue.slice(0, 50)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function createStudySeedState(todayKey: string = getDateKey()): StudyState {
  return {
    dailyGoalMinutes: DEFAULT_STUDY_DAILY_GOAL_MINUTES,
    sessions: [],
    totalStudyMinutes: 0,
    lastActiveDate: todayKey,
  };
}

export function loadAppModeFromStorage(): AppMode {
  if (typeof window === 'undefined') return 'habit';
  try {
    const raw = window.localStorage.getItem(APP_MODE_STORAGE_KEY);
    return raw === 'study' ? 'study' : 'habit';
  } catch {
    return 'habit';
  }
}

export function saveAppModeToStorage(mode: AppMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function normalizeDailyGoalMinutes(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(5, Math.min(720, Math.round(raw)));
  }
  return DEFAULT_STUDY_DAILY_GOAL_MINUTES;
}

function normalizeStudySessions(raw: unknown, todayKey: string): StudySession[] {
  if (!Array.isArray(raw)) return [];
  const list: StudySession[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, MAX_STORED_SESSIONS)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<StudySession>;
    const id = typeof s.id === 'string' && s.id.trim().length > 0 ? s.id.trim().slice(0, 80) : '';
    if (!id || seen.has(id)) continue;
    const status: StudySessionStatus = s.status === 'interrupted' ? 'interrupted' : 'completed';
    const rawDuration =
      typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
        ? Math.max(0, Math.min(600, Math.round(s.durationMinutes)))
        : 0;
    const durationSeconds =
      typeof s.durationSeconds === 'number' && Number.isFinite(s.durationSeconds)
        ? Math.max(0, Math.min(36_000, Math.round(s.durationSeconds)))
        : rawDuration * 60;
    // Allow 0m strictly for sub-minute interrupted sessions; completed sessions require >= 1m
    if (status === 'completed' && rawDuration <= 0) continue;
    if (status === 'interrupted' && rawDuration <= 0 && durationSeconds <= 0) continue;
    seen.add(id);
    const dateKey =
      typeof s.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)
        ? s.dateKey
        : todayKey;
    const completedAt =
      typeof s.completedAt === 'string' && s.completedAt.length > 0
        ? s.completedAt
        : new Date().toISOString();
    const startedAt =
      typeof s.startedAt === 'string' && s.startedAt.length > 0
        ? s.startedAt
        : completedAt;
    const plannedMinutes =
      typeof s.plannedMinutes === 'number' && Number.isFinite(s.plannedMinutes)
        ? Math.max(1, Math.min(600, Math.round(s.plannedMinutes)))
        : Math.max(1, rawDuration);
    const note =
      typeof s.note === 'string' && s.note.trim().length > 0
        ? s.note.trim().slice(0, 120)
        : undefined;
    list.push({
      id,
      durationMinutes: rawDuration,
      durationSeconds,
      plannedMinutes,
      status,
      dateKey,
      startedAt,
      completedAt,
      note,
      synced: typeof s.synced === 'boolean' ? s.synced : undefined,
    });
  }
  return list;
}

export function loadStudyStateFromStorage(todayKey: string = getDateKey()): StudyState {
  if (typeof window === 'undefined') {
    return createStudySeedState(todayKey);
  }
  try {
    const raw = window.localStorage.getItem(STUDY_STORAGE_KEY);
    if (!raw) {
      return createStudySeedState(todayKey);
    }
    const parsed = JSON.parse(raw) as Partial<StudyState>;
    const sessions = normalizeStudySessions(parsed.sessions, todayKey);
    const derivedTotal = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const screenTimeByDate: Record<string, number> = {};
    if (parsed.screenTimeByDate && typeof parsed.screenTimeByDate === 'object' && !Array.isArray(parsed.screenTimeByDate)) {
      for (const [k, v] of Object.entries(parsed.screenTimeByDate as Record<string, unknown>)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          screenTimeByDate[k] = Math.min(1440, Math.round(v));
        }
      }
    }
    return {
      dailyGoalMinutes: normalizeDailyGoalMinutes(parsed.dailyGoalMinutes),
      sessions,
      totalStudyMinutes: derivedTotal,
      lastActiveDate:
        typeof parsed.lastActiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastActiveDate)
          ? parsed.lastActiveDate
          : todayKey,
      screenTimeByDate,
    };
  } catch {
    return createStudySeedState(todayKey);
  }
}

export function saveStudyStateToStorage(state: StudyState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function logStudySession(
  state: StudyState,
  input: {
    sessionId?: string;
    status?: StudySessionStatus;
    durationMinutes: number;
    durationSeconds?: number;
    plannedMinutes?: number;
    startedAt?: string;
    completedAt?: string;
    note?: string;
    synced?: boolean;
  },
  todayKey: string = getDateKey()
): StudyState {
  const status: StudySessionStatus = input.status === 'interrupted' ? 'interrupted' : 'completed';
  const durationMinutes =
    status === 'completed'
      ? Math.max(1, Math.min(600, Math.round(input.durationMinutes)))
      : Math.max(0, Math.min(600, Math.round(input.durationMinutes)));
  const durationSeconds =
    typeof input.durationSeconds === 'number' && Number.isFinite(input.durationSeconds)
      ? Math.max(0, Math.min(36_000, Math.round(input.durationSeconds)))
      : durationMinutes * 60;
  const plannedMinutes =
    typeof input.plannedMinutes === 'number' && Number.isFinite(input.plannedMinutes)
      ? Math.max(1, Math.min(600, Math.round(input.plannedMinutes)))
      : Math.max(1, durationMinutes);
  const completedAt = input.completedAt || new Date().toISOString();
  const startedAt = input.startedAt || completedAt;
  const note = input.note?.trim() ? input.note.trim().slice(0, 120) : undefined;
  const id = input.sessionId && input.sessionId.trim().length > 0 ? input.sessionId.trim() : generateStudySessionId();

  const existingIdx = state.sessions.findIndex((s) => s.id === id);
  if (existingIdx !== -1) {
    const existing = state.sessions[existingIdx];
    // Never downgrade a completed session back to interrupted
    if (existing.status === 'completed' && status === 'interrupted') {
      return state;
    }
    if (existing.status === status && existing.synced === input.synced) {
      return state;
    }
    const updated: StudySession = {
      ...existing,
      status: status === 'completed' ? 'completed' : existing.status,
      durationMinutes: Math.max(existing.durationMinutes, durationMinutes),
      durationSeconds: Math.max(existing.durationSeconds ?? 0, durationSeconds),
      plannedMinutes,
      completedAt,
      startedAt: existing.startedAt || startedAt,
      note: note ?? existing.note,
      synced: input.synced ?? existing.synced,
    };
    const nextSessions = [...state.sessions];
    nextSessions[existingIdx] = updated;
    return {
      ...state,
      sessions: nextSessions,
      totalStudyMinutes: nextSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
      lastActiveDate: todayKey,
    };
  }

  const session: StudySession = {
    id,
    durationMinutes,
    durationSeconds,
    plannedMinutes,
    status,
    dateKey: todayKey,
    startedAt,
    completedAt,
    note,
    synced: input.synced ?? false,
  };

  const nextSessions = [session, ...state.sessions].slice(0, MAX_STORED_SESSIONS);
  const nextTotal = nextSessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  return {
    ...state,
    sessions: nextSessions,
    totalStudyMinutes: nextTotal,
    lastActiveDate: todayKey,
  };
}

export function markStudySessionSynced(state: StudyState, sessionId: string): StudyState {
  const idx = state.sessions.findIndex((s) => s.id === sessionId);
  if (idx === -1 || state.sessions[idx].synced === true) return state;
  const nextSessions = [...state.sessions];
  nextSessions[idx] = { ...nextSessions[idx], synced: true };
  return { ...state, sessions: nextSessions };
}

export function deleteStudySession(state: StudyState, sessionId: string): StudyState {
  const nextSessions = state.sessions.filter((s) => s.id !== sessionId);
  return {
    ...state,
    sessions: nextSessions,
    totalStudyMinutes: nextSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
  };
}

export function updateStudyDailyGoal(state: StudyState, minutes: number): StudyState {
  return {
    ...state,
    dailyGoalMinutes: normalizeDailyGoalMinutes(minutes),
  };
}

export function updateStudyScreenTime(
  state: StudyState,
  dateKey: string,
  minutes: number
): StudyState {
  const safeMinutes = Math.max(0, Math.min(1440, Math.round(minutes)));
  return {
    ...state,
    screenTimeByDate: {
      ...(state.screenTimeByDate ?? {}),
      [dateKey]: safeMinutes,
    },
  };
}

export interface UpcomingStudyBlock {
  id: string;
  label: string;
  timeRange: string;
  startsInLabel: string;
  isActiveNow: boolean;
  durationMinutes: number;
  period: 'morning' | 'afternoon' | 'evening' | 'night';
}

const STUDY_SCHEDULE_SLOTS: {
  id: string;
  label: string;
  startHour: number;
  endHour: number;
  timeRange: string;
  period: UpcomingStudyBlock['period'];
}[] = [
  {
    id: 'morning',
    label: 'Morning Focus',
    startHour: 8,
    endHour: 10,
    timeRange: '08:00 AM - 10:00 AM',
    period: 'morning',
  },
  {
    id: 'afternoon',
    label: 'Afternoon Study',
    startHour: 14,
    endHour: 16,
    timeRange: '02:00 PM - 04:00 PM',
    period: 'afternoon',
  },
  {
    id: 'evening',
    label: 'Evening Deep Work',
    startHour: 18,
    endHour: 20,
    timeRange: '06:00 PM - 08:00 PM',
    period: 'evening',
  },
  {
    id: 'night',
    label: 'Night Review',
    startHour: 21,
    endHour: 23,
    timeRange: '09:00 PM - 11:00 PM',
    period: 'night',
  },
];

export function getUpcomingStudyBlock(now: Date = new Date()): UpcomingStudyBlock {
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  for (const slot of STUDY_SCHEDULE_SLOTS) {
    const startMins = slot.startHour * 60;
    const endMins = slot.endHour * 60;
    if (currentMinutes >= startMins && currentMinutes < endMins) {
      return {
        id: slot.id,
        label: slot.label,
        timeRange: slot.timeRange,
        startsInLabel: 'In progress',
        isActiveNow: true,
        durationMinutes: endMins - startMins,
        period: slot.period,
      };
    }
    if (currentMinutes < startMins) {
      const diffMins = startMins - currentMinutes;
      const hrs = Math.floor(diffMins / 60);
      const mins = diffMins % 60;
      const startsInLabel = hrs > 0 ? `Starts in ${hrs}h` : `Starts in ${Math.max(1, mins)}m`;
      return {
        id: slot.id,
        label: slot.label,
        timeRange: slot.timeRange,
        startsInLabel,
        isActiveNow: false,
        durationMinutes: endMins - startMins,
        period: slot.period,
      };
    }
  }

  // After the last slot of the day, point to tomorrow's Morning Focus
  const first = STUDY_SCHEDULE_SLOTS[0];
  const minsUntilTomorrow = 24 * 60 - currentMinutes + first.startHour * 60;
  const hrs = Math.max(1, Math.round(minsUntilTomorrow / 60));
  return {
    id: first.id,
    label: first.label,
    timeRange: first.timeRange,
    startsInLabel: `Starts in ${hrs}h`,
    isActiveNow: false,
    durationMinutes: (first.endHour - first.startHour) * 60,
    period: first.period,
  };
}

export function formatStudyDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function getStudyMinutesForDate(sessions: StudySession[], dateKey: string): number {
  return sessions
    .filter((s) => s.dateKey === dateKey)
    .reduce((sum, s) => sum + s.durationMinutes, 0);
}

/**
 * Counts consecutive days with at least one logged focus session ending today (or yesterday while today is pending).
 */
export function calculateStudyStreak(
  sessions: StudySession[],
  todayKey: string = getDateKey()
): number {
  const activeDates = new Set(sessions.filter((s) => s.durationMinutes > 0).map((s) => s.dateKey));
  let cursor = activeDates.has(todayKey) ? todayKey : addDays(todayKey, -1);
  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getWeeklyStudyChartData(
  sessions: StudySession[],
  dailyGoalMinutes: number = DEFAULT_STUDY_DAILY_GOAL_MINUTES,
  todayKey: string = getDateKey()
): StudyDayChartDatum[] {
  const keys = getLast7Days(todayKey);
  const goalMinutes = normalizeDailyGoalMinutes(dailyGoalMinutes);

  return keys.map((dateKey) => {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dayLabel = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
    const minutes = getStudyMinutesForDate(sessions, dateKey);
    const percentage =
      goalMinutes <= 0
        ? minutes > 0
          ? 100
          : 0
        : Math.min(100, Math.round((minutes / goalMinutes) * 100));
    return {
      dateKey,
      dayLabel,
      minutes,
      goalMinutes,
      percentage,
      isToday: dateKey === todayKey,
    };
  });
}

export function evaluateStudyAchievements(
  state: StudyState,
  todayKey: string = getDateKey()
): AchievementStatus[] {
  const countedSessions = state.sessions.filter(
    (s) => s.status === 'completed' || s.durationMinutes > 0
  );
  const sessionCount = countedSessions.length;
  const totalMinutes = state.totalStudyMinutes;
  const studyStreak = calculateStudyStreak(state.sessions, todayKey);
  const todaySessionsCount = countedSessions.filter((s) => s.dateKey === todayKey).length;
  const todayMinutes = getStudyMinutesForDate(state.sessions, todayKey);
  const dailyGoal = normalizeDailyGoalMinutes(state.dailyGoalMinutes);
  const goalHitToday = dailyGoal > 0 && todayMinutes >= dailyGoal;

  return [
    {
      id: 'study-first-session',
      title: 'First Focus',
      description: 'Finish your first focus session.',
      icon: 'Sparkles',
      accent: 'emerald',
      unlocked: sessionCount >= 1,
      progress: Math.min(1, sessionCount),
      target: 1,
    },
    {
      id: 'study-30-min',
      title: 'Warm-Up Block',
      description: 'Accumulate 30 total minutes of focus time.',
      icon: 'Zap',
      accent: 'emerald',
      unlocked: totalMinutes >= 30,
      progress: Math.min(30, totalMinutes),
      target: 30,
    },
    {
      id: 'study-daily-goal',
      title: 'Daily Target Met',
      description: 'Hit your daily focus goal in one day.',
      icon: 'CheckCircle2',
      accent: 'emerald',
      unlocked: goalHitToday,
      progress: Math.min(dailyGoal, todayMinutes),
      target: Math.max(1, dailyGoal),
    },
    {
      id: 'study-120-min',
      title: 'Deep Scholar',
      description: 'Reach 120 total minutes (2 hours) of focus.',
      icon: 'Star',
      accent: 'violet',
      unlocked: totalMinutes >= 120,
      progress: Math.min(120, totalMinutes),
      target: 120,
    },
    {
      id: 'study-5-sessions',
      title: 'Session Builder',
      description: 'Complete 5 separate focus sessions.',
      icon: 'Layers',
      accent: 'violet',
      unlocked: sessionCount >= 5,
      progress: Math.min(5, sessionCount),
      target: 5,
    },
    {
      id: 'study-double-session',
      title: 'Double Focus',
      description: 'Complete 2 focus sessions on the same day.',
      icon: 'Trophy',
      accent: 'violet',
      unlocked: todaySessionsCount >= 2,
      progress: Math.min(2, todaySessionsCount),
      target: 2,
    },
    {
      id: 'study-streak-3',
      title: '3-Day Focus',
      description: 'Log focus sessions 3 days in a row.',
      icon: 'Flame',
      accent: 'amber',
      unlocked: studyStreak >= 3,
      progress: Math.min(3, studyStreak),
      target: 3,
    },
    {
      id: 'study-300-min',
      title: '5-Hour Milestone',
      description: 'Accumulate 300 total minutes of focus time.',
      icon: 'Crown',
      accent: 'amber',
      unlocked: totalMinutes >= 300,
      progress: Math.min(300, totalMinutes),
      target: 300,
    },
  ];
}
