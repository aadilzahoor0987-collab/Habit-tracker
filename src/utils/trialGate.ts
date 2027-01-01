import type { AppState } from '../types';

export const DEFAULT_DAILY_AI_PROOF_LIMIT = 5;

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

/** Checks remaining daily AI proof quota before calling Gemini proof verification. */
export function canRunAiProofVerification(
  state: Pick<AppState, 'dailyAiProofLimit' | 'aiProofUsage'>,
  todayKey: string
): { allowed: boolean; reason: 'ok' | 'daily_limit_reached' } {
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
