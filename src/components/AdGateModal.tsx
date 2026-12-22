import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { PREVIEW_AD_SLOTS } from '../utils/adProvider';
import { REQUIRED_ADS_PER_DAY } from '../utils/trialGate';

interface AdGateModalProps {
  isOpen: boolean;
  trialDay: number;
  dailyAiProofLimit: number;
  onUnlockComplete: (adsCompleted: number) => void;
  onClose: () => void;
}

type AdPlayerPhase = 'idle' | 'playing' | 'between' | 'unlocked';

export function AdGateModal({
  isOpen,
  trialDay,
  dailyAiProofLimit,
  onUnlockComplete,
  onClose,
}: AdGateModalProps) {
  const [adsCompleted, setAdsCompleted] = useState(0);
  const [activeSlotIndex, setActiveSlotIndex] = useState<0 | 1>(0);
  const [secondsLeft, setSecondsLeft] = useState(PREVIEW_AD_SLOTS[0].durationSeconds);
  const [phase, setPhase] = useState<AdPlayerPhase>('idle');

  // Reset ad sequence cleanly each time the modal opens while still locked
  useEffect(() => {
    if (!isOpen) return;
    setAdsCompleted(0);
    setActiveSlotIndex(0);
    setSecondsLeft(PREVIEW_AD_SLOTS[0].durationSeconds);
    setPhase('idle');
  }, [isOpen]);

  // Countdown tick for the simulated rewarded ad player (pure state decrement only)
  useEffect(() => {
    if (!isOpen || phase !== 'playing' || secondsLeft <= 0) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isOpen, phase, secondsLeft]);

  // Handle ad completion side effects safely outside state updater callbacks
  useEffect(() => {
    if (!isOpen || phase !== 'playing' || secondsLeft !== 0) return;

    const nextCompleted = activeSlotIndex + 1;
    setAdsCompleted(nextCompleted);
    if (nextCompleted >= REQUIRED_ADS_PER_DAY) {
      setPhase('unlocked');
      onUnlockComplete(nextCompleted);
    } else {
      setActiveSlotIndex(1);
      setSecondsLeft(PREVIEW_AD_SLOTS[1].durationSeconds);
      setPhase('between');
    }
  }, [isOpen, phase, secondsLeft, activeSlotIndex, onUnlockComplete]);

  if (!isOpen) return null;

  const activeSlot = PREVIEW_AD_SLOTS[activeSlotIndex];
  const elapsedSeconds = activeSlot.durationSeconds - secondsLeft;
  const progressPercent =
    activeSlot.durationSeconds > 0
      ? Math.min(100, Math.round((elapsedSeconds / activeSlot.durationSeconds) * 100))
      : 100;

  const handleStartNextAd = () => {
    if (phase === 'playing' || phase === 'unlocked') return;
    const slotIdx: 0 | 1 = adsCompleted === 0 ? 0 : 1;
    setActiveSlotIndex(slotIdx);
    setSecondsLeft(PREVIEW_AD_SLOTS[slotIdx].durationSeconds);
    setPhase('playing');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && phase !== 'playing') {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ad-gate-title"
        data-testid="ad-gate-modal"
        className="animate-modal-in relative w-full max-w-lg overflow-hidden rounded-t-3xl border border-white/[0.12] bg-[#111622] p-5 pb-7 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        {/* Top accent hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-amber-400/70 via-violet-400/70 to-emerald-400/70"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                phase === 'unlocked'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-inset ring-emerald-400/40'
                  : 'bg-amber-500/18 text-amber-300 ring-1 ring-inset ring-amber-400/35'
              }`}
            >
              {phase === 'unlocked' ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-amber-300">
                {phase === 'unlocked' ? 'Unlocked for Today' : 'Free 5-Day Trial Complete'}
              </p>
              <h2
                id="ad-gate-title"
                className="mt-0.5 font-display text-xl font-bold tracking-tight text-white"
              >
                Day {trialDay} Streak Gate
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'playing'}
            aria-label={phase === 'unlocked' ? 'Close unlock confirmation' : 'Minimize lock gate'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          {phase === 'unlocked'
            ? `Both ads complete! Day ${trialDay} is now unlocked and your streak is safe.`
            : `Day ${trialDay} Streak Gate — Watch 2 short ads to unlock today's habits & keep your streak alive.`}
        </p>

        {/* 2-Step Progress Indicator (Ad 1/2, Ad 2/2) */}
        <div
          aria-label="Ad unlock progress"
          className="mt-5 grid grid-cols-2 gap-3"
          data-testid="ad-step-indicator"
        >
          {[1, 2].map((step) => {
            const isComplete = adsCompleted >= step;
            const isPlayingThis = phase === 'playing' && activeSlot.stepNumber === step;
            const isReadyNext = !isComplete && !isPlayingThis && adsCompleted === step - 1;

            return (
              <div
                key={step}
                data-testid={`ad-step-${step}`}
                data-state={
                  isComplete ? 'complete' : isPlayingThis ? 'playing' : isReadyNext ? 'ready' : 'locked'
                }
                className={`rounded-2xl border p-3 transition-colors ${
                  isComplete
                    ? 'border-emerald-400/40 bg-emerald-500/12'
                    : isPlayingThis
                      ? 'border-violet-400/45 bg-violet-500/12'
                      : isReadyNext
                        ? 'border-amber-400/35 bg-[#0C111B]'
                        : 'border-white/[0.07] bg-[#0B0F17]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-white tabular-nums">
                    Ad {step}/2
                  </span>
                  {isComplete ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  ) : isPlayingThis ? (
                    <Tv className="h-4 w-4 text-violet-300" aria-hidden="true" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  )}
                </div>
                <p
                  className={`mt-1 text-[11px] font-medium ${
                    isComplete
                      ? 'text-emerald-300'
                      : isPlayingThis
                        ? 'text-violet-200'
                        : isReadyNext
                          ? 'text-amber-300'
                          : 'text-slate-500'
                  }`}
                >
                  {isComplete
                    ? 'Completed'
                    : isPlayingThis
                      ? `Playing · ${secondsLeft}s`
                      : isReadyNext
                        ? 'Ready to watch'
                        : 'Up next'}
                </p>
              </div>
            );
          })}
        </div>

        {/* Simulated Rewarded Ad Player */}
        {phase === 'playing' && (
          <div
            data-testid="simulated-ad-player"
            className="mt-4 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#090D14]"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2 text-[11px] text-slate-400">
              <span className="font-medium text-violet-300">{activeSlot.sponsorName}</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {secondsLeft}s remaining
              </span>
            </div>

            <div className="relative p-5 text-center">
              <div
                aria-hidden="true"
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
                  activeSlot.accent === 'emerald'
                    ? 'bg-emerald-500/18 text-emerald-300'
                    : 'bg-violet-500/18 text-violet-300'
                }`}
              >
                <Sparkles className="h-6 w-6" />
              </div>
              <p className="mt-3 font-display text-base font-bold text-white">
                {activeSlot.headline}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                {activeSlot.tagline}
              </p>
              <p className="mt-3 font-mono text-[11px] text-slate-500">
                Simulated preview ad · Swap adProvider.ts for live SDK
              </p>
            </div>

            <div className="h-1.5 w-full bg-white/[0.08]">
              <div
                className={`h-full transition-[width] duration-700 ease-linear ${
                  activeSlot.accent === 'emerald'
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-300'
                    : 'bg-gradient-to-r from-violet-500 to-indigo-300'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Unlocked Celebration Summary */}
        {phase === 'unlocked' && (
          <div
            data-testid="ad-gate-unlocked-banner"
            className="mt-4 rounded-2xl border border-emerald-400/35 bg-emerald-500/12 p-4"
          >
            <div className="flex items-start gap-3">
              <Flame className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <div className="text-xs leading-relaxed text-emerald-100/90">
                <p className="font-display text-sm font-bold text-white">
                  Full-day schedule unlocked!
                </p>
                <p className="mt-1">
                  All 20 habits are open today. Your free tier includes{' '}
                  <strong className="font-mono text-emerald-200">
                    {dailyAiProofLimit} AI video proofs
                  </strong>{' '}
                  per day (or switch Strict Mode OFF for 0 XP manual logs anytime).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Between-ads prompt */}
        {phase === 'between' && (
          <div className="mt-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/8 px-4 py-3 text-xs text-emerald-200">
            <strong className="font-semibold text-white">Ad 1/2 finished!</strong> Day {trialDay}{' '}
            is still locked — watch Ad 2/2 to finish unlocking today’s habits.
          </div>
        )}

        {/* Primary Actions */}
        <div className="mt-5 flex flex-col gap-2.5">
          {phase === 'unlocked' ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
              <span>Continue to Day {trialDay} Habits</span>
            </button>
          ) : phase === 'playing' ? (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-white/[0.08] px-5 py-2.5 text-sm font-semibold text-slate-300 tabular-nums"
            >
              <span>
                Watching Ad {activeSlot.stepNumber}/2 · {secondsLeft}s
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleStartNextAd}
                data-testid="watch-next-ad-btn"
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-5 py-2.5 text-sm font-semibold text-[#06130E] shadow-[0_6px_24px_rgba(16,185,129,0.25)] transition-all hover:brightness-105 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>
                  {adsCompleted === 0
                    ? `Watch Ad 1/2 (${PREVIEW_AD_SLOTS[0].durationSeconds}s)`
                    : `Watch Ad 2/2 (${PREVIEW_AD_SLOTS[1].durationSeconds}s)`}
                </span>
              </button>

              <p className="text-center text-[11px] text-slate-500">
                Includes {dailyAiProofLimit} AI video verifications/day · Keeps your streak alive
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
