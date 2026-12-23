export type CameraErrorKind =
  | 'denied'
  | 'not_found'
  | 'in_use'
  | 'insecure_context'
  | 'iframe_blocked'
  | 'unsupported'
  | 'unknown';

export interface CameraErrorInfo {
  kind: CameraErrorKind;
  title: string;
  message: string;
  androidHint?: string;
  canRetry: boolean;
}

export interface CameraIframeContext {
  inIframe: boolean;
  isCrossOrigin: boolean;
  cameraPolicyBlocked: boolean;
}

export type CameraPermissionStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface CameraClassifyOptions {
  iframeContext?: CameraIframeContext;
}

/**
 * Safely detects whether the app is running inside a (cross-origin) preview iframe
 * and whether the iframe's Permissions Policy explicitly disables camera access.
 */
export function detectCameraIframeContext(): CameraIframeContext {
  if (typeof window === 'undefined') {
    return { inIframe: false, isCrossOrigin: false, cameraPolicyBlocked: false };
  }

  let inIframe = false;
  let isCrossOrigin = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
    isCrossOrigin = true;
  }

  if (inIframe && !isCrossOrigin) {
    try {
      // Accessing window.top.location.origin throws SecurityError across origins
      void window.top?.location.origin;
    } catch {
      isCrossOrigin = true;
    }
  }

  let cameraPolicyBlocked = false;
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (typeof policy?.allowsFeature === 'function') {
      cameraPolicyBlocked = policy.allowsFeature('camera') === false;
    }
  } catch {
    // Ignore unsupported Permissions Policy inspection
  }

  return { inIframe, isCrossOrigin, cameraPolicyBlocked };
}

/**
 * Classifies MediaDevices getUserMedia errors into accurate, actionable user feedback
 * tailored for Android (App Info -> Permissions -> Camera), mobile web, and sandboxed preview iframes.
 */
export function classifyCameraError(
  error: unknown,
  options?: CameraClassifyOptions
): CameraErrorInfo {
  const errObj = error as { name?: string; message?: string } | null | undefined;
  const name = typeof errObj?.name === 'string' ? errObj.name : '';
  const iframeCtx = options?.iframeContext;
  const blockedByIframe =
    iframeCtx?.cameraPolicyBlocked ||
    (iframeCtx?.isCrossOrigin &&
      (name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError' ||
        name === 'NotSupportedError'));

  if (name === 'IframeSandboxedError' || blockedByIframe) {
    return {
      kind: 'iframe_blocked',
      title: 'Open in full browser / Android app for live camera',
      message:
        'This preview frame restricts live camera access for security. Open StreakXP in your full browser or the Android app to use the live camera, or record with Open Device Camera / Upload Video File below.',
      canRetry: false,
    };
  }

  if (name === 'InsecureContextError') {
    return {
      kind: 'insecure_context',
      title: 'Secure connection (HTTPS) required',
      message:
        'Live camera access requires HTTPS (or localhost). Open StreakXP over HTTPS or in the Android app, or use Open Device Camera / Upload Video File below.',
      canRetry: false,
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      kind: 'denied',
      title: 'Camera permission denied',
      message:
        'Tap Retry Camera Permission and choose "While using the app" — or allow camera access in your browser site settings (lock/camera icon in the address bar).',
      androidHint: 'Android: Settings → Apps → StreakXP → Permissions → Camera → Allow only while using the app.',
      canRetry: true,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      kind: 'not_found',
      title: 'No camera detected',
      message:
        'No connected camera was found on this device. Use Open Device Camera on Android/mobile or upload an MP4/WebM video file below.',
      canRetry: true,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      kind: 'in_use',
      title: 'Camera is currently in use',
      message:
        'Another app or browser tab is holding the camera. Close it, then tap Retry Camera Permission or use Upload Video File below.',
      androidHint: 'Android: Close background camera/video-call apps, then reopen StreakXP.',
      canRetry: true,
    };
  }

  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return {
      kind: 'unsupported',
      title: 'Open in full browser / Android app for live camera',
      message:
        'This browser view does not support live camera capture. Open StreakXP in Chrome/full browser or the Android app, or use Open Device Camera / Upload Video File below.',
      canRetry: false,
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      kind: 'unsupported',
      title: 'Camera mode not supported',
      message:
        'Your device camera rejected the rear-camera settings. Tap Retry Camera Permission to connect with default camera settings.',
      canRetry: true,
    };
  }

  return {
    kind: 'unknown',
    title: 'Could not open camera',
    message:
      'Something prevented the camera from starting. Tap Retry Camera Permission, or use Open Device Camera / Upload Video File below.',
    canRetry: true,
  };
}

/**
 * Returns progressive getUserMedia constraints starting with the rear mobile
 * camera request and falling back cleanly for devices with only a front webcam.
 */
export function getCameraConstraintAttempts(): MediaStreamConstraints[] {
  return [
    {
      video: { facingMode: 'environment' },
      audio: false,
    },
    {
      video: { facingMode: 'user' },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];
}

/** Returns true when the browser allows getUserMedia on this origin (HTTPS or localhost). */
export function isCameraSecureContext(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.isSecureContext === true) return true;
  const host = window.location?.hostname?.toLowerCase() ?? '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/** Safely stops every active track on a MediaStream. */
export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    });
  } catch {
    // Ignore stream errors
  }
}

/** Safely checks current browser camera permission state without throwing in older browsers/WebViews. */
export async function queryCameraPermissionState(): Promise<CameraPermissionStatus> {
  if (!isCameraSecureContext()) {
    return 'unsupported';
  }
  const iframeCtx = detectCameraIframeContext();
  if (iframeCtx.cameraPolicyBlocked) {
    return 'unsupported';
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }
  if (!navigator.permissions?.query) {
    return 'prompt';
  }
  try {
    const result = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (result.state === 'granted' || result.state === 'denied' || result.state === 'prompt') {
      return result.state;
    }
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

/**
 * Attempts to acquire a camera MediaStream synchronously from inside a user tap gesture
 * (no prior awaits before calling getUserMedia). Falls back only on hardware constraint errors.
 */
export function requestCameraStream(): Promise<MediaStream> {
  const iframeCtx = detectCameraIframeContext();
  if (iframeCtx.cameraPolicyBlocked) {
    const err = new Error('Camera is blocked by the preview frame policy.');
    err.name = 'IframeSandboxedError';
    return Promise.reject(err);
  }

  if (!isCameraSecureContext()) {
    const err = new Error('Camera access requires HTTPS.');
    err.name = 'InsecureContextError';
    return Promise.reject(err);
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error('MediaDevices getUserMedia is unavailable.');
    err.name = 'NotSupportedError';
    return Promise.reject(err);
  }

  const attempts = getCameraConstraintAttempts();

  const tryAttempt = async (index: number, initialPromise?: Promise<MediaStream>): Promise<MediaStream> => {
    let lastError: unknown = null;
    for (let i = index; i < attempts.length; i += 1) {
      try {
        return i === index && initialPromise
          ? await initialPromise
          : await navigator.mediaDevices.getUserMedia(attempts[i]);
      } catch (err) {
        lastError = err;
        const info = classifyCameraError(err, { iframeContext: iframeCtx });
        if (
          info.kind === 'denied' ||
          info.kind === 'in_use' ||
          info.kind === 'not_found' ||
          info.kind === 'insecure_context' ||
          info.kind === 'iframe_blocked'
        ) {
          throw err;
        }
        if (info.kind === 'unsupported' && (err as { name?: string })?.name === 'SecurityError') {
          throw err;
        }
      }
    }
    throw lastError ?? new Error('Unable to acquire camera stream.');
  };

  // Trigger the first getUserMedia call synchronously inside the user's tap gesture
  const firstPromise = navigator.mediaDevices.getUserMedia(attempts[0]);
  return tryAttempt(0, firstPromise);
}
