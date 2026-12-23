import { useState } from 'react';
import { Play, ShieldCheck, Video, X } from 'lucide-react';
import type { ProofRecord } from '../types';
import { formatDuration } from '../utils/videoFrames';

interface ProofVaultViewProps {
  proofs: ProofRecord[];
  sessionVideoUrls: Record<string, string>;
  onGoToToday: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function ProofVaultView({
  proofs,
  sessionVideoUrls,
  onGoToToday,
}: ProofVaultViewProps) {
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const activeProof = activeReplayId ? proofs.find((p) => p.id === activeReplayId) ?? null : null;
  const activeVideoUrl = activeProof ? sessionVideoUrls[activeProof.id] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Proof Vault
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Thumbnails and AI verification notes are saved locally in your browser. Raw video clips only replay temporarily during this session and are never uploaded or stored permanently.
          </p>
        </div>
        <p className="font-mono text-sm font-semibold text-emerald-300 tabular-nums">
          {proofs.length} {proofs.length === 1 ? 'proof' : 'proofs'} verified
        </p>
      </div>

      {proofs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.14] bg-[#131823]/60 px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <Video className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-white">
            No verified proofs yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-400">
            Complete a habit on the Today tab by recording or uploading a short video clip to build your Proof Vault.
          </p>
          <button
            type="button"
            onClick={onGoToToday}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400"
          >
            Go to Today
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="proof-vault-grid">
          {proofs.map((proof) => {
            const hasVideo = Boolean(sessionVideoUrls[proof.id]);
            const totalXp = proof.baseXp + proof.bonusXp;
            const hasSafeThumb =
              typeof proof.thumbnailDataUrl === 'string' &&
              proof.thumbnailDataUrl.startsWith('data:image/');
            return (
              <article
                key={proof.id}
                data-testid={`proof-card-${proof.id}`}
                className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131823]"
              >
                <div className="relative aspect-video bg-[#0B0E14]">
                  {hasSafeThumb ? (
                    <img
                      src={proof.thumbnailDataUrl}
                      alt={`Verified proof thumbnail for ${proof.habitName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-500">
                      <Video className="h-8 w-8" aria-hidden="true" />
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3 pb-2.5 pt-8">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{proof.confidence}% match</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                      {formatDuration(proof.durationSeconds)}
                    </span>
                  </div>

                  {hasVideo && (
                    <button
                      type="button"
                      onClick={() => setActiveReplayId(proof.id)}
                      aria-label={`Play video proof for "${proof.habitName}"`}
                      className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm">
                        <Play className="h-5 w-5 fill-current pl-0.5" aria-hidden="true" />
                      </span>
                    </button>
                  )}
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="flex min-w-0 items-center gap-2 font-display text-base font-semibold text-white">
                      <span aria-hidden="true">{proof.habitEmoji}</span>
                      <span className="truncate">{proof.habitName}</span>
                    </h2>
                    <span className="shrink-0 font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                      +{totalXp} XP
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-slate-400">
                    {formatTimestamp(proof.verifiedAt)} · {proof.source === 'recorded' ? 'Camera' : 'Upload'}
                    {proof.bonusXp > 0 ? ` · +${proof.bonusXp} bonus` : ''}
                  </p>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-200">
                    {proof.reason}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Session Video Replay Modal */}
      {activeProof && activeVideoUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveReplayId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="replay-title"
            className="animate-modal-in w-full max-w-xl overflow-hidden rounded-3xl border border-white/[0.1] bg-[#131823] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <h2 id="replay-title" className="font-display text-base font-semibold text-white truncate">
                {activeProof.habitEmoji} {activeProof.habitName}
              </h2>
              <button
                type="button"
                onClick={() => setActiveReplayId(null)}
                aria-label="Close video player"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="aspect-video bg-black">
              <video
                src={activeVideoUrl}
                controls
                autoPlay
                playsInline
                className="h-full w-full object-contain"
              />
            </div>
            <div className="px-5 py-4 text-xs text-slate-300">
              {activeProof.reason}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
