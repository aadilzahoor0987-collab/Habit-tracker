export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export interface RateLimiter {
  check: (key: string, nowMs?: number) => RateLimitDecision;
  size: () => number;
}

/**
 * Lightweight in-memory sliding-window rate limiter per client key (IP).
 * Prunes expired buckets opportunistically to keep memory bounded.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}): RateLimiter {
  const { windowMs, maxRequests, maxBuckets = 2000 } = options;
  const buckets = new Map<string, number[]>();

  const prune = (nowMs: number) => {
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of buckets.entries()) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, kept);
      }
    }
    if (buckets.size > maxBuckets) {
      const overflow = buckets.size - maxBuckets;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  };

  return {
    check(rawKey: string, nowMs: number = Date.now()): RateLimitDecision {
      if (buckets.size > Math.floor(maxBuckets * 0.8)) {
        prune(nowMs);
      }
      const key = rawKey.trim().slice(0, 128) || 'unknown';
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((t) => t > cutoff);

      if (existing.length >= maxRequests) {
        buckets.set(key, existing);
        const oldest = existing[0] ?? nowMs;
        const retryAfterMs = Math.max(1000, oldest + windowMs - nowMs);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
          remaining: 0,
        };
      }

      existing.push(nowMs);
      buckets.set(key, existing);
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remaining: Math.max(0, maxRequests - existing.length),
      };
    },
    size: () => buckets.size,
  };
}

export const ALLOWED_HABIT_CATEGORIES = new Set([
  'Study',
  'Fitness',
  'Coding',
  'Health',
  'Custom',
]);

export const ALLOWED_HABIT_DIFFICULTIES = new Set(['Easy', 'Medium', 'Hard']);

export const ALLOWED_TIME_OF_DAY = new Set(['morning', 'afternoon', 'evening', 'night']);

export const MAX_FRAMES_PER_REQUEST = 6;
export const MAX_SINGLE_FRAME_BYTES = 600 * 1024; // 600 KB decoded per keyframe
export const MAX_TOTAL_FRAMES_BYTES = 2.8 * 1024 * 1024; // 2.8 MB decoded total
export const MAX_FRAME_DATA_URL_LENGTH = Math.ceil((MAX_SINGLE_FRAME_BYTES * 4) / 3) + 64;

const ALLOWED_FRAME_MIME_PREFIXES: Array<{ prefix: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> = [
  { prefix: 'data:image/jpeg;base64,', mimeType: 'image/jpeg' },
  { prefix: 'data:image/jpg;base64,', mimeType: 'image/jpeg' },
  { prefix: 'data:image/png;base64,', mimeType: 'image/png' },
  { prefix: 'data:image/webp;base64,', mimeType: 'image/webp' },
];

const BASE64_BODY_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/** Removes ASCII control characters and collapses extraneous whitespace. */
export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += value[i];
    } else if (code === 9 || code === 10 || code === 13) {
      cleaned += ' ';
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeCategory(value: unknown): string {
  const cleaned = sanitizeText(value, 24);
  return ALLOWED_HABIT_CATEGORIES.has(cleaned) ? cleaned : 'Custom';
}

export function sanitizeDifficulty(value: unknown): string {
  const cleaned = sanitizeText(value, 16);
  return ALLOWED_HABIT_DIFFICULTIES.has(cleaned) ? cleaned : 'Medium';
}

export function sanitizeTimeOfDay(value: unknown): string {
  const cleaned = sanitizeText(value, 16).toLowerCase();
  return ALLOWED_TIME_OF_DAY.has(cleaned) ? cleaned : '';
}

export function estimateBase64Bytes(base64: string): number {
  const len = base64.length;
  if (len === 0) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((len * 3) / 4) - padding);
}

export interface ValidatedFrame {
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
  byteLength: number;
}

export interface FrameValidationResult {
  frames: ValidatedFrame[];
  rejectedCount: number;
  error?: string;
}

/**
 * Validates keyframe data URLs with cheap prefix/length guards before base64 checks,
 * enforcing strict MIME allowlists and per-frame + total decoded byte caps.
 */
export function validateProofFrames(rawFrames: unknown): FrameValidationResult {
  if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
    return {
      frames: [],
      rejectedCount: 0,
      error: 'No video frames were provided. Please upload or record a clearer video.',
    };
  }

  const frames: ValidatedFrame[] = [];
  let totalBytes = 0;
  let rejectedCount = 0;

  for (const item of rawFrames.slice(0, MAX_FRAMES_PER_REQUEST)) {
    if (typeof item !== 'string') {
      rejectedCount += 1;
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_FRAME_DATA_URL_LENGTH) {
      rejectedCount += 1;
      continue;
    }

    const matched = ALLOWED_FRAME_MIME_PREFIXES.find((entry) =>
      trimmed.startsWith(entry.prefix)
    );
    if (!matched) {
      rejectedCount += 1;
      continue;
    }

    const base64 = trimmed.slice(matched.prefix.length);
    if (base64.length < 32 || base64.length % 4 !== 0 || !BASE64_BODY_RE.test(base64)) {
      rejectedCount += 1;
      continue;
    }

    const byteLength = estimateBase64Bytes(base64);
    if (byteLength === 0 || byteLength > MAX_SINGLE_FRAME_BYTES) {
      rejectedCount += 1;
      continue;
    }

    if (totalBytes + byteLength > MAX_TOTAL_FRAMES_BYTES) {
      return {
        frames: [],
        rejectedCount: rejectedCount + 1,
        error: 'Submitted video frames exceed the safe size limit. Please record a shorter clip.',
      };
    }

    totalBytes += byteLength;
    frames.push({ mime_type: matched.mimeType, data: base64, byteLength });
  }

  if (frames.length === 0) {
    return {
      frames: [],
      rejectedCount,
      error: 'Invalid or oversized video frames. Please try a shorter MP4 or WebM clip.',
    };
  }

  return { frames, rejectedCount };
}

export class RequestTimeoutError extends Error {
  constructor(message = 'Request timed out.') {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

/** Races a promise against a bounded timeout so hung upstream requests fail fast. */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new RequestTimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function mapSafeApiError(
  err: unknown,
  context: 'coach' | 'verify'
): { status: number; message: string; logCode: string } {
  if (err instanceof RequestTimeoutError) {
    return {
      status: 504,
      message:
        context === 'verify'
          ? 'Proof verification timed out. Please retry with a shorter clip.'
          : 'AI Coach took too long to respond. Please try again.',
      logCode: 'timeout',
    };
  }

  const upstreamStatus =
    err &&
    typeof err === 'object' &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 502;

  if (upstreamStatus === 400 || upstreamStatus === 403) {
    return {
      status: 502,
      message: 'AI service configuration needs attention. Please try again later.',
      logCode: `upstream_${upstreamStatus}`,
    };
  }

  if (upstreamStatus === 429) {
    return {
      status: 429,
      message:
        context === 'verify'
          ? 'Verification quota reached. Please wait a moment and try again.'
          : 'Daily coach quota reached. Please wait a moment and try again.',
      logCode: 'upstream_429',
    };
  }

  return {
    status: 502,
    message:
      context === 'verify'
        ? 'AI Proof Verification is temporarily unavailable. Please try again.'
        : 'AI Coach is temporarily unavailable. Please try again.',
    logCode: `upstream_${upstreamStatus}`,
  };
}

/**
 * Builds hardened HTTP security headers compatible with iframe previews
 * (deliberately omits X-Frame-Options so embedded preview works cleanly).
 */
export function buildSecurityHeaders(isProd: boolean): Record<string, string> {
  const scriptSrc = isProd
    ? "script-src 'self'"
    : "script-src 'self' 'unsafe-inline'";
  const connectSrc = isProd
    ? "connect-src 'self'"
    : "connect-src 'self' ws: wss:";

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    connectSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  const headers: Record<string, string> = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };

  if (isProd) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }

  return headers;
}
