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
  quality?: "standard" | "hd", jobId?: string
): Promise<{ file: File; wasCompressed: boolean }> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let timerId = 0;
    let recorder: MediaRecorder | null = null;
    let video: HTMLVideoElement | null = null;
    let objUrl = "";

    const cleanup = () => {
      finished = true;
      if (timerId) clearTimeout(timerId);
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
       
    const isHD = quality === "hd";
    
    // WhatsApp Speed: Skip processing for small-to-medium files under 40MB
    if (!isHD && (file.size < 40 * 1024 * 1024 || !ok)) {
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
        
        const isTrimRequested = startSec > 0 || endSec < video.duration - 0.5;
        const mustCompress = file.size >= 95 * 1024 * 1024; // Cloudinary limit is 100MB
        
        if (!isTrimRequested && !mustCompress) {
          if (signal) signal.removeEventListener("abort", onAbort);
          resolve({ file, wasCompressed: false });
          return;
        }

        video.currentTime = startSec;
        video.playbackRate = 1.0; 

        try {
          await video.play();
        } catch {
          cleanup();
          resolve({ file, wasCompressed: false });
          return;
        }

        if (finished) return;

        const maxAllowedSize = 80 * 1024 * 1024; 
        const dynamicBitrate = Math.floor((maxAllowedSize * 8) / duration);
        const videoBps = Math.min(quality === "hd" ? 4_000_000 : 1_200_000, dynamicBitrate); // Standard: 1.2Mbps
        recorder = new MediaRecorder(fStream, { mimeType: mime, videoBitsPerSecond: videoBps, audioBitsPerSecond: 96_000 });
        const chunks: Blob[] = [];
        const stopRecording = () => {
          if (finished) return;
          finished = true;
          if (signal) signal.removeEventListener("abort", onAbort);
          if (timerId) clearTimeout(timerId);
          if (recorder && recorder.state !== "inactive") {
            try { recorder.stop(); } catch {}
          }
        };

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

        let worker: Worker | null = null;
        let isWorkerActive = false;

        if (typeof canvas.transferControlToOffscreen === "function") {
          try {
            const blob = new Blob([workerCode], { type: "application/javascript" });
            const url = URL.createObjectURL(blob);
            worker = new Worker(url);
            const offscreen = canvas.transferControlToOffscreen();
            worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);
            isWorkerActive = true;
          } catch (e) {
            console.warn("Failed to initialize video compressor worker, falling back to main-thread", e);
          }
        }

        let lastDraw = 0;
        const fps = 24;
        const frameInterval = 1000 / fps;
        let isProcessingFrame = false;

        const tick = async () => {
          if (finished) return;

          // Check if paused and suspend playback/recording in-place
          if (jobId) {
            try {
              const { getQueueItem } = await import("./uploadQueueService");
              const currentJob = await getQueueItem(jobId);
              if (currentJob?.status === "paused") {
                if (video && !video.paused) {
                  try { video.pause(); } catch {}
                }
                if (recorder && recorder.state === "recording") {
                  try { recorder.pause(); } catch {}
                }
                timerId = window.setTimeout(tick, 100);
                return;
              }
            } catch (err) {
              console.error("Failed to check pause status", err);
            }
          }

          // Resume playback/recording in-place if we were paused
          if (video && video.paused && !video.ended) {
            try { await video.play(); } catch {}
          }
          if (recorder && recorder.state === "paused") {
            try { recorder.resume(); } catch {}
          }

          if (video!.currentTime >= endSec - 0.3 || video!.ended) {
            stopRecording();
            return;
          }

          const now = Date.now();
          if (now - lastDraw >= frameInterval && !isProcessingFrame) {
            lastDraw = now;
            const p = Math.min(99, Math.round(((video!.currentTime - startSec) / duration) * 100));
            onProgress(p);

            if (isWorkerActive && worker) {
              isProcessingFrame = true;
              try {
                const bitmap = await createImageBitmap(video!);
                worker.postMessage({ type: 'drawFrame', bitmap, w: W, h: H }, [bitmap]);
              } catch (err) {
                ctx.drawImage(video!, 0, 0, W, H);
              } finally {
                isProcessingFrame = false;
              }
            } else {
              ctx.drawImage(video!, 0, 0, W, H);
            }
          }

          // Use background-safe setTimeout ticking (ignores browser background tab execution throttling)
          timerId = window.setTimeout(tick, 10);
        };

        recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        recorder.onstop = () => {
          cleanup();
          if (worker) {
            try { worker.terminate(); } catch {}
          }
          const blob = new Blob(chunks, { type: "video/webm" });
          const safeName = file.name || "video.webm";
          resolve(blob.size > 0 ? { file: new File([blob], safeName.replace(/\.[^/.]+$/, "") + ".webm", { type: "video/webm" }), wasCompressed: true } : { file, wasCompressed: false });
        };
        recorder.start(1000);
        tick();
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
        try { sourceNode.stop(); } catch {}
      }
      try { audioCtx.close(); } catch {}
      if (objUrl) {
        URL.revokeObjectURL(objUrl);
        objUrl = "";
      }
      if (worker) {
        try { worker.terminate(); } catch {}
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

          const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ? "video/webm;codecs=vp9,opus"
            : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ? "video/webm;codecs=vp8,opus" : "video/webm";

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
            const videoBlob = new Blob(chunks, { type: "video/webm" });
            resolve(new File([videoBlob], `music-status-${Date.now()}.webm`, { type: "video/webm" }));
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
                    try { await audioCtx.suspend(); } catch {}
                  }
                  if (recorder && recorder.state === "recording") {
                    try { recorder.pause(); } catch {}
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
              try { await audioCtx.resume(); } catch {}
            }
            if (recorder && recorder.state === "paused") {
              try { recorder.resume(); } catch {}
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
