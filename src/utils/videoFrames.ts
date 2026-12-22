export interface ExtractedFramesResult {
  frames: string[];
  thumbnailDataUrl: string;
  durationSeconds: number;
}

const FRAME_POSITIONS = [0.12, 0.38, 0.64, 0.88];

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Timed out while reading video frames.'));
    }, 6000);

    const onSeeked = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error('Could not decode this video frame.'));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    try {
      video.currentTime = Math.max(0, timeSec);
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error('Seeking failed.'));
    }
  });
}

function captureCanvasFrame(
  video: HTMLVideoElement,
  maxWidth: number,
  quality: number
): string {
  const sourceW = video.videoWidth || 640;
  const sourceH = video.videoHeight || 360;
  const scale = sourceW > maxWidth ? maxWidth / sourceW : 1;
  const targetW = Math.max(120, Math.round(sourceW * scale));
  const targetH = Math.max(90, Math.round(sourceH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable for frame extraction.');
  }
  ctx.drawImage(video, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Samples up to 4 evenly spaced JPEG keyframes from a recorded or uploaded video
 * plus a compact thumbnail suitable for storing in localStorage Proof Vault.
 */
export async function extractVideoFrames(blobOrFile: Blob): Promise<ExtractedFramesResult> {
  const objectUrl = URL.createObjectURL(blobOrFile);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('Could not load video metadata. Try a shorter MP4 or WebM clip.'));
      }, 8000);

      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Unsupported or corrupted video file. Please upload MP4 or WebM.'));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };

      if (video.readyState >= 2) {
        cleanup();
        resolve();
        return;
      }
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.load();
    });

    const rawDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const durationSeconds = Math.max(1, Math.round(rawDuration));
    const safeMaxSeek = Math.max(0.05, rawDuration - 0.08);
    const frames: string[] = [];

    if (rawDuration < 0.8 || !Number.isFinite(video.duration)) {
      frames.push(captureCanvasFrame(video, 480, 0.72));
    } else {
      for (const ratio of FRAME_POSITIONS) {
        try {
          await seekVideo(video, Math.min(safeMaxSeek, rawDuration * ratio));
          frames.push(captureCanvasFrame(video, 480, 0.72));
        } catch {
          // Skip unreadable individual frame if we already have usable frames
        }
      }
      if (frames.length === 0) {
        frames.push(captureCanvasFrame(video, 480, 0.72));
      }
    }

    // Build compact thumbnail for Proof Vault persistence
    const thumbnailDataUrl = captureCanvasFrame(video, 320, 0.66);

    return { frames, thumbnailDataUrl, durationSeconds };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
