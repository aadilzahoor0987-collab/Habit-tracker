import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  buildSecurityHeaders,
  createRateLimiter,
  mapSafeApiError,
  sanitizeCategory,
  sanitizeDifficulty,
  sanitizeText,
  sanitizeTimeOfDay,
  validateProofFrames,
  withTimeout,
} from './src/utils/serverSecurity.ts';
import {
  SESSION_ID_REGEX,
  type SyncStudySessionPayload,
  upsertStudySessionRecord,
  validateStudySessionPayload,
} from './src/utils/studySync.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const AI_REQUEST_TIMEOUT_MS = 25_000;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Apply strict security headers compatible with iframe preview (no X-Frame-Options)
const securityHeaders = buildSecurityHeaders(isProd);
app.use((_req: Request, res: Response, next: NextFunction) => {
  for (const [header, value] of Object.entries(securityHeaders)) {
    res.setHeader(header, value);
  }
  next();
});

// Per-IP sliding-window rate limiters to prevent abuse and unbounded AI API spend
const coachLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 20 });
const verifyLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 15 });
const studySyncLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 60 });

function rateLimitMiddleware(limiter: ReturnType<typeof createRateLimiter>, label: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const decision = limiter.check(clientKey);
    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      res.status(429).json({
        error: `Too many ${label} requests. Please wait ${decision.retryAfterSeconds}s and try again.`,
      });
      return;
    }
    next();
  };
}

// Route-specific body size limits instead of a global 8mb parser
const coachJsonParser = express.json({ limit: '64kb' });
const verifyJsonParser = express.json({ limit: '4mb' });
const studySyncJsonParser = express.json({ limit: '64kb' });

// Confined atomic local JSON store for synced study sessions (idempotent by sessionId)
const STUDY_DATA_DIR = path.resolve(__dirname, '.data');
const STUDY_SESSIONS_FILE = path.resolve(STUDY_DATA_DIR, 'study-sessions.json');
if (!STUDY_SESSIONS_FILE.startsWith(STUDY_DATA_DIR + path.sep)) {
  throw new Error('Invalid study session storage path.');
}

function readSyncedStudySessions(): SyncStudySessionPayload[] {
  try {
    if (!fs.existsSync(STUDY_SESSIONS_FILE)) return [];
    const raw = fs.readFileSync(STUDY_SESSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: SyncStudySessionPayload[] = [];
    for (const item of parsed) {
      const checked = validateStudySessionPayload(item);
      if (checked.ok) clean.push(checked.value);
    }
    return clean;
  } catch {
    return [];
  }
}

function writeSyncedStudySessions(records: SyncStudySessionPayload[]): void {
  fs.mkdirSync(STUDY_DATA_DIR, { recursive: true });
  const tmpFile = path.resolve(STUDY_DATA_DIR, `study-sessions.${process.pid}.${Date.now()}.tmp`);
  if (!tmpFile.startsWith(STUDY_DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary storage path.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STUDY_SESSIONS_FILE);
}

interface HabitSummary {
  name: string;
  difficulty: string;
  streak: number;
}

interface CoachRequestBody {
  tone?: unknown;
  completed?: unknown;
  pending?: unknown;
  level?: unknown;
  completionPercent?: unknown;
}

const sanitizeList = (list: unknown): HabitSummary[] => {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 30)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: sanitizeText(item.name, 80),
      difficulty: sanitizeDifficulty(item.difficulty),
      streak:
        typeof item.streak === 'number' && Number.isFinite(item.streak)
          ? Math.min(3650, Math.max(0, Math.floor(item.streak)))
          : 0,
    }))
    .filter((item) => item.name.length > 0);
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post(
  '/api/coach',
  rateLimitMiddleware(coachLimiter, 'AI coach'),
  coachJsonParser,
  async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as CoachRequestBody;
    const tone =
      body.tone === 'hinglish_roast'
        ? 'hinglish_roast'
        : body.tone === 'motivational'
          ? 'motivational'
          : null;

    if (!tone) {
      res.status(400).json({ error: 'Invalid tone. Expected "motivational" or "hinglish_roast".' });
      return;
    }

    const completed = sanitizeList(body.completed);
    const pending = sanitizeList(body.pending);
    const level =
      typeof body.level === 'number' && Number.isFinite(body.level)
        ? Math.min(999, Math.max(1, Math.floor(body.level)))
        : 1;
    const completionPercent =
      typeof body.completionPercent === 'number' && Number.isFinite(body.completionPercent)
        ? Math.min(100, Math.max(0, Math.round(body.completionPercent)))
        : 0;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Coach is not configured on the server yet.',
      });
      return;
    }

    const systemInstruction =
      tone === 'hinglish_roast'
        ? 'You are StreakXP Coach, a hilarious, playful, friendly Indian gym-and-coding buddy speaking natural Hinglish (Hindi in Roman script mixed with English). Write EXACTLY 2 short, punchy sentences (under 45 words total). Playfully roast the user about their pending habits by name while cheering them on to protect their streak, or hype them up if everything is done. Keep it lighthearted, witty, never mean, no markdown, no emojis overload (at most 1 emoji).'
        : 'You are StreakXP Coach, a sharp, energizing daily habit coach. Write EXACTLY 2 short, punchy sentences (under 45 words total). Reference the user’s actual completed and pending habit names to celebrate progress and push them to finish what remains today. Plain text only, no markdown, at most 1 emoji.';

    const completedText =
      completed.length > 0
        ? completed.map((h) => `${h.name} (${h.streak}d streak)`).join(', ')
        : 'None yet';
    const pendingText =
      pending.length > 0
        ? pending.map((h) => `${h.name} (${h.difficulty}, ${h.streak}d streak)`).join(', ')
        : 'None — all habits completed today!';

    const userPrompt = [
      `Player Level: ${level}`,
      `Today's completion: ${completionPercent}%`,
      `Completed today: ${completedText}`,
      `Still pending today: ${pendingText}`,
      'Give me my daily check-in in exactly 2 short punchy sentences.',
    ].join('\n');

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: userPrompt,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
        AI_REQUEST_TIMEOUT_MS
      );

      const message = sanitizeText(interaction.output_text, 420);
      if (!message) {
        res.status(502).json({ error: 'The AI coach returned an empty response. Please try again.' });
        return;
      }

      res.json({ message, tone });
    } catch (err: unknown) {
      const safe = mapSafeApiError(err, 'coach');
      console.error('AI Coach failure:', safe.logCode);
      res.status(safe.status).json({ error: safe.message });
    }
  }
);

interface VerifyProofBody {
  habitName?: unknown;
  category?: unknown;
  difficulty?: unknown;
  timeOfDay?: unknown;
  expectedAction?: unknown;
  durationSeconds?: unknown;
  frames?: unknown;
}

app.post(
  '/api/verify-proof',
  rateLimitMiddleware(verifyLimiter, 'proof verification'),
  verifyJsonParser,
  async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as VerifyProofBody;
    const habitName = sanitizeText(body.habitName, 80);
    const category = sanitizeCategory(body.category);
    const difficulty = sanitizeDifficulty(body.difficulty);
    const timeOfDay = sanitizeTimeOfDay(body.timeOfDay);
    const expectedAction = sanitizeText(body.expectedAction, 260);
    const durationSeconds =
      typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? Math.max(0, Math.min(300, Math.round(body.durationSeconds)))
        : 0;

    if (!habitName) {
      res.status(400).json({ error: 'Missing habitName for proof verification.' });
      return;
    }

    const frameCheck = validateProofFrames(body.frames);
    if (frameCheck.error || frameCheck.frames.length === 0) {
      res.status(400).json({
        error: frameCheck.error || 'Invalid frame format. Please try a different MP4 or WebM clip.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Proof Verification AI is not configured on the server yet.',
      });
      return;
    }

    const systemInstruction = [
      'You are StreakXP Referee, a strict video-proof verifier for a full-day gamified habit tracker.',
      'You receive sequential keyframes sampled evenly from a user video clip along with the habit name, category, difficulty, time of day, and the EXACT expected action.',
      'STRICT RULES — Do NOT auto-approve blurry, partial, cut-off, dark, or unclear clips:',
      '- Make bed / wake up: neatly made bed or straightening blankets/pillows clearly visible.',
      '- Drink water (morning/afternoon/evening): person holding or actively drinking from a clear glass or water bottle.',
      '- Brush teeth / night skincare: bathroom sink/mirror showing brushing teeth or applying skincare product.',
      '- Exercise / gym / pushups / workout / outdoor walk / sports: active body movement, reps, walking, stretching, or sports clearly performed.',
      '- Shower & get ready: towel/shower setup, grooming, or dressed and ready for the day (never inappropriate nudity).',
      '- Healthy breakfast / nutritious lunch / healthy dinner: actual plated meal or healthy food clearly visible while eating or ready to eat.',
      "- Plan today's top 3 tasks: written task list, notebook, planner, or todo screen with visible items.",
      '- Deep study / focused work session: open textbook, notes, laptop work, or IDE/editor actively being used.',
      '- Post-lunch walk / stretch: visible walking outdoors/indoors or performing stretches.',
      '- Read a book / journal / review day: open physical book, e-reader, or journal notebook clearly in use.',
      '- Go to sleep on time: calm darkened bedroom/bedside ready for sleep with lights low (still visible enough to verify — not pitch black).',
      '- Coding: laptop/monitor screen clearly showing a code editor, IDE, terminal, or coding problem.',
      '',
      'Choose EXACTLY ONE status:',
      '1. "APPROVED": The expected habit action is clearly visible, well-lit, uncropped, and genuinely performed across the clip. Set approved=true and bonusXp=0..20 (higher for crystal-clear proof and effort).',
      '2. "RECAPTURE": The clip is blurry, too dark/pitch black, cut off, partial, blank/empty frame, camera angle hides the action, or it is unclear whether the habit was genuinely completed. Set approved=false and bonusXp=0.',
      '3. "HABIT_MISMATCH": The clip clearly shows a DIFFERENT habit, object, or unrelated activity than the selected task (for example, showing a book for pushups or a coffee cup for brushing teeth). Set approved=false and bonusXp=0.',
      '',
      'Respond ONLY with the requested JSON object:',
      '- status: "APPROVED" | "RECAPTURE" | "HABIT_MISMATCH"',
      '- approved: true ONLY when status is "APPROVED", otherwise false.',
      '- confidence: integer from 0 to 100.',
      '- reason: short 1-line explanation (max 18 words) stating clearly what was seen and why.',
      '- bonusXp: integer 0 to 20 when status is "APPROVED", MUST be 0 otherwise.',
    ].join('\n');

    const inputBlocks: Array<
      { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
    > = [
      ...frameCheck.frames.map((frame) => ({
        type: 'image' as const,
        mime_type: frame.mime_type,
        data: frame.data,
      })),
      {
        type: 'text',
        text: [
          `Habit to verify: "${habitName}"`,
          timeOfDay ? `Schedule section: ${timeOfDay}` : '',
          `Category: ${category}`,
          `Difficulty: ${difficulty}`,
          expectedAction ? `Exact expected proof action: ${expectedAction}` : '',
          `Video duration: ${durationSeconds}s (${frameCheck.frames.length} temporary frames sampled evenly from start to end).`,
          'Strictly verify whether the frames genuinely show the exact expected action. Return status ("APPROVED" | "RECAPTURE" | "HABIT_MISMATCH"), approved, confidence, reason, and bonusXp as JSON.',
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ];

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: inputBlocks,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                status: {
                  type: 'string',
                  enum: ['APPROVED', 'RECAPTURE', 'HABIT_MISMATCH'],
                  description: 'Exact verification status code.',
                },
                approved: { type: 'boolean', description: 'True ONLY when status is APPROVED.' },
                confidence: { type: 'number', description: 'Confidence score between 0 and 100.' },
                reason: { type: 'string', description: 'Short 1-line explanation.' },
                bonusXp: { type: 'integer', description: 'Bonus XP 0-20 only when APPROVED, 0 otherwise.' },
              },
              required: ['status', 'approved', 'confidence', 'reason', 'bonusXp'],
            },
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
        AI_REQUEST_TIMEOUT_MS
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Verification service returned an empty verdict. Please retry.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        res.status(502).json({ error: 'Could not parse verification verdict. Please retry.' });
        return;
      }

      const rawStatus = typeof parsed.status === 'string' ? parsed.status.trim().toUpperCase() : '';
      const status: 'APPROVED' | 'RECAPTURE' | 'HABIT_MISMATCH' =
        rawStatus === 'APPROVED' || rawStatus === 'RECAPTURE' || rawStatus === 'HABIT_MISMATCH'
          ? rawStatus
          : 'RECAPTURE';

      // Strict invariant: only status === 'APPROVED' AND approved === true grants approval
      const approved = status === 'APPROVED' && parsed.approved === true;
      const finalStatus: 'APPROVED' | 'RECAPTURE' | 'HABIT_MISMATCH' =
        status === 'APPROVED' && !approved ? 'RECAPTURE' : status;

      const rawConf =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? parsed.confidence
          : 0;
      const confidence = Math.round(
        Math.max(0, Math.min(100, rawConf <= 1 && rawConf > 0 ? rawConf * 100 : rawConf))
      );
      const reason =
        sanitizeText(parsed.reason, 160) ||
        (finalStatus === 'APPROVED'
          ? 'Proof clearly shows the completed habit.'
          : finalStatus === 'HABIT_MISMATCH'
            ? 'The video shows a different activity than the selected habit.'
            : 'The video is unclear or too dark—please re-record in better lighting.');
      const rawBonus =
        typeof parsed.bonusXp === 'number' && Number.isFinite(parsed.bonusXp)
          ? Math.round(parsed.bonusXp)
          : 0;
      const bonusXp = approved ? Math.max(0, Math.min(20, rawBonus)) : 0;

      res.json({ status: finalStatus, approved, confidence, reason, bonusXp });
    } catch (err: unknown) {
      const safe = mapSafeApiError(err, 'verify');
      console.error('Proof verification failure:', safe.logCode);
      res.status(safe.status).json({ error: safe.message });
    }
  }
);

// Study session sync endpoints (idempotent upsert by sessionId, monotonic completed > interrupted)
app.get(
  '/api/study/sessions',
  rateLimitMiddleware(studySyncLimiter, 'study sync'),
  (_req: Request, res: Response) => {
    const sessions = readSyncedStudySessions();
    res.json({ sessions });
  }
);

app.post(
  '/api/study/sessions',
  rateLimitMiddleware(studySyncLimiter, 'study sync'),
  studySyncJsonParser,
  (req: Request, res: Response) => {
    const validated = validateStudySessionPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    try {
      const existing = readSyncedStudySessions();
      const result = upsertStudySessionRecord(existing, validated.value);
      if (result.outcome === 'created' || result.outcome === 'upgraded') {
        writeSyncedStudySessions(result.records);
      }
      res.status(result.outcome === 'created' ? 201 : 200).json({
        session: result.record,
        duplicate: result.duplicate,
        outcome: result.outcome,
      });
    } catch {
      console.error('Study session sync write failure');
      res.status(500).json({ error: 'Unable to save study session right now. Please retry.' });
    }
  }
);

app.delete(
  '/api/study/sessions/:sessionId',
  rateLimitMiddleware(studySyncLimiter, 'study sync'),
  (req: Request, res: Response) => {
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    if (!SESSION_ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: 'Invalid sessionId.' });
      return;
    }
    try {
      const existing = readSyncedStudySessions();
      const next = existing.filter((item) => item.sessionId !== sessionId);
      const deleted = next.length !== existing.length;
      if (deleted) {
        writeSyncedStudySessions(next);
      }
      res.json({ deleted, sessionId });
    } catch {
      console.error('Study session delete failure');
      res.status(500).json({ error: 'Unable to delete study session right now.' });
    }
  }
);

// Explicit JSON 404 for unknown API paths
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, { dotfiles: 'ignore' }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Global safe error handler — catches malformed JSON (400), oversized bodies (413), etc.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { type?: string; status?: number; statusCode?: number };
    const status =
      errObj?.type === 'entity.too.large'
        ? 413
        : errObj?.type === 'entity.parse.failed'
          ? 400
          : typeof errObj?.status === 'number'
            ? errObj.status
            : typeof errObj?.statusCode === 'number'
              ? errObj.statusCode
              : 500;

    if (res.headersSent) return;

    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large. Please try a shorter clip.' });
      return;
    }
    if (status === 400) {
      res.status(400).json({ error: 'Malformed request body.' });
      return;
    }
    console.error('Unhandled server error:', status);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StreakXP server running on http://localhost:${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Failed to start StreakXP server.');
  process.exit(1);
});
