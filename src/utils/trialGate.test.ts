import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState, addDays } from './gamification';
import {
  DEFAULT_DAILY_AI_PROOF_LIMIT,
  canRunAiProofVerification,
  consumeAiProofQuota,
  getAiProofQuota,
  resetAiProofQuotaToday,
  simulateQuotaReached,
} from './trialGate';

const TODAY = '2026-12-20';

test('dailyAiProofLimit defaults to 5/day and enforces AI proof cost guardrail', () => {
  let state = createSeedState(TODAY);
  assert.equal(state.dailyAiProofLimit, DEFAULT_DAILY_AI_PROOF_LIMIT);
  assert.equal(state.dailyAiProofLimit, 5);

  let quota = getAiProofQuota(state, TODAY);
  assert.equal(quota.used, 0);
  assert.equal(quota.limit, 5);
  assert.equal(quota.remaining, 5);
  assert.equal(quota.limitReached, false);
  assert.equal(canRunAiProofVerification(state, TODAY).allowed, true);

  for (let i = 0; i < 4; i += 1) {
    state = consumeAiProofQuota(state, TODAY);
  }
  quota = getAiProofQuota(state, TODAY);
  assert.equal(quota.used, 4);
  assert.equal(quota.remaining, 1);
  assert.equal(quota.limitReached, false);
  assert.equal(canRunAiProofVerification(state, TODAY).allowed, true);

  // 5th AI verification hits daily cap
  state = consumeAiProofQuota(state, TODAY);
  quota = getAiProofQuota(state, TODAY);
  assert.equal(quota.used, 5);
  assert.equal(quota.remaining, 0);
  assert.equal(quota.limitReached, true);

  const check = canRunAiProofVerification(state, TODAY);
  assert.equal(check.allowed, false);
  assert.equal(check.reason, 'daily_limit_reached');

  // Next calendar day starts with fresh 0/5 quota
  const tomorrow = addDays(TODAY, 1);
  const tomorrowQuota = getAiProofQuota(state, tomorrow);
  assert.equal(tomorrowQuota.used, 0);
  assert.equal(tomorrowQuota.remaining, 5);
  assert.equal(tomorrowQuota.limitReached, false);
});

test('simulateQuotaReached and resetAiProofQuotaToday toggle quota cleanly for preview testing', () => {
  const seed = createSeedState(TODAY);
  const maxed = simulateQuotaReached(seed, TODAY);
  assert.equal(getAiProofQuota(maxed, TODAY).used, 5);
  assert.equal(getAiProofQuota(maxed, TODAY).limitReached, true);

  const cleared = resetAiProofQuotaToday(maxed, TODAY);
  assert.equal(getAiProofQuota(cleared, TODAY).used, 0);
  assert.equal(getAiProofQuota(cleared, TODAY).remaining, 5);
  assert.equal(getAiProofQuota(cleared, TODAY).limitReached, false);
});
