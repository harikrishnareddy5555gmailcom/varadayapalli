/**
 * videoProcessor.ts
 *
 * Utilities for client-side video analysis, thumbnail extraction,
 * role-based status clip-duration limits, and upload size/time estimation.
 */

export interface SegmentRange {
  index: number;
  start: number;
  end: number;
}

export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  fileSize: number;
}

/**
 * Role-based maximum clip duration (seconds).
 *   user / member  → 60 s
 *   moderator      → 90 s
 *   admin          → 120 s
 *   super_admin    → 600 s  (~10 min)
 */
export function getMaxClipSeconds(role: string | null | undefined): number {
  switch (role) {
    case 'super_admin': return 600;
    case 'admin':       return 120;
    case 'moderator':   return 90;
    default:            return 60;   // user / member / anything else
  }
}

/**
 * Gets video metadata (duration, width, height) by loading the file into a temporary video element.
 */
export function getVideoMetadata(file: File): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve({
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        fileSize: file.size,
      });
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load video metadata'));
    };
  });
}

/**
 * Calculates how many segments a full video would be split into
 * if the user did NOT manually trim it (auto-split mode).
 * Used only for informational display.
 */
export function getSegmentBreakdown(duration: number, role: string): SegmentRange[] {
  const limit = getMaxClipSeconds(role);

  if (duration <= limit) {
    return [{ index: 0, start: 0, end: duration }];
  }

  const ranges: SegmentRange[] = [];
  let start = 0;
  let idx = 0;

  while (start < duration) {
    const end = Math.min(duration, start + limit);
    ranges.push({ index: idx, start, end });
    idx++;
    start = end;
  }

  return ranges;
}

/**
 * Extracts a thumbnail at a specific timestamp in seconds.
 * Returns a base64 DataURL representing the image.
 */
export function extractVideoThumbnail(file: File, timeInSeconds: number = 1): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.style.position = 'absolute';
    video.style.left = '-9999px';
    video.style.top = '-9999px';
    document.body.appendChild(video);

    const url = URL.createObjectURL(file);

    const cleanup = () => {
      try {
        video.pause();
        video.src = ''; // abort any pending network requests before revoking
        video.load();   // force browser to cancel inflight requests
        if (document.body.contains(video)) document.body.removeChild(video);
      } catch { /* ignore */ }
      URL.revokeObjectURL(url);
    };

    video.src = url;

    video.onloadeddata = () => {
      video.currentTime = Math.min(timeInSeconds, video.duration);
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(640 / video.videoWidth, 360 / video.videoHeight, 1);
        canvas.width = video.videoWidth * scale;
        canvas.height = video.videoHeight * scale;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          cleanup();
          resolve(dataUrl);
        } else {
          cleanup();
          reject(new Error('Could not get 2d context for canvas'));
        }
      } catch (e) {
        cleanup();
        reject(e);
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Failed to seek video for thumbnail'));
    };
  });
}

/**
 * Extracts multiple thumbnails spread across the video for the filmstrip.
 * Returns null entries for frames that fail to capture (caller should filter).
 */
export async function extractFilmstripThumbnails(
  file: File,
  count: number = 8
): Promise<(string | null)[]> {
  const meta = await getVideoMetadata(file);
  const thumbs: (string | null)[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i / Math.max(count - 1, 1)) * meta.duration;
    try {
      const thumb = await extractVideoThumbnail(file, t);
      thumbs.push(thumb);
    } catch {
      thumbs.push(null);
    }
  }
  return thumbs;
}

/**
 * Estimates final upload size and processing time:
 * - Compression reduces video file size by ~40-60%.
 * - Estimate processing speed based on standard CPU/browser limitations.
 */
export function estimateProcessingTime(
  fileSize: number,
  duration: number,
  mediaType: 'image' | 'video' | 'audio'
): {
  estimatedSize: number;
  processingTimeSec: number;
} {
  if (mediaType === 'image') {
    return { estimatedSize: Math.round(fileSize * 0.5), processingTimeSec: 2 };
  }
  if (mediaType === 'audio') {
    return { estimatedSize: fileSize, processingTimeSec: 1 };
  }

  // Video: canvas-based re-encoding at 2.5 Mbps
  const targetBitrate = 2_500_000;
  const estimatedSize = Math.min(fileSize, Math.round((targetBitrate * duration) / 8));
  const processingTimeSec = Math.round(duration);

  return { estimatedSize, processingTimeSec };
}

export async function compressVideoSilent(
  file: File, onProgress: (p: number) => void, signal?: AbortSignal, trimStart?: number, trimEnd?: number,
  quality?: "standard" | "hd"
): Promise<{ file: File; wasCompressed: boolean }> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let rafId = 0;
    let recorder: MediaRecorder | null = null;
    let video: HTMLVideoElement | null = null;
    let objUrl = "";

    const cleanup = () => {
      finished = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (video) {
        try { video.pause(); } catch {}
        try { document.body.removeChild(video); } catch {}
        video = null;
      }
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        objUrl = "";
      }
    };

    const onAbort = () => {
      if (finished) return;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch {}
      }
      cleanup();
      reject(new Error("Cancelled by user"));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new Error("Cancelled by user"));
        return;
      }
      signal.addEventListener("abort", onAbort);
    }

    const ok = typeof MediaRecorder !== "undefined" &&
      (MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ||
       MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ||
       MediaRecorder.isTypeSupported("video/webm"));
       
    // We will check isTrimRequested inside onloadedmetadata when we have video.duration!
    const isHD = quality === "hd";
    
    // Skip processing if: file is small, AND not forcing compression
    if (!isHD && (file.size < 10 * 1024 * 1024 || !ok)) {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve({ file, wasCompressed: false });
      return;
    }
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ? "video/webm;codecs=vp9,opus"
      : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ? "video/webm;codecs=vp8,opus" : "video/webm";
    objUrl = URL.createObjectURL(file);
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;";
    document.body.appendChild(video);
    video.src = objUrl;

    video.onloadedmetadata = async () => {
      if (finished) return;
      try {
        const scale = Math.min(1280 / video.videoWidth, 720 / video.videoHeight, 1);
        const W = Math.floor(video.videoWidth * scale), H = Math.floor(video.videoHeight * scale);
        const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext("2d", { alpha: false })!;
        const cStream = canvas.captureStream(24);
        
        const sourceStream = typeof (video as any).captureStream === "function"
          ? (video as any).captureStream() as MediaStream
          : null;
        const audioTracks = sourceStream?.getAudioTracks?.() ?? [];
        const fStream = new MediaStream([...cStream.getVideoTracks(), ...audioTracks]);

        const startSec = trimStart ?? 0;
        const endSec = trimEnd && trimEnd > 0 ? trimEnd : video.duration;
        const duration = endSec - startSec;
        
        // Check if an actual trim was requested
        const isTrimRequested = startSec > 0 || endSec < video.duration - 0.5;
        
        // Fast upload bypass: if no trim, just upload the original file instantly!
        if (!isTrimRequested) {
          if (signal) signal.removeEventListener("abort", onAbort);
          resolve({ file, wasCompressed: false });
          return;
        }

        video.currentTime = startSec;

        try {
          await video.play();
        } catch {
          cleanup();
          resolve({ file, wasCompressed: false });
          return;
        }

        if (finished) return;

        // Use lower bitrate for standard quality, higher for hd trim-only
        const videoBps = quality === "hd" ? 6_000_000 : 2_500_000;
        recorder = new MediaRecorder(fStream, { mimeType: mime, videoBitsPerSecond: videoBps, audioBitsPerSecond: 96_000 });
        const chunks: Blob[] = [];
        const stopRecording = () => {
          if (finished) return;
          finished = true;
          if (signal) signal.removeEventListener("abort", onAbort);
          if (rafId) cancelAnimationFrame(rafId);
          if (recorder && recorder.state !== "inactive") {
            try { recorder.stop(); } catch {}
          }
        };

        let lastDraw = 0;
        const updateProgress = () => {
          if (finished) return;
          const now = Date.now();
          if (now - lastDraw >= 33) {
            lastDraw = now;
            const p = Math.min(99, Math.round(((video!.currentTime - startSec) / duration) * 100));
            onProgress(p);
            ctx.drawImage(video!, 0, 0, W, H);
          }
          if (video!.currentTime >= endSec || video!.ended) {
            stopRecording();
          } else {
            rafId = requestAnimationFrame(updateProgress);
          }
        };

        recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        recorder.onstop = () => {
          cleanup();
          const blob = new Blob(chunks, { type: "video/webm" });
          const safeName = file.name || "video.webm";
          resolve(blob.size > 0 ? { file: new File([blob], safeName.replace(/\.[^/.]+$/, "") + ".webm", { type: "video/webm" }), wasCompressed: true } : { file, wasCompressed: false });
        };
        recorder.start(1000);
        rafId = requestAnimationFrame(updateProgress);
      } catch (e) {
        cleanup();
        resolve({ file, wasCompressed: false });
      }
    };
    video.onerror = () => {
      cleanup();
      resolve({ file, wasCompressed: false });
    };
  });
}
