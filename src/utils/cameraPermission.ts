export type CameraErrorKind = 'denied' | 'not_found' | 'in_use' | 'unsupported' | 'unknown';

export interface CameraErrorInfo {
  kind: CameraErrorKind;
  title: string;
  message: string;
  canRetry: boolean;
}

export type CameraPermissionStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

/**
 * Classifies MediaDevices getUserMedia errors into accurate, actionable user feedback
 * instead of conflating denied permissions with missing hardware.
 */
export function classifyCameraError(error: unknown): CameraErrorInfo {
  const errObj = error as { name?: string; message?: string } | null | undefined;
  const name = typeof errObj?.name === 'string' ? errObj.name : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      kind: 'denied',
      title: 'Camera permission blocked',
      message:
        'Please allow camera access in your browser site settings (tap the lock/camera icon in the address bar) and click Retry, or use Upload Video File below.',
      canRetry: true,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      kind: 'not_found',
      title: 'No camera detected',
      message:
        'We could not find a connected camera on this device. You can open your phone camera or upload an MP4/WebM video instead.',
      canRetry: true,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      kind: 'in_use',
      title: 'Camera is busy',
      message:
        'Another app or browser tab is currently using your camera. Close it and tap Retry to continue.',
      canRetry: true,
    };
  }

  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return {
      kind: 'unsupported',
      title: 'Camera blocked in this view',
      message:
        'This browser context restricts live camera access. Try opening the app in a secure tab (HTTPS) or use the device camera / video upload option below.',
      canRetry: false,
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      kind: 'unsupported',
      title: 'Camera mode not supported',
      message:
        'Your camera did not support the requested resolution. Tap Retry to connect using default camera settings.',
      canRetry: true,
    };
  }

  return {
    kind: 'unknown',
    title: 'Could not open camera',
    message:
      'Something prevented the camera from starting. Tap Retry, or upload an MP4/WebM video file instead.',
    canRetry: true,
  };
}

/**
 * Returns progressive getUserMedia constraints from rear mobile camera down to generic
 * laptop/desktop webcam so devices without an environment camera still connect cleanly.
 */
export function getCameraConstraintAttempts(): MediaStreamConstraints[] {
  return [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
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

/** Safely checks current browser camera permission state without throwing in older browsers/iframes. */
export async function queryCameraPermissionState(): Promise<CameraPermissionStatus> {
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
 * Attempts to acquire a camera MediaStream using progressive fallback constraints.
 * Only throws immediately on explicit permission denial or security block.
 */
export async function requestCameraStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error('MediaDevices getUserMedia is unavailable.');
    err.name = 'NotSupportedError';
    throw err;
  }

  const attempts = getCameraConstraintAttempts();
  let lastError: unknown = null;

  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const info = classifyCameraError(err);
      if (info.kind === 'denied' || info.kind === 'in_use' || info.kind === 'not_found') {
        throw err;
      }
      if (info.kind === 'unsupported' && (err as { name?: string })?.name === 'SecurityError') {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Unable to acquire camera stream.');
}
