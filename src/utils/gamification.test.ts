import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  calculateStreak,
  completeHabitWithProof,
  createFullDayHabitTemplates,
  createPreviewResetState,
  createSeedState,
  evaluateAchievements,
  getCompletionStats,
  getCurrentTimeOfDaySection,
  getDailyXpSummary,
  getExpectedProofAction,
  getHabitXp,
  getLevelInfo,
  getProofRules,
  getRankTitle,
  getWeeklyChartData,
  markHabitUnverified,
  normalizeProofVerdict,
  toggleHabitCompletion,
  undoUnverifiedHabit,
  validateNewHabit,
} from './gamification';

const TODAY = '2026-12-20';

test('getLevelInfo computes level, current XP, and progress percentage correctly', () => {
  const lvl1 = getLevelInfo(0);
  assert.equal(lvl1.level, 1);
  assert.equal(lvl1.currentXp, 0);
  assert.equal(lvl1.xpForNextLevel, 200);

  const lvl2 = getLevelInfo(370);
  assert.equal(lvl2.level, 2);
  assert.equal(lvl2.currentXp, 170);
  assert.equal(lvl2.progressPercent, 85);

  const lvl3 = getLevelInfo(400);
  assert.equal(lvl3.level, 3);
  assert.equal(lvl3.currentXp, 0);
});

test('full-day schedule includes 17 uncompleted habits grouped across 4 time sections with exact XP', () => {
  const seed = createSeedState(TODAY);
  assert.equal(seed.totalXp, 0);
  assert.equal(getLevelInfo(seed.totalXp).level, 1);
  assert.equal(seed.totalCheckIns, 0);
  assert.equal(seed.proofs.length, 0);
  assert.equal(seed.strictMode, true);
  assert.equal(seed.habits.length, 17);
  assert.equal(getCompletionStats(seed.habits, TODAY).completedCount, 0);
  assert.equal(getCompletionStats(seed.habits, TODAY).percentage, 0);

  const bySection = {
    morning: seed.habits.filter((h) => h.timeOfDay === 'morning'),
    afternoon: seed.habits.filter((h) => h.timeOfDay === 'afternoon'),
    evening: seed.habits.filter((h) => h.timeOfDay === 'evening'),
    night: seed.habits.filter((h) => h.timeOfDay === 'night'),
  };

  assert.equal(bySection.morning.length, 7);
  assert.equal(bySection.afternoon.length, 4);
  assert.equal(bySection.evening.length, 3);
  assert.equal(bySection.night.length, 3);

  const byId = new Map(seed.habits.map((h) => [h.id, h]));
  assert.equal(getHabitXp(byId.get('morning-make-bed')!), 10);
  assert.equal(getHabitXp(byId.get('morning-breakfast')!), 20);
  assert.equal(getHabitXp(byId.get('morning-plan')!), 15);
  assert.equal(getHabitXp(byId.get('morning-workout')!), 50);
  assert.equal(getHabitXp(byId.get('afternoon-deep-work')!), 50);
  assert.equal(getHabitXp(byId.get('afternoon-lunch')!), 20);
  assert.equal(getHabitXp(byId.get('evening-workout')!), 30);
  assert.equal(byId.get('evening-tidy'), undefined);
  assert.equal(byId.get('evening-family'), undefined);
  assert.equal(getHabitXp(byId.get('night-read')!), 25);
  assert.equal(byId.get('night-no-phone'), undefined);
  assert.equal(getHabitXp(byId.get('night-sleep')!), 40);

  for (const habit of seed.habits) {
    assert.equal(Object.keys(habit.history).length, 0);
    assert.equal(habit.longestStreak, 0);
    assert.ok(habit.expectedAction && habit.expectedAction.length > 10);
  }
});

test('calculateStreak preserves yesterday streak when today is pending and increments when done', () => {
  const history: Record<string, boolean> = {
    [addDays(TODAY, -3)]: true,
    [addDays(TODAY, -2)]: true,
    [addDays(TODAY, -1)]: true,
  };
  assert.equal(calculateStreak(history, TODAY), 3);

  history[TODAY] = true;
  assert.equal(calculateStreak(history, TODAY), 4);

  delete history[addDays(TODAY, -1)];
  assert.equal(calculateStreak(history, TODAY), 1);
});

test('toggleHabitCompletion awards exact custom XP and supports undo', () => {
  const seed = createSeedState(TODAY);
  const first = toggleHabitCompletion(seed, 'evening-workout', TODAY);
  assert.equal(first.completedNow, true);
  assert.equal(first.xpDelta, 30);
  assert.equal(first.nextState.totalXp, 30);

  const second = toggleHabitCompletion(first.nextState, 'night-sleep', TODAY);
  assert.equal(second.completedNow, true);
  assert.equal(second.xpDelta, 40);
  assert.equal(second.nextState.totalXp, 70);

  const undo = toggleHabitCompletion(second.nextState, 'night-sleep', TODAY);
  assert.equal(undo.completedNow, false);
  assert.equal(undo.xpDelta, -40);
  assert.equal(undo.nextState.totalXp, 30);
});

test('completeHabitWithProof blocks RECAPTURE and HABIT_MISMATCH without awarding XP or advancing streak', () => {
  const seed = createSeedState(TODAY);
  const recapture = completeHabitWithProof(
    seed,
    'morning-workout',
    { status: 'RECAPTURE', approved: false, confidence: 88, reason: 'Video too dark to see workout.', bonusXp: 15 },
    { thumbnailDataUrl: 'data:image/jpeg;base64,abc', durationSeconds: 5, source: 'uploaded' },
    TODAY
  );

  assert.equal(recapture.approved, false);
  assert.equal(recapture.totalAwardedXp, 0);
  assert.equal(recapture.nextState.totalXp, 0);
  assert.equal(recapture.nextState.proofs.length, 0);
  assert.equal(recapture.proofRecord, null);

  // Strict guard blocks mismatched HABIT_MISMATCH + approved: true
  const mismatch = completeHabitWithProof(
    seed,
    'morning-workout',
    { status: 'HABIT_MISMATCH', approved: true, confidence: 94, reason: 'Shows drinking water instead of pushups.', bonusXp: 10 },
    { thumbnailDataUrl: 'data:image/jpeg;base64,abc', durationSeconds: 5, source: 'uploaded' },
    TODAY
  );
  assert.equal(mismatch.approved, false);
  assert.equal(mismatch.totalAwardedXp, 0);
  assert.equal(mismatch.nextState.totalXp, 0);
  assert.equal(mismatch.nextState.proofs.length, 0);
  assert.equal(mismatch.nextState.habits.find((h) => h.id === 'morning-workout')?.history[TODAY], undefined);
});

test('normalizeProofVerdict forces safe RECAPTURE and zero bonusXp on invalid statuses', () => {
  const badStatus = normalizeProofVerdict({
    status: 'MAYBE' as unknown as 'APPROVED',
    approved: true,
    confidence: 140,
    bonusXp: 99,
    reason: 'Blurry clip.',
  });
  assert.equal(badStatus.status, 'RECAPTURE');
  assert.equal(badStatus.approved, false);
  assert.equal(badStatus.confidence, 100);
  assert.equal(badStatus.bonusXp, 0);

  const mismatchedFlag = normalizeProofVerdict({
    status: 'APPROVED',
    approved: false,
    confidence: 65,
    bonusXp: 10,
    reason: 'Borderline clip.',
  });
  assert.equal(mismatchedFlag.status, 'RECAPTURE');
  assert.equal(mismatchedFlag.approved, false);
  assert.equal(mismatchedFlag.bonusXp, 0);
});

test('completeHabitWithProof approves proof, awards exact base + bonus XP, triggers level up, and records vault entry', () => {
  const seed = { ...createSeedState(TODAY), totalXp: 185 };
  const approved = completeHabitWithProof(
    seed,
    'morning-breakfast',
    { status: 'APPROVED', approved: true, confidence: 92, reason: 'Clear healthy breakfast plate visible.', bonusXp: 10 },
    { thumbnailDataUrl: 'data:image/jpeg;base64,xyz', durationSeconds: 6, source: 'recorded' },
    TODAY
  );

  assert.equal(approved.approved, true);
  assert.equal(approved.baseXp, 20);
  assert.equal(approved.bonusXp, 10);
  assert.equal(approved.totalAwardedXp, 30);
  assert.equal(approved.nextState.totalXp, 215);
  assert.equal(approved.leveledUp, true);
  assert.equal(approved.newLevel, 2);
  assert.equal(approved.nextState.proofs.length, 1);
  assert.equal(approved.nextState.proofs[0].status, 'APPROVED');
  assert.equal(approved.nextState.proofs[0].habitName, 'Healthy Breakfast');
  assert.equal(approved.nextState.proofs[0].bonusXp, 10);
  const breakfast = approved.nextState.habits.find((h) => h.id === 'morning-breakfast');
  assert.equal(breakfast?.history[TODAY], true);
  assert.equal(calculateStreak(breakfast!.history, TODAY), 1);
});

test('markHabitUnverified is blocked in Strict Mode and grants 0 XP when Strict Mode is OFF', () => {
  const strictSeed = createSeedState(TODAY);
  assert.equal(strictSeed.strictMode, true);
  const blocked = markHabitUnverified(strictSeed, 'night-read', TODAY);
  assert.equal(blocked.habits.find((h) => h.id === 'night-read')?.unverifiedHistory?.[TODAY], undefined);

  const relaxedSeed = { ...strictSeed, strictMode: false };
  const marked = markHabitUnverified(relaxedSeed, 'night-read', TODAY);
  assert.equal(marked.totalXp, 0);
  assert.equal(marked.proofs.length, 0);
  assert.equal(marked.habits.find((h) => h.id === 'night-read')?.unverifiedHistory?.[TODAY], true);
  assert.equal(marked.habits.find((h) => h.id === 'night-read')?.history[TODAY], undefined);

  const undone = undoUnverifiedHabit(marked, 'night-read', TODAY);
  assert.equal(undone.habits.find((h) => h.id === 'night-read')?.unverifiedHistory?.[TODAY], undefined);
});

test('getProofRules and getExpectedProofAction return specific rules for full-day habits', () => {
  assert.ok(getProofRules('Health', 'Wake Up & Make Bed').some((r) => r.toLowerCase().includes('bed')));
  assert.ok(getProofRules('Health', 'Drink Morning Water').some((r) => r.toLowerCase().includes('water')));
  assert.ok(getProofRules('Health', 'Freshen Up & Brush Teeth').some((r) => r.toLowerCase().includes('toothbrush')));
  assert.ok(getProofRules('Fitness', 'Exercise / Gym / Pushups').some((r) => r.toLowerCase().includes('body')));
  assert.ok(getProofRules('Health', 'Healthy Breakfast').some((r) => r.toLowerCase().includes('meal')));
  assert.ok(getProofRules('Study', 'Read a Book / Journal / Review Day').some((r) => r.toLowerCase().includes('book')));
  assert.ok(getProofRules('Health', 'Go to Sleep on Time').every((r) => !r.toLowerCase().includes('phone') && !r.toLowerCase().includes('screen')));
  assert.ok(getProofRules('Custom', 'Tidy Up Room / Desk').some((r) => r.includes('Clearly show the object')));
  assert.ok(getProofRules('Custom', 'Family / Friends Quality Time').some((r) => r.includes('Clearly show the object')));
  assert.ok(getProofRules('Health', 'Put Phone Away (No Screens Before Bed)').some((r) => r.includes('Clearly show the object')));

  assert.ok(
    getExpectedProofAction({ name: 'Drink Afternoon Water', category: 'Health' })
      .toLowerCase()
      .includes('water')
  );
  assert.ok(
    !getExpectedProofAction({ name: 'Go to Sleep on Time', category: 'Health' })
      .toLowerCase()
      .includes('phone')
  );
});

test('getWeeklyChartData returns 7 days ending today with valid percentages', () => {
  const seed = createSeedState(TODAY);
  const completedOne = toggleHabitCompletion(seed, 'morning-water', TODAY).nextState;
  const data = getWeeklyChartData(completedOne.habits, TODAY);
  assert.equal(data.length, 7);
  assert.equal(data[6].dateKey, TODAY);
  assert.equal(data[6].isToday, true);
  assert.equal(data[6].completed, 1);
  assert.equal(data[6].total, 17);
  assert.equal(data[6].percentage, 6);
});

test('validateNewHabit validates name, category, difficulty, and timeOfDay', () => {
  assert.equal(
    validateNewHabit({ name: '   ', category: 'Health', difficulty: 'Easy', emoji: '💧', timeOfDay: 'morning' }),
    'Please enter a habit name.'
  );
  assert.equal(
    validateNewHabit({ name: 'a'.repeat(61), category: 'Health', difficulty: 'Easy', emoji: '💧', timeOfDay: 'night' }),
    'Habit name must be 60 characters or fewer.'
  );
  assert.equal(
    validateNewHabit({
      name: 'Stretch 10 mins',
      category: 'Health',
      difficulty: 'Easy',
      emoji: '🧘',
      timeOfDay: 'evening',
    }),
    null
  );
});

test('createPreviewResetState clears XP, level, streaks, today badges, and proofs while keeping templates', () => {
  const templates = createFullDayHabitTemplates(TODAY);
  const dirty = toggleHabitCompletion(
    { ...createSeedState(TODAY), totalXp: 350, totalCheckIns: 5 },
    'morning-make-bed',
    TODAY
  ).nextState;

  const reset = createPreviewResetState(TODAY, dirty.habits);
  assert.equal(reset.totalXp, 0);
  assert.equal(getLevelInfo(reset.totalXp).level, 1);
  assert.equal(reset.totalCheckIns, 0);
  assert.equal(reset.proofs.length, 0);
  assert.equal(reset.strictMode, true);
  assert.equal(reset.habits.length, templates.length);
  assert.equal(getCompletionStats(reset.habits, TODAY).completedCount, 0);
  assert.equal(getCompletionStats(reset.habits, TODAY).percentage, 0);

  for (const habit of reset.habits) {
    assert.equal(Object.keys(habit.history).length, 0);
    assert.equal(Object.keys(habit.unverifiedHistory ?? {}).length, 0);
    assert.equal(habit.longestStreak, 0);
    assert.equal(calculateStreak(habit.history, TODAY), 0);
  }

  const achievements = evaluateAchievements(reset, TODAY);
  assert.equal(achievements.find((a) => a.id === 'first-checkin')?.unlocked, false);
  assert.equal(achievements.find((a) => a.id === 'perfect-day')?.unlocked, false);

  // Ensure legacy removed presets are stripped while user-created custom habits survive
  const withLegacy = [
    ...templates,
    { ...templates[0], id: 'evening-tidy', name: 'Tidy Up Room / Desk' },
    { ...templates[0], id: 'evening-family', name: 'Family / Friends Quality Time' },
    { ...templates[0], id: 'night-no-phone', name: 'Put Phone Away (No Screens Before Bed)' },
    { ...templates[0], id: 'custom-guitar', name: 'Practice Guitar', category: 'Custom' as const },
  ];
  const migratedReset = createPreviewResetState(TODAY, withLegacy);
  assert.equal(migratedReset.habits.find((h) => h.id === 'evening-tidy'), undefined);
  assert.equal(migratedReset.habits.find((h) => h.id === 'evening-family'), undefined);
  assert.equal(migratedReset.habits.find((h) => h.id === 'night-no-phone'), undefined);
  assert.ok(migratedReset.habits.find((h) => h.id === 'custom-guitar'));
});

test('dashboard helpers return accurate active block, rank title, and XP totals', () => {
  assert.equal(getCurrentTimeOfDaySection(new Date('2026-12-20T07:30:00')), 'morning');
  assert.equal(getCurrentTimeOfDaySection(new Date('2026-12-20T14:00:00')), 'afternoon');
  assert.equal(getCurrentTimeOfDaySection(new Date('2026-12-20T18:30:00')), 'evening');
  assert.equal(getCurrentTimeOfDaySection(new Date('2026-12-20T22:15:00')), 'night');
  assert.equal(getCurrentTimeOfDaySection(new Date('2026-12-20T01:00:00')), 'night');

  assert.equal(getRankTitle(1), 'Day-One Starter');
  assert.equal(getRankTitle(2), 'Momentum Builder');
  assert.equal(getRankTitle(3), 'Habit Architect');
  assert.equal(getRankTitle(5), 'Consistency Pro');
  assert.equal(getRankTitle(8), 'Discipline Legend');

  const seed = createSeedState(TODAY);
  const initialSummary = getDailyXpSummary(seed.habits, TODAY);
  assert.equal(initialSummary.earnedTodayXp, 0);
  assert.equal(initialSummary.remainingTodayXp, 360);
  assert.equal(initialSummary.totalPossibleTodayXp, 360);

  const afterOne = toggleHabitCompletion(seed, 'morning-workout', TODAY).nextState;
  const updatedSummary = getDailyXpSummary(afterOne.habits, TODAY);
  assert.equal(updatedSummary.earnedTodayXp, 50);
  assert.equal(updatedSummary.remainingTodayXp, 310);
});
