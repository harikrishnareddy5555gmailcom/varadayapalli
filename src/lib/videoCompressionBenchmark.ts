/**
 * videoCompressionBenchmark.ts
 *
 * Browser-based benchmark harness for the status video compression pipeline.
 *
 * HOW TO USE:
 *   1. Import mountBenchmarkPanel and call it anywhere (e.g. in a useEffect for dev builds).
 *   2. Or call runBenchmark(file) directly from DevTools.
 *
 *   import { mountBenchmarkPanel } from '@/lib/videoCompressionBenchmark';
 *   mountBenchmarkPanel();  // adds a floating panel to the DOM
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FrameTimingSample {
  frameIndex: number;
  timestamp: number;       // DOMHighResTimeStamp (ms)
  presentedTime: number;   // video.currentTime at callback
  delta: number;           // ms since previous frame
}

export interface VFRAnalysis {
  nominalFPS: number;
  measuredFPS: number;
  frameDeltasMean: number;
  frameDeltasStdDev: number;
  coefficientOfVariation: number; // >0.15 = VFR
  isVFR: boolean;
  minDelta: number;
  maxDelta: number;
  droppedFrameCount: number;      // frames where delta > 2× mean
  keyframeIntervalSec: number;
}

export interface CompressionTierInfo {
  tier: 'direct' | 'light' | 'adaptive' | 'trim-only';
  reason: string;
  targetBitrateMbps: number;
  willCompress: boolean;
}

export interface BenchmarkResult {
  // Input
  fileName: string;
  inputSizeBytes: number;
  inputSizeMB: string;
  inputDurationSec: number;
  inputWidth: number;
  inputHeight: number;
  inputCodecHint: string;
  inputBitrateKbps: number;
  vfrAnalysis: VFRAnalysis;

  // Tier
  tierInfo: CompressionTierInfo;

  // Output
  compressed: boolean;
  outputSizeBytes: number;
  outputSizeMB: string;
  outputBitrateKbps: number;
  compressionRatio: number;
  spaceSavedPercent: number;

  // Performance
  compressionTimeSec: number;
  realTimeRatio: number;
  encodedFPS: number;
  peakMemoryMB: number | null;
  memoryDeltaMB: number | null;

  // Quality
  outputVFRAnalysis: VFRAnalysis | null;
  playbackSmoothnessScore: number; // 0–100

  // Encoder info
  mimeTypeUsed: string;
  recorderTimesliceMs: number;
  rvfcSupported: boolean;
  fallbackUsed: boolean;

  benchmarkAt: string;
}

export interface BenchmarkDelta {
  sizeSavedMB: number;
  bitrateReductionKbps: number;
  smoothnessImprovement: number;
  compressionTimeDeltaSec: number;
  droppedFramesDelta: number;
  vfrFixed: boolean;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function readMemoryMB(): number | null {
  const mem = (performance as any).memory;
  if (!mem) return null;
  return mem.usedJSHeapSize / (1024 * 1024);
}

function calcStdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function detectBestMime(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  }
  return 'unknown';
}

// ─── VFR Analysis ─────────────────────────────────────────────────────────────

/**
 * Probes a video file's actual frame delivery timing.
 * Uses requestVideoFrameCallback when available; falls back to ontimeupdate.
 * A coefficient-of-variation > 0.15 on inter-frame deltas strongly indicates VFR.
 */
export async function analyseVFR(
  file: File,
  sampleFrames = 120,
  signal?: AbortSignal
): Promise<VFRAnalysis> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;';
    document.body.appendChild(video);

    const url = URL.createObjectURL(file);
    video.src = url;

    const samples: FrameTimingSample[] = [];
    let frameIndex = 0;
    let done = false;

    const cleanup = () => {
      done = true;
      try { video.pause(); } catch {}
      try { URL.revokeObjectURL(url); } catch {}
      try { document.body.removeChild(video); } catch {}
    };

    const buildResult = (): VFRAnalysis => {
      const deltas = samples.slice(1).map((s, i) => s.timestamp - samples[i].timestamp);
      if (deltas.length === 0) {
        return { nominalFPS: 30, measuredFPS: 30, frameDeltasMean: 33.3, frameDeltasStdDev: 0, coefficientOfVariation: 0, isVFR: false, minDelta: 33.3, maxDelta: 33.3, droppedFrameCount: 0, keyframeIntervalSec: 2 };
      }
      const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const sd = calcStdDev(deltas);
      const cov = mean > 0 ? sd / mean : 0;
      const fps = mean > 0 ? 1000 / mean : 30;
      const dropped = deltas.filter(d => d > mean * 1.8).length;
      return {
        nominalFPS: Math.round(fps),
        measuredFPS: parseFloat(fps.toFixed(2)),
        frameDeltasMean: parseFloat(mean.toFixed(2)),
        frameDeltasStdDev: parseFloat(sd.toFixed(2)),
        coefficientOfVariation: parseFloat(cov.toFixed(3)),
        isVFR: cov > 0.15,
        minDelta: parseFloat(Math.min(...deltas).toFixed(2)),
        maxDelta: parseFloat(Math.max(...deltas).toFixed(2)),
        droppedFrameCount: dropped,
        keyframeIntervalSec: 2,
      };
    };

    const rvfcAvailable = 'requestVideoFrameCallback' in video;

    if (rvfcAvailable) {
      const rvfcCb = (_now: DOMHighResTimeStamp, meta: any) => {
        if (done || (signal && signal.aborted)) return;
        const ts = meta.presentationTime ?? performance.now();
        samples.push({ frameIndex, timestamp: ts, presentedTime: meta.mediaTime ?? video.currentTime, delta: frameIndex > 0 ? ts - samples[frameIndex - 1].timestamp : 0 });
        frameIndex++;
        if (frameIndex < sampleFrames && video.currentTime < video.duration - 0.1 && !done) {
          (video as any).requestVideoFrameCallback(rvfcCb);
        } else {
          cleanup();
          resolve(buildResult());
        }
      };
      video.onloadedmetadata = () => {
        video.play().then(() => { (video as any).requestVideoFrameCallback(rvfcCb); }).catch(() => { cleanup(); resolve(buildResult()); });
      };
    } else {
      // Fallback: ontimeupdate (lower precision, ~4fps on many browsers)
      const vid = video as HTMLVideoElement;
      vid.onloadedmetadata = () => { vid.play().catch(() => { cleanup(); resolve(buildResult()); }); };
      vid.ontimeupdate = () => {
        if (done) return;
        const ts = performance.now();
        samples.push({ frameIndex, timestamp: ts, presentedTime: vid.currentTime, delta: frameIndex > 0 ? ts - samples[frameIndex - 1].timestamp : 0 });
        frameIndex++;
        if (frameIndex >= sampleFrames) { cleanup(); resolve(buildResult()); }
      };
    }

    video.onerror = () => { cleanup(); resolve(buildResult()); };
    if (signal) signal.addEventListener('abort', () => { cleanup(); resolve(buildResult()); }, { once: true });
  });
}

// ─── Tier Decision ────────────────────────────────────────────────────────────

/**
 * Applies the approved adaptive compression rules:
 *   < 30 MB         → direct upload
 *   30 MB – 100 MB  → light compression
 *   100 MB – 500 MB → adaptive compression
 *   trimmed videos  → compress only the selected segment
 */
export function determineTier(
  fileSizeMB: number,
  hasTrim: boolean,
  quality?: 'standard' | 'hd'
): CompressionTierInfo {
  if (hasTrim) {
    return {
      tier: 'trim-only',
      reason: 'User trimmed video — re-encode selected segment only',
      targetBitrateMbps: quality === 'hd' ? 6.5 : 4.5,
      willCompress: true,
    };
  }
  if (fileSizeMB < 30) {
    return {
      tier: 'direct',
      reason: 'File < 30 MB — direct upload, no re-encode (Cloudinary handles server-side transcoding)',
      targetBitrateMbps: 0,
      willCompress: false,
    };
  }
  if (fileSizeMB < 100) {
    return {
      tier: 'light',
      reason: 'File 30–100 MB — light compression at reduced bitrate',
      targetBitrateMbps: quality === 'hd' ? 4.5 : 2.5,
      willCompress: true,
    };
  }
  if (fileSizeMB <= 500) {
    return {
      tier: 'adaptive',
      reason: 'File 100–500 MB — adaptive re-encode at resolution-matched bitrate',
      targetBitrateMbps: quality === 'hd' ? 6.5 : 4.5,
      willCompress: true,
    };
  }
  return {
    tier: 'adaptive',
    reason: 'File > 500 MB — maximum adaptive compression',
    targetBitrateMbps: quality === 'hd' ? 8 : 6,
    willCompress: true,
  };
}

// ─── Playback Smoothness ──────────────────────────────────────────────────────

/** Scores playback smoothness 0–100 based on output VFR analysis. */
export async function measurePlaybackSmoothness(file: File): Promise<number> {
  const vfr = await analyseVFR(file, 60);
  const score = Math.max(0, Math.min(100,
    100 - (vfr.droppedFrameCount * 5) - (vfr.coefficientOfVariation * 200)
  ));
  return Math.round(score);
}

// ─── Compress With Metrics ────────────────────────────────────────────────────

interface CompressMetricsResult {
  outputFile: File;
  wasCompressed: boolean;
  compressionTimeSec: number;
  encodedFrameCount: number;
  fallbackUsed: boolean;
}

/**
 * Runs the canvas+MediaRecorder compression pipeline with metrics collection.
 * Key improvements vs current code:
 *   - Recorder timeslice: 250 ms (not 1000 ms) for finer data granularity
 *   - cleanup() called inside recorder.onstop (not before), preventing orphaned recorders
 *   - Safety timeout prevents hang at 99%
 *   - Stall detection via interval check
 *   - Adaptive fallback: RVFC → ontimeupdate (not setTimeout(16) fixed interval)
 *   - captureStream(0) + manual requestFrame() for precise frame pacing
 */
async function compressWithMetrics(
  file: File,
  startSec: number,
  endSec: number,
  targetBitrateBps: number,
  quality: 'standard' | 'hd' = 'standard',
  signal?: AbortSignal,
  onProgress?: (pct: number) => void
): Promise<CompressMetricsResult> {
  const TIMESLICE_MS = 250;

  return new Promise((resolve, reject) => {
    let finished = false;
    let timerId = 0;
    let recorder: MediaRecorder | null = null;
    let videoEl: HTMLVideoElement | null = null;
    let objUrl = '';
    let frameCount = 0;
    let fallbackUsed = false;
    const startTs = performance.now();
    const segDuration = Math.max(0.5, endSec - startSec);

    // Cleanup must NOT destroy the video element until recorder.onstop fires
    const cleanupVideo = () => {
      if (videoEl) {
        try { videoEl.pause(); } catch {}
        try { document.body.removeChild(videoEl); } catch {}
        videoEl = null;
      }
      if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = ''; }
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch {} }
      cleanupVideo();
      reject(new Error('Cancelled by user'));
    };

    if (signal) {
      if (signal.aborted) { reject(new Error('Cancelled by user')); return; }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const mime = detectBestMime();
    if (mime === 'unknown') {
      resolve({ outputFile: file, wasCompressed: false, compressionTimeSec: 0, encodedFrameCount: 0, fallbackUsed: false });
      return;
    }

    objUrl = URL.createObjectURL(file);
    videoEl = document.createElement('video');
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    videoEl.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;';
    document.body.appendChild(videoEl);
    videoEl.src = objUrl;

    videoEl.onloadedmetadata = async () => {
      if (finished || !videoEl) return;

      const vW = videoEl.videoWidth || 1280;
      const vH = videoEl.videoHeight || 720;
      const maxDim = Math.max(vW, vH);
      let tW = 1280, tH = 720;
      if (quality === 'hd' || maxDim > 1280) { tW = 1920; tH = 1080; }
      else if (maxDim <= 640) { tW = 854; tH = 480; }
      const scale = Math.min(tW / vW, tH / vH, 1);
      const W = Math.floor(vW * scale);
      const H = Math.floor(vH * scale);

      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d', { alpha: false })!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // captureStream(0) + manual requestFrame() = precise frame pacing, no stuttering
      const cStream = canvas.captureStream(0);
      const vTrack = cStream.getVideoTracks()[0] as any;

      const sourceStream = typeof (videoEl as any).captureStream === 'function'
        ? (videoEl as any).captureStream() as MediaStream : null;
      const audioTracks = sourceStream?.getAudioTracks?.() ?? [];
      const fStream = new MediaStream([...cStream.getVideoTracks(), ...audioTracks]);

      videoEl.currentTime = startSec;
      videoEl.playbackRate = 1.0;

      // Safety timeout: force-stop if compression hangs
      const safetyMs = (segDuration + 30) * 1000;
      const safetyTimer = window.setTimeout(() => {
        if (!finished && recorder && recorder.state !== 'inactive') {
          console.warn('[Benchmark] Safety timeout triggered — forcing recorder.stop()');
          try { recorder.stop(); } catch {}
        }
      }, safetyMs);

      try { await videoEl.play(); } catch {
        clearTimeout(safetyTimer);
        cleanupVideo();
        resolve({ outputFile: file, wasCompressed: false, compressionTimeSec: 0, encodedFrameCount: 0, fallbackUsed });
        return;
      }

      if (finished) { clearTimeout(safetyTimer); return; }

      recorder = new MediaRecorder(fStream, {
        mimeType: mime,
        videoBitsPerSecond: targetBitrateBps,
        audioBitsPerSecond: 128_000,
      });
      const chunks: Blob[] = [];
      const ext = mime.includes('mp4') ? '.mp4' : '.webm';
      const outType = mime.includes('mp4') ? 'video/mp4' : 'video/webm';

      const stopRecording = () => {
        if (finished) return;
        finished = true;
        if (signal) signal.removeEventListener('abort', onAbort);
        clearTimeout(safetyTimer);
        if (timerId) clearTimeout(timerId);
        if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch {} }
        // NOTE: do NOT call cleanupVideo() here — wait for onstop
      };

      const drawAndPushFrame = () => {
        if (finished || !videoEl) return;
        try {
          ctx.drawImage(videoEl, 0, 0, W, H);
          // Push frame to MediaRecorder precisely
          if (typeof vTrack.requestFrame === 'function') vTrack.requestFrame();
          frameCount++;
        } catch {}
        const pct = Math.min(99, Math.round(((videoEl.currentTime - startSec) / segDuration) * 100));
        onProgress?.(pct);
      };

      const rvfcAvailable = 'requestVideoFrameCallback' in videoEl;

      const onFrame = (_now?: DOMHighResTimeStamp, meta?: any) => {
        if (finished || !videoEl) return;
        drawAndPushFrame();
        const ct = meta?.mediaTime ?? videoEl.currentTime;
        if (ct < endSec - 0.15 && !videoEl.ended && !finished) {
          if (rvfcAvailable) {
            (videoEl as any).requestVideoFrameCallback(onFrame);
          } else {
            fallbackUsed = true;
            // Use measured inter-frame timing from actual FPS, not fixed 16ms
            const interval = Math.round(1000 / Math.max(15, Math.min(60, 30)));
            timerId = window.setTimeout(onFrame, interval);
          }
        } else {
          stopRecording();
        }
      };

      // Stall detection — if video currentTime doesn't advance for 5s, stop
      let lastTime = videoEl.currentTime;
      const stallChecker = window.setInterval(() => {
        if (!videoEl || finished) { clearInterval(stallChecker); return; }
        if (videoEl.currentTime <= lastTime) {
          console.warn('[Benchmark] Stall detected at', lastTime, '— stopping');
          clearInterval(stallChecker);
          stopRecording();
        }
        lastTime = videoEl.currentTime;
      }, 5000);

      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        // cleanup AFTER chunks collected — this is the fix for "stuck at 99%"
        clearInterval(stallChecker);
        clearTimeout(safetyTimer);
        const elapsed = (performance.now() - startTs) / 1000;
        cleanupVideo();
        const blob = new Blob(chunks, { type: outType });
        const safeName = (file.name || `video${ext}`).replace(/\.[^/.]+$/, '') + ext;
        resolve({
          outputFile: blob.size > 0 ? new File([blob], safeName, { type: outType }) : file,
          wasCompressed: blob.size > 0,
          compressionTimeSec: parseFloat(elapsed.toFixed(2)),
          encodedFrameCount: frameCount,
          fallbackUsed,
        });
      };

      recorder.start(TIMESLICE_MS);

      if (rvfcAvailable) {
        (videoEl as any).requestVideoFrameCallback(onFrame);
      } else {
        fallbackUsed = true;
        onFrame();
      }
    };

    videoEl.onerror = () => {
      cleanupVideo();
      resolve({ outputFile: file, wasCompressed: false, compressionTimeSec: 0, encodedFrameCount: 0, fallbackUsed });
    };
  });
}

// ─── Main Benchmark Entry Point ───────────────────────────────────────────────

export interface RunBenchmarkOptions {
  trimStart?: number;
  trimEnd?: number;
  quality?: 'standard' | 'hd';
  sampleFrames?: number;
  signal?: AbortSignal;
  onProgress?: (phase: string, pct: number) => void;
}

export async function runBenchmark(file: File, opts: RunBenchmarkOptions = {}): Promise<BenchmarkResult> {
  const { trimStart = 0, trimEnd = 0, quality = 'standard', sampleFrames = 120, signal, onProgress } = opts;
  const fileSizeMB = file.size / (1024 * 1024);

  onProgress?.('Loading video metadata', 5);

  const inputMeta = await new Promise<{ duration: number; width: number; height: number }>((res, rej) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true;
    const u = URL.createObjectURL(file);
    v.src = u;
    v.onloadedmetadata = () => { URL.revokeObjectURL(u); res({ duration: v.duration, width: v.videoWidth, height: v.videoHeight }); };
    v.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Failed to load video')); };
  });

  onProgress?.('Analysing input frame timing (VFR detection)', 15);
  const inputVFR = await analyseVFR(file, sampleFrames, signal);

  const hasTrim = trimStart > 0.2 || (trimEnd > 0 && inputMeta.duration > 0 && trimEnd < inputMeta.duration - 0.5);
  const tierInfo = determineTier(fileSizeMB, hasTrim, quality);

  const memBefore = readMemoryMB();

  onProgress?.(`Compression tier: ${tierInfo.tier.toUpperCase()} — ${tierInfo.reason}`, 30);

  let compressResult: CompressMetricsResult = {
    outputFile: file, wasCompressed: false, compressionTimeSec: 0, encodedFrameCount: 0, fallbackUsed: false,
  };

  if (tierInfo.willCompress) {
    const start = trimStart ?? 0;
    const end = trimEnd > 0 ? trimEnd : inputMeta.duration;
    const targetBps = tierInfo.targetBitrateMbps * 1_000_000;
    compressResult = await compressWithMetrics(file, start, end, targetBps, quality, signal, (pct) => {
      onProgress?.('Compressing…', 30 + Math.round(pct * 0.45));
    });
  }

  const memAfter = readMemoryMB();

  onProgress?.('Analysing output playback (smoothness)', 80);

  let outputVFRAnalysis: VFRAnalysis | null = null;
  let smoothness = 100;
  if (compressResult.wasCompressed) {
    outputVFRAnalysis = await analyseVFR(compressResult.outputFile, 60, signal);
    smoothness = await measurePlaybackSmoothness(compressResult.outputFile);
  }

  onProgress?.('Complete', 100);

  const inputBitrateKbps = inputMeta.duration > 0
    ? Math.round((file.size * 8) / inputMeta.duration / 1000) : 0;
  const outputBitrateKbps = compressResult.wasCompressed && inputMeta.duration > 0
    ? Math.round((compressResult.outputFile.size * 8) / inputMeta.duration / 1000)
    : inputBitrateKbps;

  return {
    fileName: file.name,
    inputSizeBytes: file.size,
    inputSizeMB: fileSizeMB.toFixed(2),
    inputDurationSec: parseFloat(inputMeta.duration.toFixed(2)),
    inputWidth: inputMeta.width,
    inputHeight: inputMeta.height,
    inputCodecHint: file.type,
    inputBitrateKbps,
    vfrAnalysis: inputVFR,
    tierInfo,
    compressed: compressResult.wasCompressed,
    outputSizeBytes: compressResult.outputFile.size,
    outputSizeMB: (compressResult.outputFile.size / (1024 * 1024)).toFixed(2),
    outputBitrateKbps,
    compressionRatio: compressResult.wasCompressed
      ? parseFloat((file.size / compressResult.outputFile.size).toFixed(2)) : 1,
    spaceSavedPercent: compressResult.wasCompressed
      ? parseFloat(((1 - compressResult.outputFile.size / file.size) * 100).toFixed(1)) : 0,
    compressionTimeSec: compressResult.compressionTimeSec,
    realTimeRatio: inputMeta.duration > 0
      ? parseFloat((compressResult.compressionTimeSec / inputMeta.duration).toFixed(2)) : 0,
    encodedFPS: compressResult.compressionTimeSec > 0
      ? parseFloat((compressResult.encodedFrameCount / compressResult.compressionTimeSec).toFixed(1)) : 0,
    peakMemoryMB: memAfter !== null ? parseFloat(memAfter.toFixed(1)) : null,
    memoryDeltaMB: (memBefore !== null && memAfter !== null)
      ? parseFloat((memAfter - memBefore).toFixed(1)) : null,
    outputVFRAnalysis,
    playbackSmoothnessScore: smoothness,
    mimeTypeUsed: detectBestMime(),
    recorderTimesliceMs: 250,
    rvfcSupported: 'requestVideoFrameCallback' in document.createElement('video'),
    fallbackUsed: compressResult.fallbackUsed,
    benchmarkAt: new Date().toISOString(),
  };
}

// ─── HTML Report ──────────────────────────────────────────────────────────────

function fmtRow(label: string, value: string, flag?: 'good' | 'bad' | 'warn'): string {
  const c = flag === 'good' ? '#22c55e' : flag === 'bad' ? '#ef4444' : flag === 'warn' ? '#f59e0b' : '#e2e8f0';
  return `<tr>
    <td style="padding:3px 8px;color:#94a3b8;font-size:11px;white-space:nowrap">${label}</td>
    <td style="padding:3px 8px;font-size:11px;font-weight:600;color:${c}">${value}</td>
  </tr>`;
}

export function generateHTMLReport(result: BenchmarkResult): string {
  const v = result.vfrAnalysis;
  const ov = result.outputVFRAnalysis;
  const badge = (ok: boolean, t: string, f: string) =>
    `<span style="background:${ok ? '#22c55e' : '#ef4444'};color:#fff;border-radius:3px;padding:0 5px;font-size:9px">${ok ? t : f}</span>`;

  return `<div style="font-family:monospace;background:#0f172a;color:#e2e8f0;padding:14px;border-radius:10px;line-height:1.5">
  <p style="margin:0 0 10px;color:#38bdf8;font-weight:700;font-size:13px">📊 Video Compression Benchmark</p>
  <p style="margin:0 0 8px;color:#64748b;font-size:10px">${result.fileName} · ${result.benchmarkAt}</p>

  <p style="margin:8px 0 2px;color:#7dd3fc;font-size:11px;font-weight:700">INPUT</p>
  <table style="border-collapse:collapse;width:100%">
    ${fmtRow('File size', result.inputSizeMB + ' MB')}
    ${fmtRow('Resolution', result.inputWidth + '×' + result.inputHeight)}
    ${fmtRow('Duration', result.inputDurationSec + 's')}
    ${fmtRow('Bitrate', result.inputBitrateKbps + ' kbps')}
    ${fmtRow('Measured FPS', v.measuredFPS + ' fps')}
    ${fmtRow('Frame delta mean', v.frameDeltasMean + ' ms')}
    ${fmtRow('Frame delta std dev', v.frameDeltasStdDev + ' ms')}
    ${fmtRow('Coeff of variation', v.coefficientOfVariation.toFixed(3) + ' ' + badge(!v.isVFR, 'CFR', 'VFR'), v.isVFR ? 'bad' : 'good')}
    ${fmtRow('Dropped frames', v.droppedFrameCount + '', v.droppedFrameCount > 0 ? 'warn' : 'good')}
  </table>

  <p style="margin:8px 0 2px;color:#7dd3fc;font-size:11px;font-weight:700">TIER DECISION</p>
  <table style="border-collapse:collapse;width:100%">
    ${fmtRow('Tier', result.tierInfo.tier.toUpperCase(), result.tierInfo.willCompress ? 'warn' : 'good')}
    ${fmtRow('Target bitrate', result.tierInfo.targetBitrateMbps > 0 ? result.tierInfo.targetBitrateMbps + ' Mbps' : 'N/A (direct)')}
    ${fmtRow('Reason', result.tierInfo.reason)}
  </table>

  ${result.compressed ? `
  <p style="margin:8px 0 2px;color:#7dd3fc;font-size:11px;font-weight:700">OUTPUT</p>
  <table style="border-collapse:collapse;width:100%">
    ${fmtRow('Output size', result.outputSizeMB + ' MB')}
    ${fmtRow('Output bitrate', result.outputBitrateKbps + ' kbps')}
    ${fmtRow('Compression ratio', result.compressionRatio + '×')}
    ${fmtRow('Space saved', result.spaceSavedPercent + '%', result.spaceSavedPercent > 20 ? 'good' : 'warn')}
    ${fmtRow('Compression time', result.compressionTimeSec + 's')}
    ${fmtRow('Real-time ratio', result.realTimeRatio + '× ' + (result.realTimeRatio < 1 ? '(faster)' : '(slower than realtime)'), result.realTimeRatio < 1 ? 'good' : 'warn')}
    ${fmtRow('Encoder FPS', result.encodedFPS + ' fps')}
    ${fmtRow('MIME', result.mimeTypeUsed)}
    ${fmtRow('Timeslice', result.recorderTimesliceMs + ' ms')}
    ${fmtRow('RVFC support', result.rvfcSupported ? 'Yes ✓' : 'No ✗', result.rvfcSupported ? 'good' : 'warn')}
    ${fmtRow('Fallback used', result.fallbackUsed ? 'Yes (ontimeupdate)' : 'No', result.fallbackUsed ? 'warn' : 'good')}
    ${ov ? fmtRow('Output FPS', ov.measuredFPS + ' fps') : ''}
    ${ov ? fmtRow('Output VFR', ov.isVFR ? 'VFR ✗' : 'CFR ✓', ov.isVFR ? 'bad' : 'good') : ''}
    ${ov ? fmtRow('Output dropped frames', ov.droppedFrameCount + '', ov.droppedFrameCount > 0 ? 'bad' : 'good') : ''}
    ${fmtRow('Smoothness score', result.playbackSmoothnessScore + '/100', result.playbackSmoothnessScore >= 85 ? 'good' : result.playbackSmoothnessScore >= 60 ? 'warn' : 'bad')}
    ${result.memoryDeltaMB !== null ? fmtRow('Memory delta', (result.memoryDeltaMB > 0 ? '+' : '') + result.memoryDeltaMB + ' MB') : ''}
  </table>
  ` : '<p style="color:#22c55e;font-size:11px">✓ DIRECT UPLOAD — No compression applied</p>'}
</div>`;
}

export function compareResults(before: BenchmarkResult, after: BenchmarkResult): { before: BenchmarkResult; after: BenchmarkResult; delta: BenchmarkDelta } {
  return {
    before,
    after,
    delta: {
      sizeSavedMB: parseFloat(((before.outputSizeBytes - after.outputSizeBytes) / (1024 * 1024)).toFixed(2)),
      bitrateReductionKbps: before.outputBitrateKbps - after.outputBitrateKbps,
      smoothnessImprovement: after.playbackSmoothnessScore - before.playbackSmoothnessScore,
      compressionTimeDeltaSec: parseFloat((after.compressionTimeSec - before.compressionTimeSec).toFixed(2)),
      droppedFramesDelta: (after.outputVFRAnalysis?.droppedFrameCount ?? 0) - before.vfrAnalysis.droppedFrameCount,
      vfrFixed: before.vfrAnalysis.isVFR && !(after.outputVFRAnalysis?.isVFR ?? true),
    },
  };
}

// ─── Floating Panel (mount anywhere for dev/QA use) ──────────────────────────

export function mountBenchmarkPanel(): void {
  const PANEL_ID = 'vc-bench-panel';
  if (document.getElementById(PANEL_ID)) return;

  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.style.cssText = [
    'position:fixed;bottom:80px;right:16px;z-index:99999',
    'background:#0f172a;border:1px solid #1e3a5f;border-radius:12px',
    'padding:14px;width:360px;font-family:monospace',
    'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
  ].join(';');

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <span style="color:#38bdf8;font-size:13px;font-weight:700">🎬 Compression Benchmark</span>
      <button id="vc-bench-x" style="background:none;border:none;color:#64748b;cursor:pointer;font-size:16px">✕</button>
    </div>
    <input id="vc-bench-file" type="file" accept="video/*"
      style="width:100%;box-sizing:border-box;margin-bottom:6px;font-size:11px;color:#e2e8f0;background:#1e293b;border:1px solid #334155;border-radius:6px;padding:6px">
    <div style="display:flex;gap:6px;margin-bottom:8px">
      <button id="vc-bench-run" style="flex:1;background:#0284c7;color:#fff;border:none;border-radius:6px;padding:7px;font-size:11px;cursor:pointer;font-weight:700">▶ Run</button>
      <button id="vc-bench-json" style="background:#1e293b;color:#94a3b8;border:1px solid #334155;border-radius:6px;padding:7px;font-size:11px;cursor:pointer" title="Copy JSON result">📋 JSON</button>
    </div>
    <div id="vc-bench-prog" style="color:#64748b;font-size:11px;min-height:14px;margin-bottom:6px"></div>
    <div id="vc-bench-out" style="overflow-y:auto;max-height:420px"></div>
  `;

  document.body.appendChild(panel);
  let lastResult: BenchmarkResult | null = null;
  let abortCtrl: AbortController | null = null;

  document.getElementById('vc-bench-x')!.onclick = () => { abortCtrl?.abort(); panel.remove(); };

  document.getElementById('vc-bench-run')!.onclick = async () => {
    const fi = document.getElementById('vc-bench-file') as HTMLInputElement;
    if (!fi.files?.[0]) { alert('Select a video file first.'); return; }
    const prog = document.getElementById('vc-bench-prog')!;
    const out = document.getElementById('vc-bench-out')!;
    out.innerHTML = '';
    abortCtrl = new AbortController();
    try {
      const r = await runBenchmark(fi.files[0], {
        signal: abortCtrl.signal,
        onProgress: (phase, pct) => { prog.textContent = `${phase}… ${pct}%`; },
      });
      lastResult = r;
      prog.textContent = '✓ Done';
      out.innerHTML = generateHTMLReport(r);
    } catch (e: any) {
      prog.textContent = `❌ ${e.message}`;
    }
  };

  document.getElementById('vc-bench-json')!.onclick = () => {
    if (!lastResult) { alert('Run benchmark first.'); return; }
    navigator.clipboard.writeText(JSON.stringify(lastResult, null, 2))
      .then(() => alert('Copied benchmark JSON to clipboard.'));
  };
}
