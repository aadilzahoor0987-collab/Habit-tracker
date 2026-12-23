import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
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
  detectCameraIframeContext,
  isCameraSecureContext,
  requestCameraStream,
  stopMediaStream,
  type CameraErrorInfo,
  type CameraIframeContext,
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
const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/3gpp',
]);
const ALLOWED_VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|3gp)$/i;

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

function isAllowedVideoFile(file: File): boolean {
  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (ALLOWED_VIDEO_MIMES.has(mime)) return true;
  if (!mime && ALLOWED_VIDEO_EXT_RE.test(file.name)) return true;
  return false;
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
  const [iframeContext, setIframeContext] = useState<CameraIframeContext>(() =>
    detectCameraIframeContext()
  );
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [livePreviewError, setLivePreviewError] = useState<string | null>(null);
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

  // Refs keep event listeners and unmount cleanup decoupled from unstable parent callbacks
  const onCloseRef = useRef(onClose);
  const isBusyRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);
  const activeHabitId = habit?.id ?? null;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    isBusyRef.current = stage === 'extracting' || stage === 'analyzing';
  }, [stage]);

  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    if (streamRef.current) {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      try {
        liveVideoRef.current.pause();
        liveVideoRef.current.srcObject = null;
      } catch {
        // Ignore detach errors
      }
    }
    setIsRecording(false);
    setLivePreviewError(null);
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

  // Reset modal state strictly when the selected habit changes (never on parent re-render)
  useEffect(() => {
    stopCamera();
    clearPreview();
    setMode('choose');
    setCameraError(null);
    setIframeContext(detectCameraIframeContext());
    setIsRequestingPermission(false);
    setLivePreviewError(null);
  }, [activeHabitId, stopCamera, clearPreview]);

  // Escape key & leaving-tab/page cleanup while modal is open
  useEffect(() => {
    if (!activeHabitId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusyRef.current) {
        stopCamera();
        onCloseRef.current();
      }
    };
    const onVisibilityOrPageHide = () => {
      if (document.visibilityState === 'hidden') {
        stopCamera();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pagehide', stopCamera);
    document.addEventListener('visibilitychange', onVisibilityOrPageHide);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pagehide', stopCamera);
      document.removeEventListener('visibilitychange', onVisibilityOrPageHide);
    };
  }, [activeHabitId, stopCamera]);

  // Unmount-only teardown for any active stream or preview object URL
  useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [stopCamera]);

  // Attach live MediaStream cleanly when entering recording mode and await play()
  useEffect(() => {
    if (mode !== 'recording') return;
    const videoEl = liveVideoRef.current;
    const stream = streamRef.current;
    if (!videoEl || !stream) return;

    let cancelled = false;
    setLivePreviewError(null);
    videoEl.srcObject = stream;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.autoplay = true;

    const startPlayback = async () => {
      try {
        await videoEl.play();
      } catch {
        if (!cancelled) {
          setLivePreviewError(
            'Live camera preview could not autoplay. Tap Start Recording or switch to Open Device Camera / Upload Video File.'
          );
        }
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
    };
  }, [mode]);

  if (!habit) return null;

  const expectedAction = getExpectedProofAction(habit);
  const rules = getProofRules(habit.category, habit.name, expectedAction);
  const baseXp = getHabitXp(habit);
  const isBusy = stage === 'extracting' || stage === 'analyzing';
  const quotaReached = aiProofsUsed >= dailyAiProofLimit;

  // Trigger getUserMedia synchronously inside the "While using the app" tap gesture (zero prior awaits)
  const handleAllowCameraTap = () => {
    setError(null);
    setCameraError(null);
    setLivePreviewError(null);
    setIsRequestingPermission(true);

    const currentIframeCtx = detectCameraIframeContext();
    setIframeContext(currentIframeCtx);

    requestCameraStream()
      .then((stream) => {
        streamRef.current = stream;
        setIsRequestingPermission(false);
        setElapsedSec(0);
        setMode('recording');
      })
      .catch((err: unknown) => {
        stopCamera();
        const info = classifyCameraError(err, { iframeContext: currentIframeCtx });
        setIsRequestingPermission(false);
        setCameraError(info);
        setMode('permission');
      });
  };

  // Always show the native-style permission bottom sheet before requesting the camera
  const handleOpenCameraPrompt = () => {
    stopCamera();
    setError(null);
    setLivePreviewError(null);

    const currentIframeCtx = detectCameraIframeContext();
    setIframeContext(currentIframeCtx);

    if (currentIframeCtx.cameraPolicyBlocked) {
      const err = new Error('Camera is blocked in preview iframe.');
      err.name = 'IframeSandboxedError';
      setCameraError(classifyCameraError(err, { iframeContext: currentIframeCtx }));
    } else if (!isCameraSecureContext()) {
      const err = new Error('Insecure context');
      err.name = 'InsecureContextError';
      setCameraError(classifyCameraError(err, { iframeContext: currentIframeCtx }));
    } else if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const err = new Error('Unsupported');
      err.name = 'NotSupportedError';
      setCameraError(classifyCameraError(err, { iframeContext: currentIframeCtx }));
    } else {
      setCameraError(null);
    }
    setMode('permission');
  };

  const handleOpenFileUpload = () => {
    stopCamera();
    setError(null);
    setCameraError(null);
    fileInputRef.current?.click();
  };

  const handleOpenNativeCamera = () => {
    stopCamera();
    setError(null);
    setCameraError(null);
    nativeCameraInputRef.current?.click();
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
      setError('Could not start video recording on this device. Please use Open Device Camera or Upload Video File.');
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

    if (!isAllowedVideoFile(file)) {
      setError('Please select a supported video file (MP4, WebM, MOV, or 3GP).');
      return;
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      setError('Video file must be non-empty and under 50 MB. Please trim or record a shorter clip.');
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
      // Frames are sampled locally in the browser; the raw video file never leaves the device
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

  const showDeadLoopFreeFallbacks = Boolean(cameraError);
  const canRetryLiveCamera = cameraError ? cameraError.canRetry : true;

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

        {/* Hidden File Inputs (standard upload + native Android/mobile camera capture fallback) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/3gpp"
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
          aria-label="Open Device Camera"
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
          <div className="mt-5 space-y-2.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleOpenCameraPrompt}
                data-testid="record-video-option-btn"
                className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0B0E14] p-4 text-center transition-all hover:border-emerald-400/50 hover:bg-emerald-500/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <Camera className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">Allow Camera</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Record up to {MAX_RECORD_SECONDS}s clip</p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleOpenFileUpload}
                className="flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0B0E14] p-4 text-center transition-all hover:border-violet-400/50 hover:bg-violet-500/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">Upload Video File</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">MP4, WebM, MOV, or 3GP (max 50 MB)</p>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenNativeCamera}
              data-testid="choose-native-camera-btn"
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-emerald-400/35 hover:bg-emerald-500/8 hover:text-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Video className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>Open Device Camera (Android / Mobile native app)</span>
            </button>
          </div>
        )}

        {/* Mode: Native-Style Android Permission Bottom Sheet */}
        {mode === 'permission' && !quotaReached && (
          <div
            role="alertdialog"
            aria-labelledby="camera-permission-title"
            data-testid="camera-permission-prompt"
            className="mt-4 rounded-3xl border border-white/[0.12] bg-[#0B0F17] p-5 shadow-xl"
          >
            {/* Native drag handle accent */}
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/[0.14]" aria-hidden="true" />

            <div className="flex flex-col items-center text-center">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-full ${
                  cameraError?.kind === 'iframe_blocked'
                    ? 'bg-violet-500/18 text-violet-300 ring-1 ring-inset ring-violet-400/40'
                    : cameraError
                      ? 'bg-amber-500/18 text-amber-300 ring-1 ring-inset ring-amber-400/35'
                      : 'bg-emerald-500/18 text-emerald-300 ring-1 ring-inset ring-emerald-400/35'
                }`}
              >
                {cameraError?.kind === 'iframe_blocked' ? (
                  <ExternalLink className="h-5 w-5" aria-hidden="true" />
                ) : cameraError ? (
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Camera className="h-5 w-5" aria-hidden="true" />
                )}
              </div>

              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-300">
                {cameraError?.kind === 'iframe_blocked'
                  ? 'Preview Frame Sandbox'
                  : cameraError
                    ? 'Camera Access Issue'
                    : 'Allow Camera'}
              </p>

              <h3
                id="camera-permission-title"
                className="mt-1 font-display text-lg font-bold leading-snug text-white"
              >
                {cameraError
                  ? cameraError.title
                  : 'Allow StreakXP to take pictures and record video?'}
              </h3>

              <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-300">
                {cameraError ? (
                  cameraError.message
                ) : (
                  <>
                    Camera access is needed only for <strong>{habit.name}</strong> verification. Audio is never recorded, and raw video stays on your device.
                  </>
                )}
              </p>

              {cameraError?.androidHint && (
                <p
                  data-testid="camera-android-hint"
                  className="mt-2.5 w-full rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] leading-relaxed text-slate-300 ring-1 ring-inset ring-white/[0.08]"
                >
                  {cameraError.androidHint}
                </p>
              )}

              {!cameraError && iframeContext.isCrossOrigin && (
                <p
                  data-testid="camera-iframe-soft-notice"
                  className="mt-2.5 w-full rounded-xl bg-violet-500/10 px-3 py-2 text-[11px] leading-relaxed text-violet-200 ring-1 ring-inset ring-violet-400/25"
                >
                  Running inside a preview frame. If live camera is restricted here, open StreakXP in your full browser or the Android app — or use <strong>Open Device Camera</strong> below.
                </p>
              )}
            </div>

            {isRequestingPermission && (
              <div
                role="status"
                data-testid="camera-permission-waiting"
                className="mt-4 flex items-center gap-2.5 rounded-xl bg-violet-500/12 px-3 py-2.5 text-xs text-violet-200 ring-1 ring-inset ring-violet-400/30"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-300" aria-hidden="true" />
                <span>Waiting for Android / browser permission — tap <strong>While using the app</strong> or <strong>Allow</strong>.</span>
              </div>
            )}

            {/* Native stacked action buttons when healthy/retryable; avoid dead retry loop when sandboxed */}
            <div className="mt-5 flex flex-col gap-2">
              {canRetryLiveCamera && (
                <button
                  type="button"
                  onClick={handleAllowCameraTap}
                  disabled={isRequestingPermission}
                  data-testid="while-using-app-btn"
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-[#06130E] transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isRequestingPermission
                      ? 'Requesting Camera...'
                      : cameraError
                        ? 'Retry Camera Permission'
                        : 'While using the app'}
                  </span>
                </button>
              )}

              {showDeadLoopFreeFallbacks && (
                <div
                  className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${
                    canRetryLiveCamera ? 'border-t border-white/[0.08] pt-2.5' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={handleOpenNativeCamera}
                    data-testid="native-camera-fallback-btn"
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold transition-colors ${
                      canRetryLiveCamera
                        ? 'border border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                        : 'bg-emerald-500 text-[#06130E] hover:bg-emerald-400'
                    }`}
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                    <span>Open Device Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenFileUpload}
                    data-testid="upload-video-fallback-btn"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-violet-400/35 bg-violet-500/12 px-3 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-500/20"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Upload Video File</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleRetake}
                disabled={isRequestingPermission}
                data-testid="dont-allow-camera-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-40"
              >
                {cameraError?.kind === 'iframe_blocked' ? 'Back' : "Don't allow"}
              </button>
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

            {livePreviewError && (
              <p role="alert" className="text-xs leading-relaxed text-amber-300">
                {livePreviewError}
              </p>
            )}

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
                  <span>Stop &amp; Preview</span>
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
                      <span>Verify &amp; Complete Task</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Synced Privacy & Status Guide */}
        {stage !== 'approved' && (
          <div
            data-testid="camera-privacy-disclosure"
            className="mt-4 rounded-2xl border border-white/[0.07] bg-[#0B0E14]/75 p-3.5 text-[11px] leading-relaxed text-slate-400"
          >
            <p className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
              <Lock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Privacy &amp; Status Guide</span>
            </p>
            <p className="mt-1">
              Camera access only starts when you choose <strong>Allow Camera</strong> and tap <strong>While using the app</strong> (or <strong>Retry Camera Permission</strong> after updating permissions). Audio is never recorded, and raw videos are never saved permanently — up to 4 temporary frames are sampled locally, checked once on the server, and discarded immediately. You can also use <strong>Open Device Camera</strong> or <strong>Upload Video File</strong> anytime.
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-1.5 border-t border-white/[0.06] pt-2.5 sm:grid-cols-3">
              <div>
                <span className="font-mono text-[10px] font-bold text-emerald-300">APPROVED</span>
                <p className="text-[10px] text-slate-400">Task clearly shown. Unlocks XP &amp; streak.</p>
              </div>
              <div>
                <span className="font-mono text-[10px] font-bold text-amber-300">RECAPTURE</span>
                <p className="text-[10px] text-slate-400">Dark, blurry, or cut off. 0 XP; retry clip.</p>
              </div>
              <div>
                <span className="font-mono text-[10px] font-bold text-rose-300">HABIT_MISMATCH</span>
                <p className="text-[10px] text-slate-400">Wrong activity shown. 0 XP; streak unchanged.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
