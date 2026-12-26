import type {
  AchievementStatus,
  AppMode,
  StudyDayChartDatum,
  StudySession,
  StudyState,
} from '../types';
import { addDays, getDateKey, getLast7Days } from './gamification';

export const STUDY_STORAGE_KEY = 'streakxp_study_state_v1';
export const APP_MODE_STORAGE_KEY = 'streakxp_app_mode_v1';
export const DEFAULT_STUDY_DAILY_GOAL_MINUTES = 60;

const MAX_STORED_SESSIONS = 200;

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
  for (const item of raw.slice(0, MAX_STORED_SESSIONS)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<StudySession>;
    const id = typeof s.id === 'string' && s.id.trim().length > 0 ? s.id.trim().slice(0, 80) : '';
    const durationMinutes =
      typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
        ? Math.max(1, Math.min(600, Math.round(s.durationMinutes)))
        : 0;
    if (!id || durationMinutes <= 0) continue;
    const dateKey =
      typeof s.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.dateKey)
        ? s.dateKey
        : todayKey;
    const completedAt =
      typeof s.completedAt === 'string' && s.completedAt.length > 0
        ? s.completedAt
        : new Date().toISOString();
    const note =
      typeof s.note === 'string' && s.note.trim().length > 0
        ? s.note.trim().slice(0, 120)
        : undefined;
    list.push({ id, durationMinutes, dateKey, completedAt, note });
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
    return {
      dailyGoalMinutes: normalizeDailyGoalMinutes(parsed.dailyGoalMinutes),
      sessions,
      totalStudyMinutes: derivedTotal,
      lastActiveDate:
        typeof parsed.lastActiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastActiveDate)
          ? parsed.lastActiveDate
          : todayKey,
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
  input: { durationMinutes: number; note?: string },
  todayKey: string = getDateKey()
): StudyState {
  const duration = Math.max(1, Math.min(600, Math.round(input.durationMinutes)));
  const note = input.note?.trim() ? input.note.trim().slice(0, 120) : undefined;

  const session: StudySession = {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    durationMinutes: duration,
    dateKey: todayKey,
    completedAt: new Date().toISOString(),
    note,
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

export function deleteStudySession(state: StudyState, sessionId: string): StudyState {
  const nextSessions = state.sessions.filter((s) => s.id !== sessionId);
  return {
    ...state,
    sessions: nextSessions,
    totalStudyMinutes: nextSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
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
  const sessionCount = state.sessions.length;
  const totalMinutes = state.totalStudyMinutes;
  const studyStreak = calculateStudyStreak(state.sessions, todayKey);
  const todaySessionsCount = state.sessions.filter((s) => s.dateKey === todayKey).length;
  const todayMinutes = getStudyMinutesForDate(state.sessions, todayKey);
  const dailyGoal = normalizeDailyGoalMinutes(state.dailyGoalMinutes);
  const goalHitToday = dailyGoal > 0 && todayMinutes >= dailyGoal;

  return [
    {
      id: 'study-first-session',
      title: 'First Focus',
      description: 'Log your first completed focus session.',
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
