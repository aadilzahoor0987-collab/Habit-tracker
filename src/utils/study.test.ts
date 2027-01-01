import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from './gamification';
import {
  calculateStudyStreak,
  createStudySeedState,
  DEFAULT_STUDY_DAILY_GOAL_MINUTES,
  deleteStudySession,
  evaluateStudyAchievements,
  formatStudyDuration,
  getStudyMinutesForDate,
  getUpcomingStudyBlock,
  getWeeklyStudyChartData,
  logStudySession,
  updateStudyDailyGoal,
  updateStudyScreenTime,
} from './study';

const TODAY = '2026-12-24';

test('study seed state starts isolated with zero minutes, sessions, and no subjects', () => {
  const seed = createStudySeedState(TODAY);
  assert.equal(seed.dailyGoalMinutes, DEFAULT_STUDY_DAILY_GOAL_MINUTES);
  assert.equal(seed.totalStudyMinutes, 0);
  assert.equal(seed.sessions.length, 0);
  assert.equal('subjects' in seed, false);
  assert.equal(calculateStudyStreak(seed.sessions, TODAY), 0);
  const milestones = evaluateStudyAchievements(seed, TODAY);
  assert.equal(milestones.length, 8);
  assert.equal(milestones.filter((m) => m.unlocked).length, 0);
});

test('logging and deleting focus sessions updates totalStudyMinutes, streak, and milestones without subjects', () => {
  let state = createStudySeedState(TODAY);

  state = logStudySession(state, { durationMinutes: 35, note: 'Chapter 3' }, TODAY);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.totalStudyMinutes, 35);
  assert.equal(getStudyMinutesForDate(state.sessions, TODAY), 35);
  assert.equal(calculateStudyStreak(state.sessions, TODAY), 1);

  let milestones = evaluateStudyAchievements(state, TODAY);
  assert.equal(milestones.find((m) => m.id === 'study-first-session')?.unlocked, true);
  assert.equal(milestones.find((m) => m.id === 'study-30-min')?.unlocked, true);
  assert.equal(milestones.find((m) => m.id === 'study-double-session')?.unlocked, false);

  state = logStudySession(state, { durationMinutes: 25 }, TODAY);
  assert.equal(state.totalStudyMinutes, 60);

  milestones = evaluateStudyAchievements(state, TODAY);
  assert.equal(milestones.find((m) => m.id === 'study-double-session')?.unlocked, true);
  assert.equal(milestones.find((m) => m.id === 'study-daily-goal')?.unlocked, true);

  const removed = deleteStudySession(state, state.sessions[0].id);
  assert.equal(removed.sessions.length, 1);
  assert.equal(removed.totalStudyMinutes, 35);
});

test('calculateStudyStreak counts consecutive focus days including pending today', () => {
  let state = createStudySeedState(TODAY);
  state = logStudySession(state, { durationMinutes: 25 }, addDays(TODAY, -3));
  state = logStudySession(state, { durationMinutes: 25 }, addDays(TODAY, -2));
  state = logStudySession(state, { durationMinutes: 25 }, addDays(TODAY, -1));
  assert.equal(calculateStudyStreak(state.sessions, TODAY), 3);

  state = logStudySession(state, { durationMinutes: 25 }, TODAY);
  assert.equal(calculateStudyStreak(state.sessions, TODAY), 4);
});

test('weekly chart data and duration formatting work cleanly without subjects', () => {
  let state = createStudySeedState(TODAY);
  state = logStudySession(state, { durationMinutes: 45 }, TODAY);

  const chart = getWeeklyStudyChartData(state.sessions, state.dailyGoalMinutes, TODAY);
  assert.equal(chart.length, 7);
  assert.equal(chart[6].minutes, 45);
  assert.equal(chart[6].goalMinutes, DEFAULT_STUDY_DAILY_GOAL_MINUTES);
  assert.equal(chart[6].percentage, 75);
  assert.equal(chart[6].isToday, true);

  assert.equal(formatStudyDuration(0), '0m');
  assert.equal(formatStudyDuration(45), '45m');
  assert.equal(formatStudyDuration(60), '1h');
  assert.equal(formatStudyDuration(95), '1h 35m');
});

test('upcoming study block, daily goal, and screen-time helpers work accurately', () => {
  const beforeAfternoon = new Date(2026, 11, 24, 11, 0, 0);
  const afternoon = getUpcomingStudyBlock(beforeAfternoon);
  assert.equal(afternoon.label, 'Afternoon Study');
  assert.equal(afternoon.timeRange, '02:00 PM - 04:00 PM');
  assert.equal(afternoon.startsInLabel, 'Starts in 3h');
  assert.equal(afternoon.isActiveNow, false);

  const duringAfternoon = new Date(2026, 11, 24, 15, 0, 0);
  const active = getUpcomingStudyBlock(duringAfternoon);
  assert.equal(active.isActiveNow, true);
  assert.equal(active.startsInLabel, 'In progress');

  let state = createStudySeedState(TODAY);
  state = updateStudyDailyGoal(state, 120);
  assert.equal(state.dailyGoalMinutes, 120);
  state = updateStudyScreenTime(state, TODAY, 83);
  assert.equal(state.screenTimeByDate?.[TODAY], 83);
});
