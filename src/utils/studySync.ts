export type SyncStudySessionStatus = 'completed' | 'interrupted';

export interface SyncStudySessionPayload {
  sessionId: string;
  status: SyncStudySessionStatus;
  durationMinutes: number;
  durationSeconds: number;
  plannedMinutes: number;
  dateKey: string;
  startedAt: string;
  completedAt: string;
  note?: string;
}

export type UpsertOutcome = 'created' | 'upgraded' | 'duplicate' | 'already_completed';

export interface UpsertResult {
  records: SyncStudySessionPayload[];
  record: SyncStudySessionPayload;
  duplicate: boolean;
  outcome: UpsertOutcome;
}

export const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;
export const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_SYNC_RETRIES = 4;
export const RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;
export const MAX_RETRY_AFTER_MS = 60_000;
export const MAX_SYNC_SESSIONS = 500;

function stripControlChars(raw: string): string {
  // Remove ASCII control characters (except standard printable text)
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out;
}

function sanitizeNote(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = stripControlChars(raw).trim().slice(0, 120);
  return cleaned.length > 0 ? cleaned : undefined;
}

function isValidIsoDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length < 10 || raw.length > 40) return false;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed);
}

/**
 * Strictly validates an untrusted study session payload before persisting or syncing.
 */
export function validateStudySessionPayload(
  raw: unknown
): { ok: true; value: SyncStudySessionPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid session payload.' };
  }
  const obj = raw as Record<string, unknown>;
  const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId.trim() : '';
  if (!SESSION_ID_REGEX.test(sessionId)) {
    return { ok: false, error: 'Invalid sessionId format.' };
  }

  const status: SyncStudySessionStatus | null =
    obj.status === 'completed' || obj.status === 'interrupted' ? obj.status : null;
  if (!status) {
    return { ok: false, error: 'Invalid status. Expected "completed" or "interrupted".' };
  }

  const plannedMinutes =
    typeof obj.plannedMinutes === 'number' && Number.isFinite(obj.plannedMinutes)
      ? Math.round(obj.plannedMinutes)
      : NaN;
  if (!Number.isFinite(plannedMinutes) || plannedMinutes < 1 || plannedMinutes > 600) {
    return { ok: false, error: 'Invalid plannedMinutes.' };
  }

  const durationSeconds =
    typeof obj.durationSeconds === 'number' && Number.isFinite(obj.durationSeconds)
      ? Math.round(obj.durationSeconds)
      : NaN;
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 36_000) {
    return { ok: false, error: 'Invalid durationSeconds.' };
  }

  const durationMinutes =
    typeof obj.durationMinutes === 'number' && Number.isFinite(obj.durationMinutes)
      ? Math.round(obj.durationMinutes)
      : NaN;
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0 || durationMinutes > 600) {
    return { ok: false, error: 'Invalid durationMinutes.' };
  }

  const dateKey = typeof obj.dateKey === 'string' ? obj.dateKey.trim() : '';
  if (!DATE_KEY_REGEX.test(dateKey)) {
    return { ok: false, error: 'Invalid dateKey format.' };
  }

  if (!isValidIsoDate(obj.startedAt) || !isValidIsoDate(obj.completedAt)) {
    return { ok: false, error: 'Invalid timestamp format.' };
  }

  const note = sanitizeNote(obj.note);

  return {
    ok: true,
    value: {
      sessionId,
      status,
      durationMinutes,
      durationSeconds,
      plannedMinutes,
      dateKey,
      startedAt: new Date(Date.parse(obj.startedAt)).toISOString(),
      completedAt: new Date(Date.parse(obj.completedAt)).toISOString(),
      ...(note ? { note } : {}),
    },
  };
}

/**
 * Idempotent upsert keyed by sessionId with monotonic status precedence:
 * - New sessionId -> created
 * - Existing 'interrupted' + incoming 'completed' -> upgraded to 'completed'
 * - Existing 'completed' + incoming 'interrupted' -> preserved (never downgraded)
 * - Same status -> deduplicated cleanly (no duplicate row created)
 */
export function upsertStudySessionRecord(
  existingList: SyncStudySessionPayload[],
  incoming: SyncStudySessionPayload
): UpsertResult {
  const index = existingList.findIndex((item) => item.sessionId === incoming.sessionId);

  if (index === -1) {
    const records = [incoming, ...existingList].slice(0, MAX_SYNC_SESSIONS);
    return { records, record: incoming, duplicate: false, outcome: 'created' };
  }

  const existing = existingList[index];

  if (existing.status === 'completed' && incoming.status === 'interrupted') {
    return { records: existingList, record: existing, duplicate: true, outcome: 'already_completed' };
  }

  if (existing.status === 'interrupted' && incoming.status === 'completed') {
    const updated: SyncStudySessionPayload = {
      ...existing,
      ...incoming,
      durationSeconds: Math.max(existing.durationSeconds, incoming.durationSeconds),
      durationMinutes: Math.max(existing.durationMinutes, incoming.durationMinutes),
    };
    const records = [...existingList];
    records[index] = updated;
    return { records, record: updated, duplicate: false, outcome: 'upgraded' };
  }

  // Same status — treat strictly as an idempotent duplicate without growing storage
  return { records: existingList, record: existing, duplicate: true, outcome: 'duplicate' };
}

/**
 * Retry classification for failed backend sync requests.
 * Retries transient errors (network, 408, 429, 5xx); drops permanent client errors (400/404/413/422).
 */
export function shouldRetrySyncStatus(statusCode: number | null): boolean {
  if (statusCode === null) return true; // network / timeout error
  if (statusCode === 408 || statusCode === 429) return true;
  return statusCode >= 500 && statusCode <= 599;
}

export function getSyncRetryDelayMs(
  attempt: number,
  retryAfterHeader?: string | null
): number {
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader.trim());
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(MAX_RETRY_AFTER_MS, Math.round(seconds * 1000));
    }
  }
  const idx = Math.max(0, Math.min(RETRY_DELAYS_MS.length - 1, attempt));
  return RETRY_DELAYS_MS[idx];
}

export interface StudySyncQueueItem {
  payload: SyncStudySessionPayload;
  attempts: number;
  nextRetryAt: number;
}

export function enqueueStudySyncItem(
  queue: StudySyncQueueItem[],
  payload: SyncStudySessionPayload,
  nowMs: number = Date.now()
): StudySyncQueueItem[] {
  const existingIdx = queue.findIndex((item) => item.payload.sessionId === payload.sessionId);
  if (existingIdx !== -1) {
    const existing = queue[existingIdx];
    // Never downgrade a queued completed session to interrupted
    if (existing.payload.status === 'completed' && payload.status === 'interrupted') {
      return queue;
    }
    const next = [...queue];
    next[existingIdx] = {
      payload,
      attempts: 0,
      nextRetryAt: nowMs,
    };
    return next;
  }
  return [{ payload, attempts: 0, nextRetryAt: nowMs }, ...queue].slice(0, 50);
}

export function removeStudySyncItem(
  queue: StudySyncQueueItem[],
  sessionId: string
): StudySyncQueueItem[] {
  return queue.filter((item) => item.payload.sessionId !== sessionId);
}
