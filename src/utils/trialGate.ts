import type { AppState } from '../types';

export const FREE_TRIAL_DAYS = 5;
export const REQUIRED_ADS_PER_DAY = 2;
export const DEFAULT_DAILY_AI_PROOF_LIMIT = 5;

function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseLocalDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns the whole calendar-day difference (end - start) in local time,
 * using UTC midnights so DST transitions never shift Day 5 -> Day 6 early.
 */
export function getCalendarDaysBetween(startDateKey: string, endDateKey: string): number {
  const [sy, sm, sd] = startDateKey.split('-').map(Number);
  const [ey, em, ed] = endDateKey.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
}

/** Day 1 = trial start date, Day 5 = last free day, Day 6+ = ad-gated unless unlocked. */
export function getTrialDayNumber(trialStartDate: string, todayKey: string): number {
  const diff = getCalendarDaysBetween(trialStartDate, todayKey);
  return Math.max(1, diff + 1);
}

export interface TrialGateStatus {
  trialDay: number;
  isInFreeTrial: boolean;
  isDayUnlocked: boolean;
  requiresAdGate: boolean;
  freeDaysRemaining: number;
  unlockedToday: boolean;
}

export function getTrialGateStatus(
  state: Pick<AppState, 'trialStartDate' | 'unlockedDays'>,
  todayKey: string
): TrialGateStatus {
  const trialDay = getTrialDayNumber(state.trialStartDate || todayKey, todayKey);
  const isInFreeTrial = trialDay <= FREE_TRIAL_DAYS;
  const unlockedToday = Array.isArray(state.unlockedDays) && state.unlockedDays.includes(todayKey);
  const isDayUnlocked = isInFreeTrial || unlockedToday;
  const freeDaysRemaining = isInFreeTrial ? FREE_TRIAL_DAYS - trialDay + 1 : 0;

  return {
    trialDay,
    isInFreeTrial,
    isDayUnlocked,
    requiresAdGate: !isDayUnlocked,
    freeDaysRemaining,
    unlockedToday,
  };
}

/**
 * Unlocks the current day ONLY when the user has completed all required ads.
 * Refuses to unlock if adsCompleted < REQUIRED_ADS_PER_DAY.
 */
export function unlockDayAfterAds(
  state: AppState,
  adsCompleted: number,
  todayKey: string
): { nextState: AppState; unlocked: boolean } {
  if (adsCompleted < REQUIRED_ADS_PER_DAY) {
    return { nextState: state, unlocked: false };
  }
  const existing = Array.isArray(state.unlockedDays) ? state.unlockedDays : [];
  if (existing.includes(todayKey)) {
    return { nextState: state, unlocked: true };
  }
  return {
    unlocked: true,
    nextState: {
      ...state,
      unlockedDays: [...existing, todayKey].slice(-60),
    },
  };
}

/** Preview/developer helper: shifts trialStartDate back 5 days so today is Day 6 (locked). */
export function simulateDaySix(state: AppState, todayKey: string): AppState {
  const daySixStart = shiftDateKey(todayKey, -(FREE_TRIAL_DAYS));
  const unlockedWithoutToday = (state.unlockedDays ?? []).filter((d) => d !== todayKey);
  return {
    ...state,
    trialStartDate: daySixStart,
    unlockedDays: unlockedWithoutToday,
  };
}

/** Preview/developer helper: resets trialStartDate back to today (Day 1 of 5 free days). */
export function resetTrialToDayOne(state: AppState, todayKey: string): AppState {
  const unlockedWithoutToday = (state.unlockedDays ?? []).filter((d) => d !== todayKey);
  return {
    ...state,
    trialStartDate: todayKey,
    unlockedDays: unlockedWithoutToday,
  };
}

export interface AiProofQuota {
  used: number;
  limit: number;
  remaining: number;
  limitReached: boolean;
}

export function getAiProofQuota(
  state: Pick<AppState, 'dailyAiProofLimit' | 'aiProofUsage'>,
  todayKey: string
): AiProofQuota {
  const limit =
    typeof state.dailyAiProofLimit === 'number' &&
    Number.isFinite(state.dailyAiProofLimit) &&
    state.dailyAiProofLimit >= 0
      ? Math.floor(state.dailyAiProofLimit)
      : DEFAULT_DAILY_AI_PROOF_LIMIT;
  const rawUsed = state.aiProofUsage?.[todayKey];
  const used = typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed > 0 ? Math.floor(rawUsed) : 0;
  const remaining = Math.max(0, limit - used);
  return {
    used,
    limit,
    remaining,
    limitReached: used >= limit,
  };
}

/** Records 1 AI proof verification call against today's budget guardrail. */
export function consumeAiProofQuota(state: AppState, todayKey: string): AppState {
  const current = state.aiProofUsage?.[todayKey] ?? 0;
  return {
    ...state,
    aiProofUsage: {
      ...(state.aiProofUsage ?? {}),
      [todayKey]: Math.max(0, Math.floor(current)) + 1,
    },
  };
}

/** Both Day 6+ unlock AND remaining daily AI proof quota are required to call Gemini proof verification. */
export function canRunAiProofVerification(
  state: Pick<AppState, 'trialStartDate' | 'unlockedDays' | 'dailyAiProofLimit' | 'aiProofUsage'>,
  todayKey: string
): { allowed: boolean; reason: 'ok' | 'ad_gate_locked' | 'daily_limit_reached' } {
  const gate = getTrialGateStatus(state, todayKey);
  if (gate.requiresAdGate) {
    return { allowed: false, reason: 'ad_gate_locked' };
  }
  const quota = getAiProofQuota(state, todayKey);
  if (quota.limitReached) {
    return { allowed: false, reason: 'daily_limit_reached' };
  }
  return { allowed: true, reason: 'ok' };
}

/** Preview/developer helper: sets today's AI proof usage to the limit to test the guardrail UX. */
export function simulateQuotaReached(state: AppState, todayKey: string): AppState {
  const { limit } = getAiProofQuota(state, todayKey);
  return {
    ...state,
    aiProofUsage: {
      ...(state.aiProofUsage ?? {}),
      [todayKey]: limit,
    },
  };
}

/** Preview/developer helper: resets today's AI proof counter back to 0. */
export function resetAiProofQuotaToday(state: AppState, todayKey: string): AppState {
  const nextUsage = { ...(state.aiProofUsage ?? {}) };
  delete nextUsage[todayKey];
  return {
    ...state,
    aiProofUsage: nextUsage,
  };
}
