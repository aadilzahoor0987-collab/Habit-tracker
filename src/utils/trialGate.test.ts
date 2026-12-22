import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState, addDays } from './gamification';
import {
  DEFAULT_DAILY_AI_PROOF_LIMIT,
  REQUIRED_ADS_PER_DAY,
  canRunAiProofVerification,
  consumeAiProofQuota,
  getAiProofQuota,
  getTrialDayNumber,
  getTrialGateStatus,
  resetAiProofQuotaToday,
  resetTrialToDayOne,
  simulateDaySix,
  simulateQuotaReached,
  unlockDayAfterAds,
} from './trialGate';

const TODAY = '2026-12-20';

test('days 1 through 5 from trialStartDate remain completely unlocked', () => {
  for (let offset = 0; offset < 5; offset += 1) {
    const dayKey = addDays(TODAY, offset);
    const state = createSeedState(TODAY);
    const status = getTrialGateStatus(state, dayKey);
    assert.equal(status.trialDay, offset + 1);
    assert.equal(status.isInFreeTrial, true);
    assert.equal(status.isDayUnlocked, true);
    assert.equal(status.requiresAdGate, false);
    assert.equal(status.freeDaysRemaining, 5 - offset);
  }
});

test('day 6 locks habits until unlockedDays contains today', () => {
  const seed = createSeedState(TODAY);
  const day6 = addDays(TODAY, 5);
  assert.equal(getTrialDayNumber(seed.trialStartDate, day6), 6);

  const lockedStatus = getTrialGateStatus(seed, day6);
  assert.equal(lockedStatus.trialDay, 6);
  assert.equal(lockedStatus.isInFreeTrial, false);
  assert.equal(lockedStatus.isDayUnlocked, false);
  assert.equal(lockedStatus.requiresAdGate, true);
  assert.equal(lockedStatus.freeDaysRemaining, 0);

  const gateCheck = canRunAiProofVerification(seed, day6);
  assert.equal(gateCheck.allowed, false);
  assert.equal(gateCheck.reason, 'ad_gate_locked');
});

test('unlockDayAfterAds strictly requires both ads before unlocking Day 6', () => {
  const seed = simulateDaySix(createSeedState(TODAY), TODAY);
  assert.equal(getTrialGateStatus(seed, TODAY).trialDay, 6);
  assert.equal(getTrialGateStatus(seed, TODAY).requiresAdGate, true);

  // 0 or 1 ad must NOT unlock Day 6
  const zeroAds = unlockDayAfterAds(seed, 0, TODAY);
  assert.equal(zeroAds.unlocked, false);
  assert.equal(getTrialGateStatus(zeroAds.nextState, TODAY).requiresAdGate, true);

  const oneAd = unlockDayAfterAds(seed, 1, TODAY);
  assert.equal(oneAd.unlocked, false);
  assert.equal(getTrialGateStatus(oneAd.nextState, TODAY).requiresAdGate, true);
  assert.equal(oneAd.nextState.unlockedDays.includes(TODAY), false);

  // 2 ads unlock Day 6 and persist in unlockedDays
  const twoAds = unlockDayAfterAds(seed, REQUIRED_ADS_PER_DAY, TODAY);
  assert.equal(twoAds.unlocked, true);
  assert.equal(twoAds.nextState.unlockedDays.includes(TODAY), true);
  const statusAfter = getTrialGateStatus(twoAds.nextState, TODAY);
  assert.equal(statusAfter.isDayUnlocked, true);
  assert.equal(statusAfter.requiresAdGate, false);
  assert.equal(statusAfter.unlockedToday, true);

  // Next day (Day 7) requires unlocking again because unlockedDays is per-day
  const day7 = addDays(TODAY, 1);
  assert.equal(getTrialGateStatus(twoAds.nextState, day7).trialDay, 7);
  assert.equal(getTrialGateStatus(twoAds.nextState, day7).requiresAdGate, true);
});

test('resetTrialToDayOne restores Day 1 unlocked state', () => {
  const day6 = simulateDaySix(createSeedState(TODAY), TODAY);
  const unlocked = unlockDayAfterAds(day6, 2, TODAY).nextState;
  const reset = resetTrialToDayOne(unlocked, TODAY);

  assert.equal(reset.trialStartDate, TODAY);
  assert.equal(reset.unlockedDays.includes(TODAY), false);
  const status = getTrialGateStatus(reset, TODAY);
  assert.equal(status.trialDay, 1);
  assert.equal(status.isInFreeTrial, true);
  assert.equal(status.isDayUnlocked, true);
  assert.equal(status.requiresAdGate, false);
});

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
