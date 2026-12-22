import { Lock, Play } from 'lucide-react';

interface DayGateBannerProps {
  trialDay: number;
  onOpenGate: () => void;
}

export function DayGateBanner({ trialDay, onOpenGate }: DayGateBannerProps) {
  return (
    <section
      aria-label={`Day ${trialDay} Streak Gate locked`}
      data-testid="day-gate-banner"
      className="relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#1C1814] via-[#151722] to-[#121722] p-5 shadow-lg"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-amber-500/12 blur-2xl"
      />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/18 text-amber-300 ring-1 ring-inset ring-amber-400/35">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-amber-300">
              Trial Ended · Day {trialDay}
            </p>
            <h2 className="mt-0.5 font-display text-base font-bold text-white sm:text-lg">
              Day {trialDay} Streak Gate
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
              Watch 2 short ads to unlock today’s habits & keep your streak alive.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenGate}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#1A1204] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          <span>Watch 2 Ads to Unlock</span>
        </button>
      </div>
    </section>
  );
}
