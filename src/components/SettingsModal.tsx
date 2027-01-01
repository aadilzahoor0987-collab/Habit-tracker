import { Cpu, RotateCcw, ShieldAlert, ShieldCheck, X } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  strictMode: boolean;
  isPreview: boolean;
  aiProofsUsed: number;
  dailyAiProofLimit: number;
  onToggleStrictMode: (next: boolean) => void;
  onSimulateQuotaReached: () => void;
  onResetAiProofQuota: () => void;
  onResetPreviewHabits: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  strictMode,
  isPreview,
  aiProofsUsed,
  dailyAiProofLimit,
  onToggleStrictMode,
  onSimulateQuotaReached,
  onResetAiProofQuota,
  onResetPreviewHabits,
  onClose,
}: SettingsModalProps) {
  if (!isOpen) return null;

  const quotaReached = aiProofsUsed >= dailyAiProofLimit;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="animate-modal-in max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-[#131823] p-5 pb-8 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="settings-modal-title" className="font-display text-xl font-bold text-white">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Strict Mode Toggle */}
        <div className="mt-5 rounded-2xl bg-[#0B0E14] p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {strictMode ? (
                  <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-emerald-400" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4.5 w-4.5 shrink-0 text-amber-400" aria-hidden="true" />
                )}
                <h3 className="font-display text-base font-semibold text-white">Strict Mode</h3>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                When ON, every habit requires AI-verified video proof before completion. When OFF, you can still log a day without video, marked clearly as <strong className="text-amber-300">Unverified (0 XP)</strong>.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={strictMode}
              aria-label="Toggle Strict Mode"
              onClick={() => onToggleStrictMode(!strictMode)}
              className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                strictMode ? 'bg-emerald-500' : 'bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  strictMode ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <p className="mt-3 border-t border-white/[0.06] pt-2.5 text-xs font-medium">
            {strictMode ? (
              <span className="text-emerald-300">Active: Video proof required for every task.</span>
            ) : (
              <span className="text-amber-300">Relaxed: Unverified logs allowed with 0 XP.</span>
            )}
          </p>
        </div>

        {/* Daily AI Proof Limit */}
        <div className="mt-3.5 rounded-2xl bg-[#0B0E14] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-violet-300" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-white">Daily AI Proof Limit</h3>
            </div>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                quotaReached ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {aiProofsUsed} / {dailyAiProofLimit} used
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Includes {dailyAiProofLimit} AI video verifications per day. If you hit the cap, toggle Strict Mode OFF to keep logging habits manually (0 XP).
          </p>
        </div>

        {/* Preview-Only Developer Testing */}
        {isPreview && (
          <div className="mt-3.5 rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-white">Developer Testing</h3>
              <span className="font-mono text-[11px] font-medium text-amber-300">Preview Only</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Test the AI proof quota cap or reset preview habits back to zero.
            </p>

            <div className="mt-3">
              {quotaReached ? (
                <button
                  type="button"
                  onClick={onResetAiProofQuota}
                  data-testid="reset-quota-btn"
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset AI Quota</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSimulateQuotaReached}
                  data-testid="simulate-quota-btn"
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/12 px-3 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Test {dailyAiProofLimit}/{dailyAiProofLimit} AI Limit</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onResetPreviewHabits}
              className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Preview Habits</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 min-h-[44px] w-full rounded-xl bg-white/[0.08] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.14]"
        >
          Done
        </button>
      </div>
    </div>
  );
}
