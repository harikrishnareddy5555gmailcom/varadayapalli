import { compressImage } from "@/lib/imageCompression";
import { compressVideoSilent } from "@/services/videoProcessor";
import { recordDiagnosticEvent } from "@/services/uploadDiagnosticService";
import {
  MediaEngine,
  BrowserCapabilityDetector,
  VmeError,
  getVmeEngine,
  setVmeEngineForTest,
  getVmeCapabilityDetector,
  setVmeCapabilityDetectorForTest,
  compressVideoWithVme,
  type QualityPolicy,
  type OperationProgress,
  type MediaAnalysis,
  type MediaSegment,
  type OperationOrchestrationResult,
  type ValidationResult,
} from "@/services/media/vme-engine";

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
    // 1. Immediate Cancellation Check
    if (signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    recordDiagnosticEvent(jobId, "COMPRESSION_START", { originalSize: file.size, quality, trimStart, trimEnd });

    let sourceDuration: number | undefined;
    let srcWidth: number | undefined;
    let srcHeight: number | undefined;
    let srcBitrate: number | undefined;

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
    } catch {
      // Non-fatal pre-analysis probe failure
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
    const shouldCompress = StatusCompressionService.shouldAttemptPreAnalysisCompression(
      file.size,
      isUserTrimmed,
      { bitrateBps: srcBitrate, durationSeconds: sourceDuration }
    );

    if (!shouldCompress) {
      console.info("[VME][PROCESS] Skipping compression — source file is small and efficiently encoded.");
      recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: file.size, wasCompressed: false, reason: "bypass_threshold_met" });
      recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: file.size });
      return {
        file,
        wasCompressed: false,
      };
    }

    // 5. Build Duration-Aware Quality Policy
    const isHd = quality === "hd";
    const targetResolution = StatusCompressionService.getOrientationAwareResolution(srcWidth, srcHeight, quality);
    const targetBps = StatusCompressionService.getDurationAwareTargetBitrate(
      effectiveDurationSec,
      quality,
      srcBitrate
    );

    const qualityPolicy: QualityPolicy = {
      qualityTarget: isHd ? "maximum" : "balanced",
      targetResolution,
      targetBitrateRange: {
        targetBps,
      },
      maxSizeBytes: TARGET_MAX_SIZE_MB * 1024 * 1024,
      requireAudio: true,
      requireFrameIntegrity: true,
      requireTimestampIntegrity: true,
      requireAvSync: true,
    };

    // 6. Execute VME Video Compression
    recordDiagnosticEvent(jobId, "VME_PROCESS_START");
    const vmeResult = await compressVideoWithVme(file, {
      qualityPolicy,
      signal,
      selectedSegment,
      jobId,
      onProgress,
    });

    if (signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    // 7. Handle VME Failure / Fallback
    if (!vmeResult.success || !vmeResult.file) {
      const fallbackReason = vmeResult.error?.message || "vme_processing_failed";
      return StatusCompressionService.executeFallback(
        fallbackReason,
        file,
        onProgress,
        signal,
        trimStart,
        trimEnd,
        quality,
        jobId,
        sourceDuration,
        vmeResult.error
      );
    }

    const processedFile = vmeResult.file;

    // 8. Encode-and-Compare Evaluation
    // For user-trimmed videos, always select trimmed output.
    // For untrimmed videos, require output to be at least MIN_COMPRESSION_SAVINGS_RATIO (10%) smaller than input.
    if (!isUserTrimmed) {
      const isMeaningfullySmaller = processedFile.size < file.size * (1 - MIN_COMPRESSION_SAVINGS_RATIO);
      if (!isMeaningfullySmaller) {
        console.info("[VME][OUTPUT] Compressed file not meaningfully smaller than input. Preserving original file.", {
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

    recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: processedFile.size, wasCompressed: true });
    recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: processedFile.size });
    return {
      file: processedFile,
      wasCompressed: true,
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

    const res = await compressVideoSilent(
      file,
      onProgress ?? (() => {}),
      signal,
      trimStart,
      trimEnd,
      quality,
      jobId
    );

    const fbDuration = performance.now() - fbStart;
    recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: reason }, fbDuration);
    recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
    recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });

    return res;
  }
}
