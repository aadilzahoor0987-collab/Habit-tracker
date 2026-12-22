import { useState } from 'react';
import { Loader2, MessageSquareQuote, RefreshCw } from 'lucide-react';
import type { CoachCheckIn, CoachTone, Habit } from '../types';
import { calculateStreak } from '../utils/gamification';

interface AiCoachCardProps {
  habits: Habit[];
  todayKey: string;
  level: number;
  completionPercent: number;
  latestCheckIn: CoachCheckIn | null;
  onSaveCheckIn: (checkIn: CoachCheckIn) => void;
}

export function AiCoachCard({
  habits,
  todayKey,
  level,
  completionPercent,
  latestCheckIn,
  onSaveCheckIn,
}: AiCoachCardProps) {
  const [tone, setTone] = useState<CoachTone>(latestCheckIn?.tone ?? 'motivational');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(
    latestCheckIn?.dateKey === todayKey ? latestCheckIn.message : null
  );

  const handleGetCheckIn = async () => {
    setLoading(true);
    setError(null);

    const completed = habits
      .filter((h) => Boolean(h.history[todayKey]))
      .map((h) => ({
        name: h.name,
        difficulty: h.difficulty,
        streak: calculateStreak(h.history, todayKey),
      }));

    const pending = habits
      .filter((h) => !h.history[todayKey])
      .map((h) => ({
        name: h.name,
        difficulty: h.difficulty,
        streak: calculateStreak(h.history, todayKey),
      }));

    try {
      const response = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tone,
          completed,
          pending,
          level,
          completionPercent,
        }),
      });

      const data = (await response.json()) as { message?: string; error?: string };

      if (!response.ok) {
        setError(data.error || 'Could not reach AI Coach right now. Please try again.');
        return;
      }

      if (!data.message) {
        setError('AI Coach returned an empty message. Please try again.');
        return;
      }

      setMessage(data.message);
      onSaveCheckIn({
        dateKey: todayKey,
        tone,
        message: data.message,
        createdAt: new Date().toISOString(),
      });
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="AI Daily Coach"
      className="relative overflow-hidden rounded-2xl border border-white/[0.09] border-t-violet-400/30 bg-[#121722]/95 p-5 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.85)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-violet-500/12 blur-2xl"
      />

      <div className="relative flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-inset ring-violet-400/30">
            <MessageSquareQuote className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold leading-tight text-white">AI Coach</h2>
            <p className="text-[11px] text-slate-400">Personalized check-in</p>
          </div>
        </div>
        <span className="font-mono text-[11px] font-medium text-violet-300 tabular-nums">
          {completionPercent}% done
        </span>
      </div>

      {/* Segmented tone toggle */}
      <div
        role="group"
        aria-label="Coach tone"
        className="relative mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#0A0E16] p-1"
      >
        <button
          type="button"
          onClick={() => {
            setTone('motivational');
            setError(null);
          }}
          aria-pressed={tone === 'motivational'}
          className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
            tone === 'motivational'
              ? 'bg-violet-500/22 text-violet-100 ring-1 ring-inset ring-violet-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Motivational
        </button>
        <button
          type="button"
          onClick={() => {
            setTone('hinglish_roast');
            setError(null);
          }}
          aria-pressed={tone === 'hinglish_roast'}
          className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            tone === 'hinglish_roast'
              ? 'bg-amber-500/22 text-amber-100 ring-1 ring-inset ring-amber-400/35'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Funny Hinglish Roast
        </button>
      </div>

      {/* Response area */}
      <div
        data-testid="coach-output"
        className="relative mt-3.5 min-h-[82px] rounded-xl border border-white/[0.06] bg-[#0A0E16]/85 p-3.5 text-sm leading-relaxed text-slate-200"
      >
        {loading ? (
          <div className="flex items-center gap-2.5 text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-violet-400" aria-hidden="true" />
            <span>Crafting your check-in...</span>
          </div>
        ) : error ? (
          <p role="alert" className="text-xs leading-relaxed text-rose-400">
            {error}
          </p>
        ) : message ? (
          <p className="text-[13.5px] leading-relaxed text-slate-100">{message}</p>
        ) : (
          <p className="text-xs leading-relaxed text-slate-400">
            Tap below to get a punchy 2-sentence nudge based on your completed and pending habits today.
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={handleGetCheckIn}
        disabled={loading}
        className="relative mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_28px_-12px_rgba(139,92,246,0.75)] transition-all duration-150 hover:from-violet-400 hover:to-indigo-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Thinking...</span>
          </>
        ) : (
          <>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Get Daily Check-in</span>
          </>
        )}
      </button>
    </section>
  );
}
