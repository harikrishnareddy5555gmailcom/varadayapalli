import { compressImage } from "@/lib/imageCompression";
import { compressVideoSilent } from "@/services/videoProcessor";
import { recordDiagnosticEvent } from "@/services/uploadDiagnosticService";
import { compressionRegistry } from "@/services/media/compressionRegistry";
import {
  VmeService,
  compressVideo as vmeCompressVideo,
  getVmeEngine,
  setVmeEngineForTest,
  getVmeCapabilityDetector,
  setVmeCapabilityDetectorForTest,
  UPLOAD_SAFE_CEILING_BYTES,
  CLOUDINARY_MAX_FILE_BYTES,
} from "@/services/media/vmeService";
import {
  AdaptiveCompressionPlanner,
  type MediaProfile,
  type CompressionPlan,
} from "@/services/media/adaptiveCompressionPlanner";
import type {
  MediaEngine,
  BrowserCapabilityDetector,
  QualityPolicy,
  MediaSegment,
} from "@universal-media-engine/media-engine";

/**
 * Minimum output size savings ratio required to select compressed output over original file.
 * e.g., 0.10 means compressed file must be at least 10% smaller than original input.
 */
export const MIN_COMPRESSION_SAVINGS_RATIO = 0.10;

/**
 * Maximum file size (in MB) for pre-analysis bypass check.
 * Untrimmed files smaller than this threshold that are already encoded efficiently (low bitrate) skip VME.
 */
export const SMALL_FILE_BYPASS_THRESHOLD_MB = 15;

/**
 * Target maximum file size (in MB) for optimization planning.
 */
export const TARGET_MAX_SIZE_MB = 40;

/**
 * Quality floor: minimum target bitrate (in bps) for Standard (720p) video encoding.
 * Prevents severe visual degradation on long videos.
 */
export const MIN_BITRATE_FLOOR_STANDARD_BPS = 1_000_000; // 1.0 Mbps

/**
 * Quality floor: minimum target bitrate (in bps) for HD (1080p) video encoding.
 */
export const MIN_BITRATE_FLOOR_HD_BPS = 2_000_000; // 2.0 Mbps

export class StatusCompressionService {
  /**
   * Calculates duration-aware target bitrate in bps while maintaining quality floors
   * and respecting source bitrate caps.
   */
  public static getDurationAwareTargetBitrate(
    durationSeconds?: number,
    quality: "standard" | "hd" = "standard",
    sourceBitrateBps?: number
  ): number {
    const isHd = quality === "hd";
    const baseTargetBps = isHd ? 4_500_000 : 2_000_000;
    const minFloorBps = isHd ? MIN_BITRATE_FLOOR_HD_BPS : MIN_BITRATE_FLOOR_STANDARD_BPS;

    let targetBps = baseTargetBps;

    if (durationSeconds && durationSeconds > 0) {
      // 40 MB = 40 * 1024 * 1024 * 8 bits = 335,544,320 bits
      // Apply 85% safety buffer for container/audio overhead & VBR fluctuations -> ~285,212,672 bits
      const targetBitsFor40Mb = TARGET_MAX_SIZE_MB * 1024 * 1024 * 8 * 0.85;
      const durationBasedBps = Math.round(targetBitsFor40Mb / durationSeconds);

      // Apply quality floor: never drop below minimum bitrate for acceptable 720p/1080p
      const boundedByFloor = Math.max(minFloorBps, durationBasedBps);

      // Apply base cap: never exceed the preset's standard base target
      targetBps = Math.min(baseTargetBps, boundedByFloor);
    }

    // Never exceed source bitrate if known
    if (sourceBitrateBps && sourceBitrateBps > 0) {
      targetBps = Math.min(targetBps, sourceBitrateBps);
    }

    return targetBps;
  }

  /**
   * Helper to evaluate pre-analysis smart compression suitability.
   * Returns true if compression should be attempted, false if it should be bypassed.
   */
  public static shouldAttemptPreAnalysisCompression(
    fileSizeBytes: number,
    isUserTrimmed: boolean,
    analysis?: { bitrateBps?: number; durationSeconds?: number }
  ): boolean {
    if (isUserTrimmed) {
      return true;
    }

    const sizeMB = fileSizeBytes / (1024 * 1024);
    if (sizeMB >= SMALL_FILE_BYPASS_THRESHOLD_MB) {
      return true;
    }

    // For untrimmed files < 15 MB, check source bitrate if available
    const bitrate =
      analysis?.bitrateBps ??
      (analysis?.durationSeconds && analysis.durationSeconds > 0
        ? (fileSizeBytes * 8) / analysis.durationSeconds
        : undefined);

    // If source bitrate is known and <= 2.2 Mbps (approx standard target + 10%), bypass VME
    if (bitrate != null && bitrate <= 2_200_000) {
      return false;
    }

    return true;
  }

  /**
   * Pure helper to calculate orientation-aware bounding resolution.
   */
  public static getOrientationAwareResolution(
    width?: number,
    height?: number,
    quality: "standard" | "hd" = "standard"
  ): { maxWidth: number; maxHeight: number } {
    const isHd = quality === "hd";

    // If source dimensions are unavailable, default to 16:9 landscape
    if (!width || !height) {
      return isHd
        ? { maxWidth: 1920, maxHeight: 1080 }
        : { maxWidth: 1280, maxHeight: 720 };
    }

    if (width === height) {
      // Square (1:1)
      const dim = isHd ? 1080 : 720;
      return { maxWidth: dim, maxHeight: dim };
    } else if (height > width) {
      // Portrait (9:16)
      return isHd
        ? { maxWidth: 1080, maxHeight: 1920 }
        : { maxWidth: 720, maxHeight: 1280 };
    } else {
      // Landscape (16:9)
      return isHd
        ? { maxWidth: 1920, maxHeight: 1080 }
        : { maxWidth: 1280, maxHeight: 720 };
    }
  }

  /**
   * Lazily instantiates a single reusable MediaEngine facade.
   */
  public static getEngine(): MediaEngine {
    return getVmeEngine();
  }

  /**
   * Allows injecting a mock/override engine for testing or custom configuration.
   */
  public static setEngineForTest(engine: MediaEngine | null): void {
    setVmeEngineForTest(engine);
  }

  /**
   * Allows resetting capability detector for testing.
   */
  public static setCapabilityDetectorForTest(detector: BrowserCapabilityDetector | null): void {
    setVmeCapabilityDetectorForTest(detector);
  }

  /**
   * Compress image for status upload.
   */
  static async compressImage(file: File): Promise<File> {
    return compressImage(file, "status");
  }

  /**
   * Main fail-safe video compression entry point utilizing latest VME V3.2 integration.
   * Armed with single-authority deduplication across eager and background upload queues.
   */
  static async compressVideo(
    file: File,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal,
    trimStart?: number,
    trimEnd?: number,
    quality: "standard" | "hd" = "standard",
    jobId?: string
  ): Promise<{ file: File; wasCompressed: boolean }> {
    return compressionRegistry.run(
      file,
      async (broadcastProgress, rootSignal) => {
        return StatusCompressionService.executeDirectCompression(
          file,
          broadcastProgress,
          rootSignal,
          trimStart,
          trimEnd,
          quality,
          jobId
        );
      },
      {
        quality,
        trimStart,
        trimEnd,
        onProgress,
        signal,
        jobId,
      }
    );
  }

  /**
   * Direct compression execution after deduplication check.
   */
  private static async executeDirectCompression(
    file: File,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal,
    trimStart?: number,
    trimEnd?: number,
    quality: "standard" | "hd" = "standard",
    jobId?: string
  ): Promise<{ file: File; wasCompressed: boolean }> {
    // 1. Immediate Cancellation Check
    if (signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    recordDiagnosticEvent(jobId, "COMPRESSION_START", { originalSize: file.size, quality, trimStart, trimEnd });

    let sourceDuration: number | undefined;
    let srcWidth: number | undefined;
    let srcHeight: number | undefined;
    let srcBitrate: number | undefined;
    let srcFPS: number | undefined;

    // 2. Pre-Analysis to discover duration & dimensions
    try {
      const engine = StatusCompressionService.getEngine();
      const { BrowserSourceAdapter } = await import("@universal-media-engine/media-engine");
      const src = BrowserSourceAdapter.fromFile(file);
      const analysis = await engine.analyze(src, { signal });
      sourceDuration = analysis.durationSeconds ?? (analysis as any).video?.durationSeconds;
      srcWidth = analysis.resolution?.width ?? (analysis as any).video?.width;
      srcHeight = analysis.resolution?.height ?? (analysis as any).video?.height;
      srcBitrate = (analysis as any).bitrateBps ?? (analysis as any).video?.bitrateBps;
      srcFPS = analysis.frameRate ?? (analysis as any).video?.frameRate ?? (analysis as any).video?.fps;
    } catch {
      // Non-fatal pre-analysis probe failure
    }

    // 2b. Secondary Fast Native Probe (guarantees duration and dimensions are never undefined)
    if (
      (!sourceDuration || !srcWidth || !srcHeight) &&
      typeof document !== "undefined" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function"
    ) {
      try {
        const probeVideo = document.createElement("video");
        probeVideo.preload = "metadata";
        const probeUrl = URL.createObjectURL(file);
        await new Promise<void>((resolve) => {
          probeVideo.onloadedmetadata = () => {
            if (!sourceDuration && Number.isFinite(probeVideo.duration) && probeVideo.duration > 0) {
              sourceDuration = probeVideo.duration;
            }
            if (!srcWidth && probeVideo.videoWidth > 0) srcWidth = probeVideo.videoWidth;
            if (!srcHeight && probeVideo.videoHeight > 0) srcHeight = probeVideo.videoHeight;
            resolve();
          };
          probeVideo.onerror = () => resolve();
          setTimeout(resolve, 600);
          probeVideo.src = probeUrl;
        });
        URL.revokeObjectURL(probeUrl);
      } catch {
        // Fallback probe non-fatal
      }
    }

    // 3. Fast Trim Calculation
    let selectedSegment: MediaSegment | undefined;
    let effectiveDurationSec = sourceDuration;
    let isUserTrimmed = false;

    if (trimStart != null || trimEnd != null) {
      const startSec = trimStart && trimStart > 0 ? trimStart : 0;
      const endSec = trimEnd && trimEnd > 0 ? trimEnd : (sourceDuration ?? 0);

      // Validate trim range
      if (startSec >= endSec || (sourceDuration && startSec >= sourceDuration)) {
        // Invalid trim range -> observable fallback
        return StatusCompressionService.executeFallback(
          "invalid_trim_range",
          file,
          onProgress,
          signal,
          trimStart,
          trimEnd,
          quality,
          jobId,
          sourceDuration
        );
      }

      // Check if actually trimmed
      isUserTrimmed =
        startSec > 0.2 ||
        (sourceDuration != null && endSec < sourceDuration - 0.5);

      if (isUserTrimmed) {
        selectedSegment = { startTimeSeconds: startSec, endTimeSeconds: endSec };
        effectiveDurationSec = endSec - startSec;
      }
    }

    // 4. Smart Compression Bypass Check
    const profile: MediaProfile = {
      originalBytes: file.size,
      durationSeconds: effectiveDurationSec ?? sourceDuration ?? 1.0,
      sourceWidth: srcWidth || 1280,
      sourceHeight: srcHeight || 720,
      sourceFPS: srcFPS && srcFPS > 0 ? srcFPS : 30,
      sourceVideoBitrate: srcBitrate,
      orientation: 0,
      isUserTrimmed,
      safeCeilingBytes: UPLOAD_SAFE_CEILING_BYTES,
    };

    const shouldBypass = AdaptiveCompressionPlanner.shouldBypassCompression(profile);
    if (shouldBypass) {
      console.info("[VME][PROCESS] Skipping compression — source file is small and efficiently encoded.");
      recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: file.size, wasCompressed: false, reason: "bypass_threshold_met" });
      recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: file.size });
      return {
        file,
        wasCompressed: false,
      };
    }

    // 5. Build Adaptive Quality Plan (Pass 1)
    let selectedPlan = AdaptiveCompressionPlanner.calculatePlan(profile, 1);

    // If caller explicitly requested hd and source is at least 1080p, ensure high quality tier
    if (quality === "hd" && selectedPlan.targetWidth < 1920 && profile.sourceWidth >= 1920) {
      selectedPlan = {
        ...selectedPlan,
        targetWidth: 1920,
        targetHeight: 1080,
        qualityTier: "maximum",
      };
    }

    const durationTargetBps = StatusCompressionService.getDurationAwareTargetBitrate(
      effectiveDurationSec,
      quality,
      srcBitrate
    );

    // For files < 60 MB, bound by duration-aware formula (targeting ~40 MB maximum).
    // For large files >= 60 MB, use the full safe ceiling budget (75-84 MB) so quality is not starved!
    const isLargeFile = file.size >= 60 * 1024 * 1024;
    const targetBps = isLargeFile ? selectedPlan.targetVideoBitrate : Math.min(selectedPlan.targetVideoBitrate, durationTargetBps);
    const maxSizeBytes = isLargeFile ? selectedPlan.expectedSizeBytes : TARGET_MAX_SIZE_MB * 1024 * 1024;

    const qualityPolicy: QualityPolicy = {
      qualityTarget: selectedPlan.qualityTier === "maximum" ? "maximum" : "balanced",
      targetResolution: {
        maxWidth: selectedPlan.targetWidth,
        maxHeight: selectedPlan.targetHeight,
      },
      targetBitrateRange: {
        targetBps,
        minBps: Math.round(targetBps * 0.7),
        maxBps: Math.round(targetBps * 1.3),
      },
      maxSizeBytes,
      requireAudio: true,
      requireFrameIntegrity: true,
      requireTimestampIntegrity: true,
      requireAvSync: false,
      avSyncToleranceSeconds: 1.0,
      avStartOffsetToleranceSeconds: 1.0,
    };

    // 6. Execute VME Video Compression via vmeService.compressVideo
    recordDiagnosticEvent(jobId, "VME_PROCESS_START");
    let vmeResult = await vmeCompressVideo(file, {
      qualityPolicy,
      signal,
      trimStart,
      trimEnd,
      selectedSegment,
      quality,
      jobId,
      onProgress,
      plan: selectedPlan,
      passNumber: 1,
    });

    if (signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    // Evaluate Pass 1 Output & Controlled Multi-Pass Adaptation
    if (vmeResult.file && vmeResult.wasCompressed) {
      let evalOutput = AdaptiveCompressionPlanner.evaluateOutput(
        selectedPlan,
        vmeResult.file.size,
        file.size,
        effectiveDurationSec ?? sourceDuration ?? 1.0,
        UPLOAD_SAFE_CEILING_BYTES
      );

      // Controlled Pass 2 Retry if output exceeded safe ceiling
      if (evalOutput.recommendation === "RETRY_PASS_2" && !signal?.aborted) {
        console.warn(`[VME][ADAPTIVE][DECISION]
jobId=${jobId ?? 'unknown'}
selected=RETRY
reason=pass_1_exceeded_safe_ceiling`);
        const plan2 = AdaptiveCompressionPlanner.calculatePlan(profile, 2);
        const policy2: QualityPolicy = {
          ...qualityPolicy,
          qualityTarget: "balanced",
          targetResolution: { maxWidth: plan2.targetWidth, maxHeight: plan2.targetHeight },
          targetBitrateRange: {
            targetBps: plan2.targetVideoBitrate,
            minBps: plan2.minimumAcceptableBitrate,
            maxBps: plan2.maximumAcceptableBitrate,
          },
          maxSizeBytes: plan2.expectedSizeBytes,
        };
        const pass2Result = await vmeCompressVideo(file, {
          qualityPolicy: policy2,
          signal,
          trimStart,
          trimEnd,
          selectedSegment,
          quality,
          jobId,
          onProgress,
          plan: plan2,
          passNumber: 2,
        });

        if (pass2Result.file && pass2Result.wasCompressed) {
          vmeResult = pass2Result;
          selectedPlan = plan2;
          evalOutput = AdaptiveCompressionPlanner.evaluateOutput(
            plan2,
            pass2Result.file.size,
            file.size,
            effectiveDurationSec ?? sourceDuration ?? 1.0,
            UPLOAD_SAFE_CEILING_BYTES
          );
        }
      }

      // Controlled Emergency Pass 3 Retry if Pass 2 output STILL exceeded safe ceiling
      if (evalOutput.recommendation === "RETRY_PASS_3" && !signal?.aborted) {
        console.warn(`[VME][ADAPTIVE][DECISION]
jobId=${jobId ?? 'unknown'}
selected=RETRY
reason=pass_2_exceeded_safe_ceiling`);
        const plan3 = AdaptiveCompressionPlanner.calculatePlan(profile, 3);
        const policy3: QualityPolicy = {
          ...qualityPolicy,
          qualityTarget: "speed",
          targetResolution: { maxWidth: plan3.targetWidth, maxHeight: plan3.targetHeight },
          targetBitrateRange: {
            targetBps: plan3.targetVideoBitrate,
            minBps: plan3.minimumAcceptableBitrate,
            maxBps: plan3.maximumAcceptableBitrate,
          },
          maxSizeBytes: plan3.expectedSizeBytes,
        };
        const pass3Result = await vmeCompressVideo(file, {
          qualityPolicy: policy3,
          signal,
          trimStart,
          trimEnd,
          selectedSegment,
          quality,
          jobId,
          onProgress,
          plan: plan3,
          passNumber: 3,
        });

        if (pass3Result.file && pass3Result.wasCompressed) {
          vmeResult = pass3Result;
          selectedPlan = plan3;
        }
      }
    }

    if (!vmeResult.file) {
      return StatusCompressionService.executeFallback(
        "vme_processing_failed",
        file,
        onProgress,
        signal,
        trimStart,
        trimEnd,
        quality,
        jobId,
        sourceDuration
      );
    }

    const processedFile = vmeResult.file;

    // Output size safety: If output exceeds absolute limit (>= 100 MB), do NOT upload it!
    if (processedFile.size >= CLOUDINARY_MAX_FILE_BYTES) {
      console.error(
        `[VME][OUTPUT][EXCEEDS_CEILING] Output size ${processedFile.size} exceeds safe ceiling ${CLOUDINARY_MAX_FILE_BYTES}`
      );
      return StatusCompressionService.executeFallback(
        "output_exceeds_safe_ceiling",
        file,
        onProgress,
        signal,
        trimStart,
        trimEnd,
        quality,
        jobId,
        sourceDuration
      );
    }

    // 7. Encode-and-Compare Evaluation
    // For user-trimmed videos, always select trimmed output.
    // For untrimmed videos, require output to be at least MIN_COMPRESSION_SAVINGS_RATIO (10%) smaller than input,
    // EXCEPT when original file is >= 90MB (Cloudinary rejects files >= 100MB with HTTP 400).
    // If the input is >= 90MB and the processed file is smaller than input, ALWAYS use processedFile!
    if (!isUserTrimmed && vmeResult.wasCompressed) {
      const isMeaningfullySmaller = processedFile.size < file.size * (1 - MIN_COMPRESSION_SAVINGS_RATIO);
      const isOriginalNearCloudinaryLimit = file.size >= UPLOAD_SAFE_CEILING_BYTES;
      const isOutputSmaller = processedFile.size < file.size;

      if (!isMeaningfullySmaller && (!isOriginalNearCloudinaryLimit || !isOutputSmaller)) {
        if (file.size >= UPLOAD_SAFE_CEILING_BYTES) {
          console.warn("[VME][OUTPUT] Original file exceeds 90MB safe ceiling; cannot preserve original even if savings ratio not met. Using compressed file.");
        } else {
          console.info(`[VME][SELECTION]
jobId=${jobId ?? 'unknown'}
originalBytes=${file.size}
compressedBytes=${processedFile.size}
selectedFile=ORIGINAL
reason=not_meaningfully_smaller`);

          console.info("[VME][OUTPUT] Compressed file not meaningfully smaller than input and original < 90MB. Preserving original file.", {
            originalSize: file.size,
            compressedSize: processedFile.size,
            savingsRatioRequired: MIN_COMPRESSION_SAVINGS_RATIO,
          });
          recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: file.size, wasCompressed: false, reason: "not_meaningfully_smaller" });
          recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: file.size });
          return {
            file,
            wasCompressed: false,
          };
        }
      }
    }

    console.info(`[VME][SELECTION]
jobId=${jobId ?? 'unknown'}
originalBytes=${file.size}
compressedBytes=${processedFile.size}
selectedFile=COMPRESSED
reason=${vmeResult.wasCompressed ? 'compressed_output_accepted' : 'compression_skipped'}`);

    recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: processedFile.size, wasCompressed: vmeResult.wasCompressed });
    recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: processedFile.size });

    const dur = effectiveDurationSec ?? sourceDuration ?? 1.0;
    const actualVideoBps = dur > 0 ? Math.max(0, Math.round((processedFile.size * 8) / dur) - 128_000) : 0;

    return {
      file: processedFile,
      wasCompressed: vmeResult.wasCompressed,
      compressionDetails: {
        originalBytes: file.size,
        compressedBytes: processedFile.size,
        savingsPercent: file.size > 0 ? Math.round(((file.size - processedFile.size) / file.size) * 100) : 0,
        outputWidth: selectedPlan.targetWidth,
        outputHeight: selectedPlan.targetHeight,
        outputFPS: selectedPlan.targetFPS,
        actualVideoBitrate: actualVideoBps,
        qualityTier: selectedPlan.qualityTier,
      },
    };
  }

  /**
   * Observable fallback handler with comprehensive diagnostic logging.
   */
  private static async executeFallback(
    reason: string,
    file: File,
    onProgress?: (p: number) => void,
    signal?: AbortSignal,
    trimStart?: number,
    trimEnd?: number,
    quality: "standard" | "hd" = "standard",
    jobId?: string,
    durationSeconds?: number,
    errorDetails?: { message: string; category?: string; code?: string }
  ): Promise<{ file: File; wasCompressed: boolean }> {
    console.warn("[VME][FALLBACK]", {
      reason,
      sourceMediaType: file.type || "video/mp4",
      sourceSize: file.size,
      durationSeconds,
      vmeErrorCode: errorDetails?.code,
      vmeErrorMessage: errorDetails?.message,
      timestamp: new Date().toISOString(),
    });

    recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: reason });
    const fbStart = performance.now();

    // Guard: compressVideoSilent re-plays video at 1x speed on canvas. For videos longer than
    // 30 seconds this would freeze the browser for minutes. Upload the original file directly
    // instead so the user is never stuck waiting at 1% for 3-5 minutes.
    // EXCEPTION: invalid_trim_range is a user-intended short operation (trim, not full re-encode)
    // so canvas is still acceptable there.
    if (reason !== "invalid_trim_range" && durationSeconds != null && durationSeconds > 30) {
      if (file.size >= UPLOAD_SAFE_CEILING_BYTES) {
        console.error(
          `[VME][FALLBACK] Original file is ${file.size} bytes (>= 90 MB) and cannot be uploaded directly. Blocking upload.`
        );
        throw new Error(
          "This video could not be compressed safely for upload and exceeds the 90MB safe ceiling. Please retry with a shorter or lower resolution video."
        );
      }
      console.warn(
        `[VME][FALLBACK] Video is ${durationSeconds.toFixed(1)}s — skipping slow canvas fallback, uploading original file directly.`
      );
      onProgress?.(100);
      recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "long_video_direct_upload" }, performance.now() - fbStart);
      recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: file.size, wasCompressed: false, reason: "fallback_skipped_long_video" });
      recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: file.size });
      return { file, wasCompressed: false };
    }

    const res = await compressVideoSilent(
      file,
      onProgress ?? (() => {}),
      signal,
      trimStart,
      trimEnd,
      quality,
      jobId
    );

    if (res.file.size >= UPLOAD_SAFE_CEILING_BYTES) {
      console.error(
        `[VME][FALLBACK] Fallback output is ${res.file.size} bytes (>= 90 MB) and cannot be uploaded. Blocking upload.`
      );
      throw new Error(
        "This video could not be compressed safely for upload and exceeds the 90MB safe ceiling. Please retry with a shorter or lower resolution video."
      );
    }

    const fbDuration = performance.now() - fbStart;
    recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: reason }, fbDuration);
    recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
    recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });

    return res;
  }
}
