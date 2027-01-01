import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createStudySeedState,
  evaluateStudyAchievements,
  logStudySession,
} from './study';
import {
  enqueueStudySyncItem,
  getSyncRetryDelayMs,
  MAX_RETRY_AFTER_MS,
  removeStudySyncItem,
  RETRY_DELAYS_MS,
  shouldRetrySyncStatus,
  upsertStudySessionRecord,
  validateStudySessionPayload,
  type SyncStudySessionPayload,
} from './studySync';

function makePayload(overrides: Partial<SyncStudySessionPayload> = {}): SyncStudySessionPayload {
  return {
    sessionId: 'sess_12345678abcd',
    status: 'interrupted',
    durationMinutes: 0,
    durationSeconds: 18,
    plannedMinutes: 25,
    dateKey: '2026-12-29',
    startedAt: '2026-12-29T10:00:00.000Z',
    completedAt: '2026-12-29T10:00:18.000Z',
    ...overrides,
  };
}

test('validateStudySessionPayload accepts valid completed and interrupted payloads and strips control chars', () => {
  const valid = validateStudySessionPayload(
    makePayload({
      status: 'completed',
      durationMinutes: 25,
      durationSeconds: 1500,
      note: 'Deep\u0007 work\nblock\u007f ',
    })
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.status, 'completed');
    assert.equal(valid.value.note, 'Deep workblock');
    assert.equal(valid.value.durationMinutes, 25);
  }

  const validInterrupted = validateStudySessionPayload(makePayload());
  assert.equal(validInterrupted.ok, true);
});

test('validateStudySessionPayload rejects malformed sessionId, status, durations, and dates', () => {
  assert.equal(validateStudySessionPayload(null).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ sessionId: 'short' })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ sessionId: '../evil_path' })).ok, false);
  assert.equal(
    validateStudySessionPayload({ ...makePayload(), status: 'paused' }).ok,
    false
  );
  assert.equal(validateStudySessionPayload(makePayload({ plannedMinutes: 0 })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ plannedMinutes: 601 })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ durationSeconds: -1 })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ durationMinutes: 601 })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ dateKey: '12/29/2026' })).ok, false);
  assert.equal(validateStudySessionPayload(makePayload({ startedAt: 'not-a-date' })).ok, false);
});

test('upsertStudySessionRecord enforces idempotency and monotonic status precedence', () => {
  const interrupted = makePayload({ status: 'interrupted', durationMinutes: 1, durationSeconds: 70 });

  // 1. Create
  const created = upsertStudySessionRecord([], interrupted);
  assert.equal(created.outcome, 'created');
  assert.equal(created.duplicate, false);
  assert.equal(created.records.length, 1);

  // 2. Same status duplicate
  const dup = upsertStudySessionRecord(created.records, interrupted);
  assert.equal(dup.outcome, 'duplicate');
  assert.equal(dup.duplicate, true);
  assert.equal(dup.records.length, 1);

  // 3. Upgrade interrupted -> completed
  const completed = makePayload({ status: 'completed', durationMinutes: 25, durationSeconds: 1500 });
  const upgraded = upsertStudySessionRecord(dup.records, completed);
  assert.equal(upgraded.outcome, 'upgraded');
  assert.equal(upgraded.duplicate, false);
  assert.equal(upgraded.records.length, 1);
  assert.equal(upgraded.record.status, 'completed');
  assert.equal(upgraded.record.durationSeconds, 1500);

  // 4. Refuse downgrade completed -> interrupted
  const refused = upsertStudySessionRecord(upgraded.records, interrupted);
  assert.equal(refused.outcome, 'already_completed');
  assert.equal(refused.duplicate, true);
  assert.equal(refused.records.length, 1);
  assert.equal(refused.record.status, 'completed');
  assert.equal(refused.record.durationSeconds, 1500);
});

test('shouldRetrySyncStatus retries transient errors and drops permanent 4xx errors', () => {
  assert.equal(shouldRetrySyncStatus(null), true);
  assert.equal(shouldRetrySyncStatus(408), true);
  assert.equal(shouldRetrySyncStatus(429), true);
  assert.equal(shouldRetrySyncStatus(500), true);
  assert.equal(shouldRetrySyncStatus(503), true);

  assert.equal(shouldRetrySyncStatus(400), false);
  assert.equal(shouldRetrySyncStatus(404), false);
  assert.equal(shouldRetrySyncStatus(413), false);
  assert.equal(shouldRetrySyncStatus(422), false);
});

test('getSyncRetryDelayMs uses exponential backoff and caps Retry-After', () => {
  assert.equal(getSyncRetryDelayMs(0), RETRY_DELAYS_MS[0]);
  assert.equal(getSyncRetryDelayMs(1), RETRY_DELAYS_MS[1]);
  assert.equal(getSyncRetryDelayMs(2), RETRY_DELAYS_MS[2]);
  assert.equal(getSyncRetryDelayMs(3), RETRY_DELAYS_MS[3]);
  assert.equal(getSyncRetryDelayMs(10), RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);

  assert.equal(getSyncRetryDelayMs(0, '5'), 5000);
  assert.equal(getSyncRetryDelayMs(0, '999'), MAX_RETRY_AFTER_MS);
  assert.equal(getSyncRetryDelayMs(1, 'invalid'), RETRY_DELAYS_MS[1]);
});

test('enqueueStudySyncItem never downgrades queued completed session and removeStudySyncItem clears it', () => {
  const completed = makePayload({ status: 'completed', durationMinutes: 25, durationSeconds: 1500 });
  const interrupted = makePayload({ status: 'interrupted', durationMinutes: 0, durationSeconds: 10 });

  const q1 = enqueueStudySyncItem([], completed, 1000);
  assert.equal(q1.length, 1);
  assert.equal(q1[0].payload.status, 'completed');

  const q2 = enqueueStudySyncItem(q1, interrupted, 2000);
  assert.equal(q2.length, 1);
  assert.equal(q2[0].payload.status, 'completed');

  const q3 = enqueueStudySyncItem([], interrupted, 1000);
  const q4 = enqueueStudySyncItem(q3, completed, 2000);
  assert.equal(q4.length, 1);
  assert.equal(q4[0].payload.status, 'completed');

  const cleared = removeStudySyncItem(q4, completed.sessionId);
  assert.equal(cleared.length, 0);
});

test('logStudySession is idempotent by sessionId and sub-minute interrupted does not inflate stats or achievements', () => {
  const today = '2026-12-29';
  let state = createStudySeedState(today);

  state = logStudySession(
    state,
    {
      sessionId: 'sess_subminute01',
      status: 'interrupted',
      durationMinutes: 0,
      durationSeconds: 14,
      plannedMinutes: 25,
    },
    today
  );
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].status, 'interrupted');
  assert.equal(state.sessions[0].durationSeconds, 14);
  assert.equal(state.totalStudyMinutes, 0);

  const achievementsAfterSubMin = evaluateStudyAchievements(state, today);
  assert.equal(
    achievementsAfterSubMin.find((a) => a.id === 'study-first-session')?.unlocked,
    false
  );

  // Upgrade same sessionId to completed -> still 1 record, now unlocks First Focus
  state = logStudySession(
    state,
    {
      sessionId: 'sess_subminute01',
      status: 'completed',
      durationMinutes: 25,
      durationSeconds: 1500,
      plannedMinutes: 25,
    },
    today
  );
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].status, 'completed');
  assert.equal(state.totalStudyMinutes, 25);

  const achievementsAfterComplete = evaluateStudyAchievements(state, today);
  assert.equal(
    achievementsAfterComplete.find((a) => a.id === 'study-first-session')?.unlocked,
    true
  );

  // Attempt downgrade back to interrupted -> preserved as completed
  state = logStudySession(
    state,
    {
      sessionId: 'sess_subminute01',
      status: 'interrupted',
      durationMinutes: 0,
      durationSeconds: 5,
      plannedMinutes: 25,
    },
    today
  );
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].status, 'completed');
  assert.equal(state.totalStudyMinutes, 25);
});
