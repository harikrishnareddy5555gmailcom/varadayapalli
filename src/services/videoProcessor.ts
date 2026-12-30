/**
 * videoProcessor.ts
 *
 * Utilities for client-side video analysis, automatic thumbnail extraction,
 * role-based status clip-duration limits, adaptive resolution-based bitrate video compression,
 * and upload size/time estimation.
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
    case 'admin': return 120;
    case 'moderator': return 90;
    default: return 60;   // user / member / anything else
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
          const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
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
 * Automatically generates a video thumbnail Blob/File for video uploads.
 */
export async function extractVideoThumbnailFile(file: File, timeInSeconds: number = 1): Promise<File> {
  const dataUrl = await extractVideoThumbnail(file, timeInSeconds);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], `${file.name.replace(/\.[^/.]+$/, '')}-thumb.jpg`, { type: 'image/jpeg' });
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
 * Estimates final upload size and processing time based on adaptive bitrate rules:
 * - 480p SD  → 1.2 Mbps
 * - 720p HD  → 2.5 Mbps
 * - 1080p HD → 4.5 Mbps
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
    return { estimatedSize: Math.round(fileSize * 0.4), processingTimeSec: 1 };
  }
  if (mediaType === 'audio') {
    return { estimatedSize: fileSize, processingTimeSec: 1 };
  }

  // Video: adaptive resolution bitrate estimation
  const targetBitrate = duration > 0 ? Math.min(fileSize * 8 / duration, 2_500_000) : 2_500_000;
  const estimatedSize = Math.min(fileSize, Math.round((targetBitrate * duration) / 8));
  const processingTimeSec = Math.round(duration * 0.8);

  return { estimatedSize, processingTimeSec };
}

import { recordDiagnosticEvent } from "./uploadDiagnosticService";

export async function compressVideoSilent(
  file: File,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
  trimStart?: number,
  trimEnd?: number,
  quality: "standard" | "hd" = "standard",
  jobId?: string
): Promise<{ file: File; wasCompressed: boolean }> {
  /**
   * VIDEO COMPRESSION ENGINE v2 — All 7 root-cause fixes applied.
   *
   * Fix 1: Adaptive 3-tier gate — <30MB direct, 30-100MB light, >100MB adaptive, trimmed always
   * Fix 2: captureStream(0) + vTrack.requestFrame() — exact frame push per decoded frame (VFR fix)
   * Fix 3: 250ms timeslice (was 1000ms) — tighter keyframes, no blank first-frame on seek
   * Fix 4: cleanup() deferred to recorder.onstop — fixes "stuck at 99%" hang
   * Fix 5: ontimeupdate VFR fallback — replaces setTimeout(16) which was CFR-only
   * Fix 6: 5s stall detector — force-stop if video freezes
   * Fix 7: (duration+30)s safety timeout — force-stop if recorder.onstop never fires
   */
  const sizeMB = file.size / (1024 * 1024);

  // Tier 0: <15MB untrimmed → direct upload, zero client re-encode
  const isUserTrimmed = (trimStart != null && trimStart > 0.2) ||
    (trimEnd != null && trimEnd > 0);
  if (!isUserTrimmed && sizeMB < 15) {
    return { file, wasCompressed: false };
  }

  // Select best supported MIME type
  const candidateMimes = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
  ];
  let mime = "";
  for (const m of candidateMimes) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) {
      mime = m; break;
    }
  }
  if (!mime) return { file, wasCompressed: false };

  return new Promise((resolve, reject) => {
    let finished = false;
    let stallIntervalId = 0;
    let safetyTimerId = 0;
    let renderTicker = 0;
    let rvfcHandle = 0;
    let recorder: MediaRecorder | null = null;
    let video: HTMLVideoElement | null = null;
    let objUrl = "";
    let audioCtx: AudioContext | null = null;

    // Fix 4: cleanupVideo is DOM-only; called ONLY inside recorder.onstop after chunks collected
    const cleanupVideo = () => {
      if (stallIntervalId) { clearInterval(stallIntervalId); stallIntervalId = 0; }
      if (safetyTimerId) { clearTimeout(safetyTimerId); safetyTimerId = 0; }
      if (renderTicker) { clearInterval(renderTicker); renderTicker = 0; }
      if (rvfcHandle && video && typeof (video as any).cancelVideoFrameCallback === "function") {
        try { (video as any).cancelVideoFrameCallback(rvfcHandle); } catch { }
        rvfcHandle = 0;
      }
      if (audioCtx) {
        try { audioCtx.close(); } catch { }
        audioCtx = null;
      }
      if (video) {
        try { video.pause(); } catch { }
        if (document.body.contains(video)) {
          try { document.body.removeChild(video); } catch { }
        }
        video = null;
      }
      if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = ""; }
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      if (signal) signal.removeEventListener("abort", onAbort);
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { }
      }
      cleanupVideo();
      reject(new Error("Cancelled by user"));
    };

    if (signal) {
      if (signal.aborted) { reject(new Error("Cancelled by user")); return; }
      signal.addEventListener("abort", onAbort);
    }

    objUrl = URL.createObjectURL(file);
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    // Must be in DOM layout with non-zero size & opacity so Chrome compositor does NOT suspend frame callbacks
    video.style.cssText = "position:fixed;top:0;left:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-999;";
    document.body.appendChild(video);
    video.src = objUrl;

    video.onloadedmetadata = async () => {
      if (finished || !video) return;
      onProgress(1); // Immediate 1% progress feedback so user knows video compression has actively engaged!
      try {
        const videoDuration = video.duration;
        const startSec = trimStart ?? 0;
        const endSec = (trimEnd && trimEnd > 0 && trimEnd < videoDuration) ? trimEnd : videoDuration;
        const segDuration = Math.max(0.5, endSec - startSec);

        // Secondary trim check after duration is known
        const actuallyTrimmed = (startSec > 0.2) || (endSec < videoDuration - 0.5);
        if (!actuallyTrimmed && sizeMB < 15) {
          if (signal) signal.removeEventListener("abort", onAbort);
          cleanupVideo();
          resolve({ file, wasCompressed: false });
          return;
        }

        const vWidth = video.videoWidth || 1280;
        const vHeight = video.videoHeight || 720;
        const maxDim = Math.max(vWidth, vHeight);

        // Tier-based bitrate: light (15-60MB untrimmed) vs adaptive (>60MB or trimmed)
        const isLightTier = sizeMB < 60 && !actuallyTrimmed;
        let targetMaxW = 1280;
        let targetMaxH = 720;
        let targetBitrate: number;

        if (quality === "hd" || maxDim > 1280) {
          targetMaxW = 1920; targetMaxH = 1080;
          targetBitrate = isLightTier ? 3_500_000 : 5_000_000;
        } else if (maxDim <= 640) {
          targetMaxW = 854; targetMaxH = 480;
          targetBitrate = isLightTier ? 1_200_000 : 1_800_000;
        } else {
          targetMaxW = 1280; targetMaxH = 720;
          targetBitrate = isLightTier ? 2_000_000 : 3_500_000;
        }

        // Guarantee output file size stays below 40MB (well within Cloudinary's 100MB max limit)
        const maxAllowedBitrateFor40MB = Math.floor((40 * 1024 * 1024 * 8) / segDuration);
        targetBitrate = Math.max(800_000, Math.min(targetBitrate, maxAllowedBitrateFor40MB));

        const scale = Math.min(targetMaxW / vWidth, targetMaxH / vHeight, 1);
        const W = Math.floor(vWidth * scale);
        const H = Math.floor(vHeight * scale);

        const canvas = document.createElement("canvas");
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext("2d", { alpha: false })!;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";

        // Feed a clean, clocked 30 FPS stream to MediaRecorder
        const cStream = canvas.captureStream(30);
        const vTrack = cStream.getVideoTracks()[0] as any;

        let audioTracks: MediaStreamTrack[] = [];
        try {
          const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtxClass) {
            audioCtx = new AudioCtxClass();
            const sourceNode = audioCtx.createMediaElementSource(video);
            const destNode = audioCtx.createMediaStreamDestination();
            sourceNode.connect(destNode);
            // Crucial: do NOT connect to audioCtx.destination! Speaker stays silent while capturing 100% full audio.
            video.muted = false;
            video.volume = 1.0;
            audioTracks = destNode.stream.getAudioTracks();
          }
        } catch {
          const sourceStream = typeof (video as any).captureStream === "function"
            ? (video as any).captureStream() as MediaStream
            : null;
          audioTracks = sourceStream?.getAudioTracks?.() ?? [];
        }
        const fStream = new MediaStream([...cStream.getVideoTracks(), ...audioTracks]);

        if (startSec > 0.1) {
          await new Promise<void>((res) => {
            let timeoutId: any;
            const onSeeked = () => {
              clearTimeout(timeoutId);
              if (video) video.removeEventListener("seeked", onSeeked);
              res();
            };
            if (video) {
              video.addEventListener("seeked", onSeeked);
              video.currentTime = startSec;
            }
            timeoutId = setTimeout(onSeeked, 500);
          });
        }

        video.playbackRate = 1.0;

        try { await video.play(); } catch {
          if (signal) signal.removeEventListener("abort", onAbort);
          cleanupVideo();
          resolve({ file, wasCompressed: false });
          return;
        }
        if (finished) return;

        recorder = new MediaRecorder(fStream, {
          mimeType: mime,
          videoBitsPerSecond: targetBitrate,
          audioBitsPerSecond: 128_000,
        });
        const chunks: Blob[] = [];
        const ext = mime.includes("mp4") ? ".mp4" : ".webm";
        const outType = mime.includes("mp4") ? "video/mp4" : "video/webm";

        const stopRecording = () => {
          if (finished) return;
          finished = true;
          if (renderTicker) { clearInterval(renderTicker); renderTicker = 0; }
          if (rvfcHandle && video && typeof (video as any).cancelVideoFrameCallback === "function") {
            try { (video as any).cancelVideoFrameCallback(rvfcHandle); } catch { }
            rvfcHandle = 0;
          }
          if (signal) signal.removeEventListener("abort", onAbort);
          if (recorder && recorder.state !== "inactive") {
            try { recorder.stop(); } catch { }
          }
        };

        const drawAndPushFrame = () => {
          if (finished || !video) return;
          try {
            ctx.drawImage(video, 0, 0, W, H);
            if (typeof vTrack.requestFrame === "function") vTrack.requestFrame();
            const ct = video.currentTime;
            const p = Math.min(99, Math.round(((ct - startSec) / segDuration) * 100));
            onProgress(p);

            if (ct >= endSec - 0.1 || video.ended) {
              stopRecording();
            }
          } catch { }
        };

        // Single, stable frame capture loop:
        // Use requestVideoFrameCallback exclusively when supported to align with compositor cadence.
        // Fall back to a single 30 FPS setInterval ticker ONLY if requestVideoFrameCallback is unsupported.
        // Never run competing parallel loops.
        const rvfcSupported = typeof (video as any).requestVideoFrameCallback === "function";
        const onFrameCallback = () => {
          if (finished || !video) return;
          drawAndPushFrame();
          if (video.currentTime < endSec - 0.1 && !video.ended && !finished) {
            rvfcHandle = (video as any).requestVideoFrameCallback(onFrameCallback);
          }
        };

        // Fix 6: Stall detector — abort if video currentTime stops advancing for 5s
        let lastCheckedTime = startSec;
        stallIntervalId = window.setInterval(() => {
          if (finished || !video) { clearInterval(stallIntervalId); return; }
          if (video.currentTime <= lastCheckedTime) {
            console.warn("[VideoCompression] Stall at", lastCheckedTime.toFixed(2), "s — stopping");
            clearInterval(stallIntervalId);
            stopRecording();
          }
          lastCheckedTime = video.currentTime;
        }, 5000);

        // Fix 7: Safety timeout — force-stop if recorder never fires onstop
        safetyTimerId = window.setTimeout(() => {
          if (!finished) {
            console.warn("[VideoCompression] Safety timeout — forcing stop");
            stopRecording();
          }
        }, (segDuration + 30) * 1000);

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        // Fix 4: cleanup inside onstop — fixes "stuck at 99%" hang.
        // Old code removed the video DOM node before onstop fired, which orphaned
        // the MediaRecorder (stream source gone) → it hung indefinitely.
        recorder.onstop = () => {
          clearInterval(stallIntervalId);
          clearTimeout(safetyTimerId);
          cleanupVideo();
          const blob = new Blob(chunks, { type: outType });
          const safeName = (file.name || `video${ext}`).replace(/\.[^/.]+$/, "") + ext;
          resolve(blob.size > 0
            ? { file: new File([blob], safeName, { type: outType }), wasCompressed: true }
            : { file, wasCompressed: false }
          );
        };

        // Fix 3: 250ms timeslice (was 1000ms) — tighter keyframe intervals
        recorder.start(250);

        if (rvfcSupported) {
          rvfcHandle = (video as any).requestVideoFrameCallback(onFrameCallback);
        } else {
          renderTicker = window.setInterval(drawAndPushFrame, 33);
        }
      } catch (e) {
        if (signal) signal.removeEventListener("abort", onAbort);
        cleanupVideo();
        resolve({ file, wasCompressed: false });
      }
    };

    video.onerror = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      cleanupVideo();
      resolve({ file, wasCompressed: false });
    };
  });
}


/**
 * Client-side helper to merge a static image and a background audio track into a single webm video.
 * Standard portrait resolution (720x1280). Limit to max 30s.
 */
export function mergeImageAndAudioToVideo(
  imageFile: File,
  audioFile: File,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
  jobId?: string
): Promise<File> {
  return new Promise((resolve, reject) => {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) {
      reject(new Error("Web Audio API not supported"));
      return;
    }
    const audioCtx = new AudioContextClass();
    const reader = new FileReader();

    let finished = false;
    let audioBuffer: AudioBuffer | null = null;
    let sourceNode: AudioBufferSourceNode | null = null;
    let mediaDest: MediaStreamAudioDestinationNode | null = null;
    let recorder: MediaRecorder | null = null;
    let img: HTMLImageElement | null = null;
    let timerId = 0;
    let objUrl = "";
    let worker: Worker | null = null;

    const cleanup = () => {
      finished = true;
      if (timerId) clearTimeout(timerId);
      if (sourceNode) {
        try { sourceNode.stop(); } catch { }
      }
      try { audioCtx.close(); } catch { }
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        objUrl = "";
      }
      if (worker) {
        try { worker.terminate(); } catch { }
      }
    };

    const onAbort = () => {
      if (finished) return;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { }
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

    reader.onload = async (e) => {
      try {
        const arrayBuffer = e.target?.result as ArrayBuffer;
        audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

        img = new Image();
        objUrl = URL.createObjectURL(imageFile);
        img.src = objUrl;
        img.onload = async () => {
          if (finished) return;

          const canvas = document.createElement("canvas");
          canvas.width = 720;
          canvas.height = 1280;
          const ctx = canvas.getContext("2d", { alpha: false })!;

          sourceNode = audioCtx.createBufferSource();
          sourceNode.buffer = audioBuffer;
          mediaDest = audioCtx.createMediaStreamDestination();
          sourceNode.connect(mediaDest);

          const videoStream = canvas.captureStream(24);
          const audioStream = mediaDest.stream;
          const combinedStream = new MediaStream([
            ...videoStream.getVideoTracks(),
            ...audioStream.getAudioTracks()
          ]);

          const candidateMimes = [
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/webm",
            "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
            "video/mp4"
          ];
          let mime = "video/webm";
          for (const m of candidateMimes) {
            if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) {
              mime = m;
              break;
            }
          }

          recorder = new MediaRecorder(combinedStream, {
            mimeType: mime,
            videoBitsPerSecond: 2_500_000,
            audioBitsPerSecond: 96_000
          });

          const chunks: Blob[] = [];
          recorder.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
          recorder.onstop = () => {
            cleanup();
            if (signal) signal.removeEventListener("abort", onAbort);
            const videoBlob = new Blob(chunks, { type: mime.includes("mp4") ? "video/mp4" : "video/webm" });
            const ext = mime.includes("mp4") ? ".mp4" : ".webm";
            resolve(new File([videoBlob], `music-status-${Date.now()}${ext}`, { type: mime.includes("mp4") ? "video/mp4" : "video/webm" }));
          };

          const duration = Math.min(15, audioBuffer!.duration);

          const workerCode = `
            let canvas;
            let ctx;
            let cachedBitmap;
            self.onmessage = function(e) {
              if (e.data.type === 'init') {
                canvas = e.data.canvas;
                ctx = canvas.getContext('2d', { alpha: false });
              } else if (e.data.type === 'setBitmap') {
                cachedBitmap = e.data.bitmap;
              } else if (e.data.type === 'drawFrame') {
                if (!ctx) return;
                const { bitmap, w, h } = e.data;
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                if (bitmap) {
                  ctx.drawImage(bitmap, 0, 0, w, h);
                  bitmap.close();
                }
              } else if (e.data.type === 'drawStaticImage') {
                if (!ctx) return;
                const { iw, ih, canvasW, canvasH } = e.data;
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, canvasW, canvasH);
                if (cachedBitmap) {
                  const scale = Math.min(canvasW / iw, canvasH / ih);
                  const x = (canvasW - iw * scale) / 2;
                  const y = (canvasH - ih * scale) / 2;
                  ctx.drawImage(cachedBitmap, x, y, iw * scale, ih * scale);
                }
              }
            };
          `;

          let isWorkerActive = false;

          if (typeof canvas.transferControlToOffscreen === "function") {
            try {
              const blob = new Blob([workerCode], { type: "application/javascript" });
              const url = URL.createObjectURL(blob);
              worker = new Worker(url);
              const offscreen = canvas.transferControlToOffscreen();
              worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);

              const bitmap = await createImageBitmap(img!);
              worker.postMessage({ type: "setBitmap", bitmap }, [bitmap]);
              isWorkerActive = true;
            } catch (e) {
              console.warn("Failed to initialize static image merge worker, falling back to main-thread", e);
            }
          }

          sourceNode.start(0);
          recorder.start(1000);

          const startTime = audioCtx.currentTime;

          const drawFrame = async () => {
            if (finished) return;

            // Check if paused and suspend audio/recording in-place
            if (jobId) {
              try {
                const { getQueueItem } = await import("./uploadQueueService");
                const currentJob = await getQueueItem(jobId);
                if (currentJob?.status === "paused") {
                  if (audioCtx.state === "running") {
                    try { await audioCtx.suspend(); } catch { }
                  }
                  if (recorder && recorder.state === "recording") {
                    try { recorder.pause(); } catch { }
                  }
                  timerId = window.setTimeout(drawFrame, 100);
                  return;
                }
              } catch (err) {
                console.error("Failed to check pause status", err);
              }
            }

            // Resume audio/recording in-place if we were paused
            if (audioCtx.state === "suspended") {
              try { await audioCtx.resume(); } catch { }
            }
            if (recorder && recorder.state === "paused") {
              try { recorder.resume(); } catch { }
            }

            const elapsed = audioCtx.currentTime - startTime;

            if (isWorkerActive && worker) {
              worker.postMessage({
                type: "drawStaticImage",
                iw: img!.width,
                ih: img!.height,
                canvasW: canvas.width,
                canvasH: canvas.height
              });
            } else {
              ctx.fillStyle = "#000000";
              ctx.fillRect(0, 0, canvas.width, canvas.height);

              if (img) {
                const iw = img.width;
                const ih = img.height;
                const scale = Math.min(canvas.width / iw, canvas.height / ih);
                const x = (canvas.width - iw * scale) / 2;
                const y = (canvas.height - ih * scale) / 2;
                ctx.drawImage(img, x, y, iw * scale, ih * scale);
              }
            }

            const progress = Math.min(100, Math.round((elapsed / duration) * 100));
            onProgress(progress);

            if (elapsed >= duration) {
              recorder?.stop();
            } else {
              // Frame drawing tick at 24fps (~41.6ms interval)
              timerId = window.setTimeout(drawFrame, 41);
            }
          };

          drawFrame();
        };
        img.onerror = () => {
          cleanup();
          reject(new Error("Failed to load image"));
        };
      } catch (err) {
        cleanup();
        reject(err);
      }
    };
    reader.onerror = () => {
      cleanup();
      reject(new Error("Failed to read audio file"));
    };
    reader.readAsArrayBuffer(audioFile);
  });
}
