import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Square,
  Upload,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import type { Habit, ProofVerdict } from '../types';
import {
  getExpectedProofAction,
  getHabitXp,
  getProofRules,
  normalizeProofVerdict,
} from '../utils/gamification';
import {
  classifyCameraError,
  queryCameraPermissionState,
  requestCameraStream,
  type CameraErrorInfo,
  type CameraPermissionStatus,
} from '../utils/cameraPermission';
import { extractVideoFrames, formatDuration } from '../utils/videoFrames';

interface ProofVerificationModalProps {
  habit: Habit | null;
  aiProofsUsed: number;
  dailyAiProofLimit: number;
  strictMode: boolean;
  onConsumeAiQuota: () => void;
  onDisableStrictModeAndLog: (habitId: string) => void;
  onClose: () => void;
  onVerified: (payload: {
    habitId: string;
    verdict: ProofVerdict;
    thumbnailDataUrl: string;
    durationSeconds: number;
    source: 'recorded' | 'uploaded';
    videoBlob: Blob;
  }) => void;
}

type ModalMode = 'choose' | 'permission' | 'recording' | 'preview';
type VerifyStage = 'idle' | 'extracting' | 'analyzing' | 'approved' | 'recapture' | 'mismatch';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_RECORD_SECONDS = 15;

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? '';
}

export function ProofVerificationModal({
  habit,
  aiProofsUsed,
  dailyAiProofLimit,
  strictMode,
  onConsumeAiQuota,
  onDisableStrictModeAndLog,
  onClose,
  onVerified,
}: ProofVerificationModalProps) {
  const [mode, setMode] = useState<ModalMode>('choose');
  const [stage, setStage] = useState<VerifyStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<CameraPermissionStatus>('prompt');
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [source, setSource] = useState<'recorded' | 'uploaded'>('recorded');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<ProofVerdict | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors during unmount
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  const clearPreview = useCallback(() => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setVideoBlob(null);
    setVerdict(null);
    setStage('idle');
    setError(null);
    setElapsedSec(0);
  }, []);

  // Reset state whenever modal opens for a habit
  useEffect(() => {
    if (!habit) {
      stopCamera();
      return;
    }
    setMode('choose');
    setCameraError(null);
    setPermissionStatus('prompt');
    setIsRequestingPermission(false);
    clearPreview();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'extracting' && stage !== 'analyzing') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [habit, stopCamera, clearPreview, onClose]);

  // Cleanup preview object URL on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [stopCamera, previewUrl]);

  // Attach live camera stream to video element when switching to recording mode
  useEffect(() => {
    if (mode === 'recording' && liveVideoRef.current && streamRef.current) {
      liveVideoRef.current.srcObject = streamRef.current;
      liveVideoRef.current.play().catch(() => {});
    }
  }, [mode]);

  if (!habit) return null;

  const expectedAction = getExpectedProofAction(habit);
  const rules = getProofRules(habit.category, habit.name, expectedAction);
  const baseXp = getHabitXp(habit);
  const isBusy = stage === 'extracting' || stage === 'analyzing';
  const quotaReached = aiProofsUsed >= dailyAiProofLimit;

  const handleRequestLiveCameraStream = async () => {
    setError(null);
    setCameraError(null);
    setIsRequestingPermission(true);

    try {
      const stream = await requestCameraStream();
      streamRef.current = stream;
      setPermissionStatus('granted');
      setIsRequestingPermission(false);
      setElapsedSec(0);
      setMode('recording');
    } catch (err) {
      const info = classifyCameraError(err);
      setIsRequestingPermission(false);
      if (info.kind === 'denied') {
        setPermissionStatus('denied');
      }
      setCameraError(info);
      setMode('permission');
    }
  };

  const handleOpenCamera = async () => {
    setError(null);
    setCameraError(null);

    const status = await queryCameraPermissionState();
    setPermissionStatus(status);

    // Always show the on-screen permission notification card first unless already granted
    if (status === 'granted') {
      await handleRequestLiveCameraStream();
      return;
    }

    setMode('permission');
  };

  const handleStartRecording = () => {
    if (!streamRef.current) return;
    setError(null);
    chunksRef.current = [];
    const mimeType = pickSupportedRecorderMime();
    try {
      const recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType })
        : new MediaRecorder(streamRef.current);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        chunksRef.current = [];
        stopCamera();
        if (blob.size === 0) {
          setError('Recorded video was empty. Please try recording for at least 2 seconds.');
          setMode('choose');
          return;
        }
        setSource('recorded');
        setVideoBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        setMode('preview');
      };

      recorder.start(250);
      setIsRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS && recorderRef.current?.state === 'recording') {
            recorderRef.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch {
      setError('Could not start video recording on this device. Please upload a video file instead.');
      stopCamera();
      setMode('choose');
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    if (!file.type.startsWith('video/')) {
      setError('Please select a valid video file (MP4 or WebM).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Video file is too large (max 50 MB). Please trim or record a shorter clip.');
      return;
    }

    stopCamera();
    clearPreview();
    setSource('uploaded');
    setVideoBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    setMode('preview');
  };

  const handleRetake = () => {
    stopCamera();
    clearPreview();
    setCameraError(null);
    setIsRequestingPermission(false);
    setMode('choose');
  };

  const handleVerify = async () => {
    if (!videoBlob || isBusy) return;
    if (quotaReached) {
      setError(
        `Daily AI proof limit reached (${aiProofsUsed}/${dailyAiProofLimit}). Switch Strict Mode OFF to log manually with 0 XP, or try again tomorrow.`
      );
      return;
    }
    setError(null);
    setVerdict(null);
    setStage('extracting');

    let extracted;
    try {
      extracted = await extractVideoFrames(videoBlob);
    } catch (err) {
      setStage('idle');
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read frames from this video. Please upload an MP4 or WebM file.'
      );
      return;
    }

    setStage('analyzing');
    try {
      const response = await fetch('/api/verify-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          habitName: habit.name,
          category: habit.category,
          difficulty: habit.difficulty,
          timeOfDay: habit.timeOfDay,
          expectedAction,
          durationSeconds: extracted.durationSeconds,
          frames: extracted.frames,
        }),
      });

      const data = (await response.json()) as Partial<ProofVerdict> & { error?: string };

      if (!response.ok) {
        setStage('idle');
        setError(data.error || 'Could not verify proof right now. Please try again.');
        return;
      }

      const finalVerdict = normalizeProofVerdict(data);
      onConsumeAiQuota();
      setVerdict(finalVerdict);

      if (finalVerdict.status === 'APPROVED' && finalVerdict.approved) {
        setStage('approved');
        onVerified({
          habitId: habit.id,
          verdict: finalVerdict,
          thumbnailDataUrl: extracted.thumbnailDataUrl,
          durationSeconds: extracted.durationSeconds,
          source,
          videoBlob,
        });
      } else if (finalVerdict.status === 'HABIT_MISMATCH') {
        setStage('mismatch');
      } else {
        setStage('recapture');
      }
    } catch {
      setStage('idle');
      setError('Network error while contacting the AI verifier. Please try again.');
    }
  };

  const handleDismiss = () => {
    stopCamera();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isBusy) handleDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proof-modal-title"
        className="animate-modal-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-[#131823] p-5 pb-7 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Proof Verification</span>
            </p>
            <h2
              id="proof-modal-title"
              className="mt-1 flex items-center gap-2 font-display text-xl font-bold text-white"
            >
              <span aria-hidden="true">{habit.emoji}</span>
              <span className="truncate">{habit.name}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {habit.category} · {habit.difficulty} · +{baseXp} base XP + up to +20 bonus XP
            </p>
            <p
              className={`mt-1 font-mono text-[11px] font-medium tabular-nums ${
                quotaReached ? 'text-rose-300' : 'text-emerald-300/90'
              }`}
              data-testid="proof-modal-quota"
            >
              AI proofs today: {aiProofsUsed}/{dailyAiProofLimit}
              {quotaReached ? ' · Limit reached' : ` · ${dailyAiProofLimit - aiProofsUsed} left`}
            </p>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            disabled={isBusy}
            aria-label="Close proof modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Rules List */}
        {stage !== 'approved' && (
          <div className="mt-4 rounded-2xl bg-[#0B0E14]/90 p-3.5">
            <p className="text-xs font-semibold text-slate-200">Verification rules</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400">
              {rules.map((rule) => (
                <li key={rule} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/70" aria-hidden="true" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Inline Error */}
        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl bg-rose-500/12 p-3 text-xs leading-relaxed text-rose-300 ring-1 ring-inset ring-rose-500/30"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Hidden File Inputs (standard upload + native mobile camera capture fallback) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          onChange={handleFileChange}
          aria-label="Upload video file"
          className="hidden"
          data-testid="proof-file-input"
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="video/*"
          capture="environment"
          onChange={handleFileChange}
          aria-label="Capture video with device camera"
          className="hidden"
          data-testid="proof-native-camera-input"
        />

        {/* Daily AI Proof Cost Guardrail Notice */}
        {quotaReached && stage !== 'approved' && (
          <div
            role="alert"
            data-testid="ai-quota-limit-banner"
            className="mt-4 rounded-2xl border border-amber-400/35 bg-amber-500/12 p-4"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-300" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-amber-100">
                  Daily AI proof limit reached ({aiProofsUsed}/{dailyAiProofLimit})
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/85">
                  To keep video verification costs within budget, free and ad-unlocked days include{' '}
                  {dailyAiProofLimit} AI verifications per day. Your quota resets tomorrow.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onDisableStrictModeAndLog(habit.id);
                    handleDismiss();
                  }}
                  data-testid="log-unverified-quota-btn"
                  className="mt-3 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-[#1A1204] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {strictMode
                    ? 'Switch Strict Mode OFF & Log Unverified (0 XP)'
                    : 'Log as Unverified (0 XP)'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mode: Choose Capture Method */}
        {mode === 'choose' && !quotaReached && (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleOpenCamera}
              data-testid="record-video-option-btn"
              className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0B0E14] p-4 text-center transition-all hover:border-emerald-400/50 hover:bg-emerald-500/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Record Video</p>
                <p className="mt-0.5 text-[11px] text-slate-400">Up to {MAX_RECORD_SECONDS}s camera clip</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0B0E14] p-4 text-center transition-all hover:border-violet-400/50 hover:bg-violet-500/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Upload Video File</p>
                <p className="mt-0.5 text-[11px] text-slate-400">MP4 or WebM (max 50 MB)</p>
              </div>
            </button>
          </div>
        )}

        {/* Mode: On-Screen Camera Permission Notification */}
        {mode === 'permission' && !quotaReached && (
          <div
            role="alertdialog"
            aria-labelledby="camera-permission-title"
            data-testid="camera-permission-prompt"
            className="mt-4 rounded-2xl border border-emerald-400/30 bg-[#0B0F17] p-4 sm:p-5"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                  cameraError
                    ? 'bg-amber-500/18 text-amber-300 ring-1 ring-inset ring-amber-400/35'
                    : 'bg-emerald-500/18 text-emerald-300 ring-1 ring-inset ring-emerald-400/35'
                }`}
              >
                {cameraError ? (
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Camera className="h-5 w-5" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
                  {cameraError ? 'Camera Access Issue' : 'Permission Required'}
                </p>
                <h3
                  id="camera-permission-title"
                  className="mt-0.5 font-display text-base font-bold text-white"
                >
                  {cameraError ? cameraError.title : 'Allow Camera Access'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  {cameraError
                    ? cameraError.message
                    : permissionStatus === 'denied'
                      ? 'Camera permission is currently blocked in your browser. Please allow camera access in your site settings, then tap Allow Camera.'
                      : 'StreakXP needs permission to use your camera to record a short proof clip for this habit. No audio is recorded.'}
                </p>
              </div>
            </div>

            {isRequestingPermission && (
              <div
                role="status"
                data-testid="camera-permission-waiting"
                className="mt-3.5 flex items-center gap-2.5 rounded-xl bg-violet-500/12 px-3 py-2.5 text-xs text-violet-200 ring-1 ring-inset ring-violet-400/30"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-300" aria-hidden="true" />
                <span>Waiting for camera permission — tap <strong>Allow</strong> in your browser notification.</span>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2">
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={handleRetake}
                  disabled={isRequestingPermission}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/[0.12] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                >
                  Not Now
                </button>

                <button
                  type="button"
                  onClick={handleRequestLiveCameraStream}
                  disabled={isRequestingPermission || cameraError?.canRetry === false}
                  data-testid="allow-camera-btn"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#06130E] transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isRequestingPermission
                      ? 'Requesting Permission...'
                      : cameraError
                        ? 'Retry Camera Permission'
                        : 'Allow Camera'}
                  </span>
                </button>
              </div>

              {cameraError && (
                <div className="grid grid-cols-1 gap-2 border-t border-white/[0.07] pt-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    data-testid="native-camera-fallback-btn"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/18"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Device Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-500/18"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload Video File</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mode: Live Camera Recording */}
        {mode === 'recording' && (
          <div className="mt-4 space-y-3.5">
            <div className="relative overflow-hidden rounded-2xl bg-black aspect-video">
              <video
                ref={liveVideoRef}
                muted
                playsInline
                autoPlay
                className="h-full w-full object-cover"
              />
              {isRecording && (
                <div className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-lg bg-black/75 px-2.5 py-1 font-mono text-xs font-semibold text-rose-300 backdrop-blur-sm tabular-nums">
                  <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                  <span>
                    {formatDuration(elapsedSec)} / {formatDuration(MAX_RECORD_SECONDS)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={handleStartRecording}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-400"
                >
                  <Video className="h-4 w-4" aria-hidden="true" />
                  <span>Start Recording</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400"
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Stop & Preview</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRetake}
                className="min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Mode: Video Preview + Verify Action */}
        {mode === 'preview' && previewUrl && (
          <div className="mt-4 space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-black aspect-video">
              <video
                src={previewUrl}
                controls
                playsInline
                data-testid="proof-preview-player"
                className="h-full w-full object-contain"
              />
            </div>

            {/* Approved Verdict Banner */}
            {stage === 'approved' && verdict && (
              <div
                data-testid="proof-verdict-approved"
                role="status"
                className="rounded-2xl bg-emerald-500/12 p-4 ring-1 ring-inset ring-emerald-500/35"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-emerald-500/25 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-emerald-200">
                        APPROVED
                      </span>
                      <p className="font-display text-base font-bold text-emerald-100">
                        +{baseXp + verdict.bonusXp} XP Awarded
                      </p>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/90">
                      {verdict.reason}
                    </p>
                    <p className="mt-2 font-mono text-[11px] text-emerald-300/90 tabular-nums">
                      Base +{baseXp} XP
                      {verdict.bonusXp > 0 ? ` · AI Bonus +${verdict.bonusXp} XP` : ''} ·{' '}
                      {verdict.confidence}% confidence
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Recapture Verdict Banner */}
            {stage === 'recapture' && verdict && (
              <div
                data-testid="proof-verdict-recapture"
                role="alert"
                className="rounded-2xl bg-amber-500/12 p-4 ring-1 ring-inset ring-amber-500/35"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-amber-500/25 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-amber-200">
                        RECAPTURE
                      </span>
                      <p className="font-display text-base font-bold text-amber-100">
                        Recapture Needed · 0 XP
                      </p>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-amber-100/90">
                      {verdict.reason}
                    </p>
                    <p className="mt-2 text-xs text-amber-200/80">
                      Please re-record in good lighting with the full activity clearly in frame.
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-amber-300/90 tabular-nums">
                      {verdict.confidence}% confidence · Streak unchanged
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Habit Mismatch Verdict Banner */}
            {stage === 'mismatch' && verdict && (
              <div
                data-testid="proof-verdict-mismatch"
                role="alert"
                className="rounded-2xl bg-rose-500/12 p-4 ring-1 ring-inset ring-rose-500/35"
              >
                <div className="flex items-start gap-3">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-rose-500/25 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-rose-200">
                        HABIT MISMATCH
                      </span>
                      <p className="font-display text-base font-bold text-rose-100">
                        Wrong Activity · 0 XP
                      </p>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-rose-100/90">
                      {verdict.reason}
                    </p>
                    <p className="mt-2 text-xs text-rose-200/85">
                      This clip doesn’t match <strong>{habit.name}</strong>. No XP was awarded and your streak was not updated.
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-rose-300/90 tabular-nums">
                      {verdict.confidence}% confidence · Streak unchanged
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            {stage === 'approved' ? (
              <button
                type="button"
                onClick={handleDismiss}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400"
              >
                <span>Done</span>
              </button>
            ) : stage === 'recapture' || stage === 'mismatch' ? (
              <div key={`actions-${stage}`} className="flex flex-col-reverse gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={isBusy}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.06] disabled:opacity-40"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Re-check Clip</span>
                </button>

                <button
                  type="button"
                  onClick={handleRetake}
                  className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                    stage === 'recapture'
                      ? 'bg-amber-500 text-[#1A1204] hover:bg-amber-400'
                      : 'bg-rose-500 text-white hover:bg-rose-400'
                  }`}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{stage === 'recapture' ? 'Re-record Proof' : 'Upload Matching Proof'}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleRetake}
                  disabled={isBusy}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.06] disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake</span>
                </button>

                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={isBusy}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#06130E] transition-all hover:bg-emerald-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {stage === 'extracting' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Extracting video frames...</span>
                    </>
                  ) : stage === 'analyzing' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying with AI...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Verify & Complete Task</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
