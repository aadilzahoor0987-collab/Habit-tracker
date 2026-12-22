import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '8mb' }));

interface HabitSummary {
  name: string;
  difficulty?: string;
  streak?: number;
}

interface CoachRequestBody {
  tone?: string;
  completed?: HabitSummary[];
  pending?: HabitSummary[];
  level?: number;
  completionPercent?: number;
}

const sanitizeList = (list: unknown): HabitSummary[] => {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 30)
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: String(item.name ?? '').trim().slice(0, 80),
      difficulty: typeof item.difficulty === 'string' ? item.difficulty.slice(0, 20) : undefined,
      streak: typeof item.streak === 'number' && Number.isFinite(item.streak) ? Math.max(0, Math.floor(item.streak)) : 0,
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

app.post('/api/coach', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as CoachRequestBody;
  const tone = body.tone === 'hinglish_roast' ? 'hinglish_roast' : body.tone === 'motivational' ? 'motivational' : null;

  if (!tone) {
    res.status(400).json({ error: 'Invalid tone. Expected "motivational" or "hinglish_roast".' });
    return;
  }

  const completed = sanitizeList(body.completed);
  const pending = sanitizeList(body.pending);
  const level = typeof body.level === 'number' && Number.isFinite(body.level) ? Math.max(1, Math.floor(body.level)) : 1;
  const completionPercent =
    typeof body.completionPercent === 'number' && Number.isFinite(body.completionPercent)
      ? Math.min(100, Math.max(0, Math.round(body.completionPercent)))
      : 0;

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Check your Settings > Secrets panel.',
    });
    return;
  }

  const systemInstruction =
    tone === 'hinglish_roast'
      ? 'You are StreakXP Coach, a hilarious, playful, friendly Indian gym-and-coding buddy speaking natural Hinglish (Hindi in Roman script mixed with English). Write EXACTLY 2 short, punchy sentences (under 45 words total). Playfully roast the user about their pending habits by name while cheering them on to protect their streak, or hype them up if everything is done. Keep it lighthearted, witty, never mean, no markdown, no emojis overload (at most 1 emoji).'
      : 'You are StreakXP Coach, a sharp, energizing daily habit coach. Write EXACTLY 2 short, punchy sentences (under 45 words total). Reference the user’s actual completed and pending habit names to celebrate progress and push them to finish what remains today. Plain text only, no markdown, at most 1 emoji.';

  const completedText =
    completed.length > 0
      ? completed.map((h) => `${h.name} (${h.streak ?? 0}d streak)`).join(', ')
      : 'None yet';
  const pendingText =
    pending.length > 0
      ? pending.map((h) => `${h.name} (${h.difficulty ?? 'Medium'}, ${h.streak ?? 0}d streak)`).join(', ')
      : 'None — all habits completed today!';

  const userPrompt = [
    `Player Level: ${level}`,
    `Today's completion: ${completionPercent}%`,
    `Completed today: ${completedText}`,
    `Still pending today: ${pendingText}`,
    'Give me my daily check-in in exactly 2 short punchy sentences.',
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: userPrompt,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const message = interaction.output_text?.trim();
    if (!message) {
      res.status(502).json({ error: 'The AI coach returned an empty response. Please try again.' });
      return;
    }

    res.json({ message, tone });
  } catch (err: unknown) {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 502;
    const rawMessage = err instanceof Error ? err.message : 'Unable to reach Gemini right now.';

    if (status === 400 || status === 403) {
      res.status(status).json({
        error: 'Gemini rejected the request. Please verify your API key in Settings > Secrets.',
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: 'Daily coach quota reached. Please wait a moment and try again.',
      });
      return;
    }

    console.error('AI Coach error:', rawMessage);
    res.status(502).json({ error: 'AI Coach is temporarily unavailable. Please try again.' });
  }
});

interface VerifyProofBody {
  habitName?: string;
  category?: string;
  difficulty?: string;
  timeOfDay?: string;
  expectedAction?: string;
  durationSeconds?: number;
  frames?: unknown;
}

const VALID_IMAGE_PREFIX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

app.post('/api/verify-proof', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as VerifyProofBody;
  const habitName = String(body.habitName ?? '').trim().slice(0, 80);
  const category = String(body.category ?? 'Custom').trim().slice(0, 30);
  const difficulty = String(body.difficulty ?? 'Medium').trim().slice(0, 20);
  const timeOfDay = String(body.timeOfDay ?? '').trim().slice(0, 30);
  const expectedAction = String(body.expectedAction ?? '').trim().slice(0, 260);
  const durationSeconds =
    typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
      ? Math.max(0, Math.min(300, Math.round(body.durationSeconds)))
      : 0;

  if (!habitName) {
    res.status(400).json({ error: 'Missing habitName for proof verification.' });
    return;
  }

  if (!Array.isArray(body.frames) || body.frames.length === 0) {
    res.status(400).json({ error: 'No video frames were provided. Please upload or record a clearer video.' });
    return;
  }

  const parsedFrames: Array<{ mime_type: string; data: string }> = [];
  for (const raw of body.frames.slice(0, 6)) {
    if (typeof raw !== 'string') continue;
    const match = VALID_IMAGE_PREFIX.exec(raw.trim());
    if (!match) continue;
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    parsedFrames.push({ mime_type: mimeType, data: match[2] });
  }

  if (parsedFrames.length === 0) {
    res.status(400).json({ error: 'Invalid frame format. Please try a different MP4 or WebM clip.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Check your Settings > Secrets panel.',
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
    '- Plan today\'s top 3 tasks: written task list, notebook, planner, or todo screen with visible items.',
    '- Deep study / focused work session: open textbook, notes, laptop work, or IDE/editor actively being used.',
    '- Post-lunch walk / stretch: visible walking outdoors/indoors or performing stretches.',
    '- Tidy up room / desk: visibly organized or actively tidying bed, floor, clothes, or workspace desk.',
    '- Family / friends quality time: genuine social moment (conversation, board game, meal, or hangout with others).',
    '- Read a book / journal / review day: open physical book, e-reader, or journal notebook clearly in use.',
    '- Put phone away (no screens before bed): phone being placed face-down, on charger away from bed, or inside a drawer/other room.',
    '- Go to sleep on time: calm darkened bedroom/bedside ready for sleep with phone away and lights low (still visible enough to verify — not pitch black).',
    '- Coding: laptop/monitor screen clearly showing a code editor, IDE, terminal, or coding problem.',
    '',
    'Choose EXACTLY ONE status:',
    '1. "APPROVED": The expected habit action is clearly visible, well-lit, uncropped, and genuinely performed across the clip. Set approved=true and bonusXp=0..20 (higher for crystal-clear proof and effort).',
    '2. "RECAPTURE": The clip is blurry, too dark/pitch black, cut off, partial, blank/empty frame, camera angle hides the action, or it is unclear whether the habit was genuinely completed. Set approved=false and bonusXp=0.',
    '3. "HABIT_MISMATCH": The clip clearly shows a DIFFERENT habit, object, or unrelated activity than the selected task (for example, showing a book for pushups, a coffee cup for brushing teeth, or scrolling a phone for reading/sleep). Set approved=false and bonusXp=0.',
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
    ...parsedFrames.map((frame) => ({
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
        `Video duration: ${durationSeconds}s (${parsedFrames.length} frames sampled evenly from start to end).`,
        'Strictly verify whether the frames genuinely show the exact expected action. Return status ("APPROVED" | "RECAPTURE" | "HABIT_MISMATCH"), approved, confidence, reason, and bonusXp as JSON.',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  try {
    const interaction = await ai.interactions.create({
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
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Verification service returned an empty verdict. Please retry.' });
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      res.status(502).json({ error: 'Could not parse verification verdict from Gemini. Please retry.' });
      return;
    }

    const rawStatus = typeof parsed.status === 'string' ? parsed.status.trim().toUpperCase() : '';
    const status: 'APPROVED' | 'RECAPTURE' | 'HABIT_MISMATCH' =
      rawStatus === 'APPROVED' || rawStatus === 'RECAPTURE' || rawStatus === 'HABIT_MISMATCH'
        ? rawStatus
        : 'RECAPTURE';

    // Strict invariant: only status === 'APPROVED' AND approved !== false grants approval
    const approved = status === 'APPROVED' && parsed.approved === true;
    const finalStatus: 'APPROVED' | 'RECAPTURE' | 'HABIT_MISMATCH' =
      status === 'APPROVED' && !approved ? 'RECAPTURE' : status;

    const rawConf = typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence) ? parsed.confidence : 0;
    const confidence = Math.round(Math.max(0, Math.min(100, rawConf <= 1 && rawConf > 0 ? rawConf * 100 : rawConf)));
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.trim().length > 0
        ? parsed.reason.trim().slice(0, 160)
        : finalStatus === 'APPROVED'
          ? 'Proof clearly shows the completed habit.'
          : finalStatus === 'HABIT_MISMATCH'
            ? 'The video shows a different activity than the selected habit.'
            : 'The video is unclear or too dark—please re-record in better lighting.';
    const rawBonus = typeof parsed.bonusXp === 'number' && Number.isFinite(parsed.bonusXp) ? Math.round(parsed.bonusXp) : 0;
    const bonusXp = approved ? Math.max(0, Math.min(20, rawBonus)) : 0;

    res.json({ status: finalStatus, approved, confidence, reason, bonusXp });
  } catch (err: unknown) {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 502;
    const rawMessage = err instanceof Error ? err.message : 'Unable to verify video proof right now.';

    if (status === 400 || status === 403) {
      res.status(status).json({
        error: 'Gemini rejected the verification request. Check your API key in Settings > Secrets.',
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: 'Verification quota reached. Please wait a moment and try again.',
      });
      return;
    }

    console.error('Proof verification error:', rawMessage);
    res.status(502).json({ error: 'AI Proof Verification is temporarily unavailable. Please try again.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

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
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StreakXP server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
