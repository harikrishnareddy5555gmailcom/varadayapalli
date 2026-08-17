import { compressImage } from "@/lib/imageCompression";
import { compressVideoSilent } from "@/services/videoProcessor";
import { recordDiagnosticEvent } from "@/services/uploadDiagnosticService";
import {
  MediaEngine,
  BrowserSourceAdapter,
  BrowserCapabilityDetector,
  VmeError,
  type QualityPolicy,
  type OperationProgress,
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
  private static engineInstance: MediaEngine | null = null;
  private static capabilityDetector: BrowserCapabilityDetector | null = null;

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
    if (!StatusCompressionService.engineInstance) {
      StatusCompressionService.engineInstance = MediaEngine.createDefaultBrowserEngine();
    }
    return StatusCompressionService.engineInstance;
  }

  /**
   * Allows injecting a mock/override engine for testing or custom configuration.
   */
  public static setEngineForTest(engine: MediaEngine | null): void {
    StatusCompressionService.engineInstance = engine;
  }

  /**
   * Allows resetting capability detector for testing.
   */
  public static setCapabilityDetectorForTest(detector: BrowserCapabilityDetector | null): void {
    StatusCompressionService.capabilityDetector = detector;
  }

  /**
   * Compress image for status upload.
   */
  static async compressImage(file: File): Promise<File> {
    return compressImage(file, "status");
  }

  /**
   * Main fail-safe video compression entry point.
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
    // Rule 1: Immediate Cancellation Check
    if (signal?.aborted) {
      throw new Error("Cancelled by user");
    }

    recordDiagnosticEvent(jobId, "COMPRESSION_START", { originalSize: file.size, quality, trimStart, trimEnd });

    // Rule 2: Capability Check (WebCodecs)
    try {
      const detector = StatusCompressionService.capabilityDetector ?? new BrowserCapabilityDetector();
      const caps = await detector.detect();
      if (!caps.hasWebCodecs) {
        recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: "no_webcodecs" });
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
        recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "no_webcodecs" }, performance.now() - fbStart);
        recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
        recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
        return res;
      }
    } catch (capErr: any) {
      // Capability detector failure → safe fallback
      recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: `capability_detector_failure: ${capErr?.message || String(capErr)}` });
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
      recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "capability_detector_failure" }, performance.now() - fbStart);
      recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
      recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
      return res;
    }

    // Rule 3: VME Execution with Smart Compression, VME 1.1 Fast Trim, & Encode-and-Compare Evaluation
    // NOTE: isUserTrimmed is declared post-analysis (below) where sourceDuration is known.
    // This ensures a full-duration trimEnd is never misclassified as a real user trim.
    try {
      const engine = StatusCompressionService.getEngine();
      const source = BrowserSourceAdapter.fromFile(file);

      // Step A: Analyze Source Video Properties
      recordDiagnosticEvent(jobId, "VME_ANALYZE_START");
      const vmeAnalyzeStart = performance.now();
      const analysis = await engine.analyze(source, { signal });
      const vmeAnalyzeDuration = performance.now() - vmeAnalyzeStart;
      recordDiagnosticEvent(jobId, "VME_ANALYZE_END", {
        durationSeconds: analysis?.durationSeconds,
        width: analysis?.resolution?.width,
        height: analysis?.resolution?.height,
        bitrateBps: analysis?.bitrateBps,
      }, vmeAnalyzeDuration);

      if (signal?.aborted) {
        throw new Error("Cancelled by user");
      }

      // Step B: Trim Range Validation & Segment Selection
      const sourceDuration = analysis?.durationSeconds;

      // Definitive trim classification using the actual source duration — matches
      // uploadQueueService.ts semantics exactly:
      //   trimStart > 0.2 seconds → real start trim
      //   trimEnd > 0 AND trimEnd < (sourceDuration - 0.5) → real end trim
      // A full-duration trimEnd (trimEnd === sourceDuration, or within 0.5 s of it)
      // is NOT a real user trim and must not bypass the encode-and-compare policy.
      const isUserTrimmed =
        (trimStart != null && trimStart > 0.2) ||
        (trimEnd != null && trimEnd > 0 &&
          (sourceDuration == null || sourceDuration <= 0 || trimEnd < sourceDuration - 0.5));

      recordDiagnosticEvent(jobId, "TRIM_STATE_RESOLVED", {
        isUserTrimmed,
        trimStart,
        trimEnd,
        sourceDuration,
        durationDiff: sourceDuration != null && trimEnd != null ? sourceDuration - trimEnd : null,
        sourceContext: "StatusCompressionService.compressVideo",
      });
      let validTrimStart: number | undefined;
      let validTrimEnd: number | undefined;
      let selectedSegment: { startTimeSeconds: number; endTimeSeconds: number } | undefined;

      if (isUserTrimmed) {
        const start = trimStart ?? 0;
        const end = trimEnd ?? sourceDuration;

        // Validate trim bounds strictly
        const isValidRange =
          start >= 0 &&
          end != null &&
          end > start &&
          (sourceDuration == null || sourceDuration <= 0 || start < sourceDuration) &&
          (sourceDuration == null || sourceDuration <= 0 || end <= sourceDuration + 1.0);

        if (!isValidRange) {
          // Invalid trim range -> safe fallback to legacy processor
          recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: "invalid_trim_range" });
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
          recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "invalid_trim_range" }, performance.now() - fbStart);
          recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
          recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
          return res;
        }

        validTrimStart = Math.max(0, start);
        validTrimEnd = sourceDuration ? Math.min(sourceDuration, end) : end;
        selectedSegment = {
          startTimeSeconds: validTrimStart,
          endTimeSeconds: validTrimEnd,
        };
      }

      // Step C: Smart Pre-Analysis Decision Check
      const shouldCompress = StatusCompressionService.shouldAttemptPreAnalysisCompression(
        file.size,
        isUserTrimmed,
        analysis
      );

      recordDiagnosticEvent(jobId, "COMPRESSION_DECISION", {
        originalSize: file.size,
        isUserTrimmed,
        shouldCompress,
        durationSeconds: sourceDuration,
        bitrateBps: analysis?.bitrateBps,
      });

      if (!shouldCompress) {
        recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: file.size, wasCompressed: false });
        recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: file.size });
        return { file, wasCompressed: false };
      }

      // Step D: Construct Orientation & Duration-Aware Quality Policy
      const isHd = quality === "hd";
      const srcWidth = analysis?.resolution?.width;
      const srcHeight = analysis?.resolution?.height;
      const effectiveDurationSec =
        validTrimStart != null && validTrimEnd != null
          ? validTrimEnd - validTrimStart
          : sourceDuration;

      const srcBitrate =
        analysis?.bitrateBps ??
        (sourceDuration && sourceDuration > 0 ? (file.size * 8) / sourceDuration : undefined);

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

      // Step E: Process via VME 1.1 Engine
      recordDiagnosticEvent(jobId, "VME_PROCESS_START");
      const vmeProcStart = performance.now();
      const orchestrationResult = await engine.process(source, {
        signal,
        qualityPolicy,
        selectedSegment,
        metadata: selectedSegment ? { selectedSegment } : undefined,
        onProgress: (vmeProgress: OperationProgress) => {
          if (typeof vmeProgress.percentage === "number" && onProgress) {
            const clamped = Math.max(0, Math.min(99, Math.round(vmeProgress.percentage)));
            onProgress(clamped);
          }
        },
      });
      const vmeProcDuration = performance.now() - vmeProcStart;
      recordDiagnosticEvent(jobId, "VME_PROCESS_END", {}, vmeProcDuration);

      if (signal?.aborted) {
        throw new Error("Cancelled by user");
      }

      // Step F: Artifact Extraction
      const producedArtifacts = orchestrationResult.processingResult?.producedArtifacts;
      if (!producedArtifacts || producedArtifacts.length === 0) {
        recordDiagnosticEvent(jobId, "VME_RESULT", { hasUsableBlob: false, hasUsableFile: false, artifactCount: 0 });
        recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: "vme_produced_no_artifacts" });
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
        recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "vme_produced_no_artifacts" }, performance.now() - fbStart);
        recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
        recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
        return res;
      }

      const primaryArtifact = producedArtifacts[0];
      if (!primaryArtifact) {
        return compressVideoSilent(
          file,
          onProgress ?? (() => {}),
          signal,
          trimStart,
          trimEnd,
          quality,
          jobId
        );
      }

      const rawBlob =
        (primaryArtifact.metadata?.blob as Blob | undefined) ??
        (primaryArtifact.metadata?.payload as Blob | undefined);

      if (!rawBlob || !(rawBlob instanceof Blob) || rawBlob.size === 0) {
        recordDiagnosticEvent(jobId, "VME_RESULT", { hasUsableBlob: false, hasUsableFile: false, artifactCount: producedArtifacts.length });
        recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: "vme_invalid_blob_payload" });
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
        recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "vme_invalid_blob_payload" }, performance.now() - fbStart);
        recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
        recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
        return res;
      }

      // Step G: Validate Output
      const validationResult = await engine.validate(
        orchestrationResult.processingResult,
        {
          signal,
          metadata: selectedSegment ? { selectedSegment } : undefined,
        }
      );

      if (validationResult.status === "INVALID") {
        recordDiagnosticEvent(jobId, "VME_RESULT", { hasUsableBlob: true, hasUsableFile: false, validationStatus: "INVALID" });
        recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: "vme_validation_failed_invalid" });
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
        recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: "vme_validation_failed_invalid" }, performance.now() - fbStart);
        recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
        recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
        return res;
      }

      // Step H: Convert Blob to File
      const outputMime = primaryArtifact.mimeType || "video/mp4";
      const ext = outputMime.includes("webm") ? ".webm" : ".mp4";
      const safeName = (file.name || `video${ext}`).replace(/\.[^/.]+$/, "") + ext;
      const processedFile = new File([rawBlob], safeName, { type: outputMime });

      recordDiagnosticEvent(jobId, "VME_RESULT", {
        hasUsableBlob: true,
        hasUsableFile: true,
        artifactCount: producedArtifacts.length,
        outputSize: processedFile.size,
      });

      // Step I: Encode-and-Compare Evaluation
      // For user-trimmed videos, always select trimmed output (since trimming was requested).
      // For untrimmed videos, require output to be at least MIN_COMPRESSION_SAVINGS_RATIO (10%) smaller than input.
      if (!isUserTrimmed) {
        const isMeaningfullySmaller = processedFile.size < file.size * (1 - MIN_COMPRESSION_SAVINGS_RATIO);

        if (!isMeaningfullySmaller) {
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
    } catch (err: unknown) {
      // Re-throw user cancellation — NEVER convert cancellation into fallback
      if (
        signal?.aborted ||
        (err instanceof VmeError && err.category === "CANCELLATION") ||
        (err instanceof Error && err.message === "Cancelled by user")
      ) {
        throw err instanceof Error ? err : new Error("Cancelled by user");
      }

      // Any other processing error → safe fallback
      const errMsg = err instanceof Error ? err.message : String(err);
      recordDiagnosticEvent(jobId, "FALLBACK_START", { fallbackReason: `vme_exception: ${errMsg}` });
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
      recordDiagnosticEvent(jobId, "FALLBACK_END", { fallbackReason: `vme_exception: ${errMsg}` }, performance.now() - fbStart);
      recordDiagnosticEvent(jobId, "COMPRESSION_END", { finalSize: res.file.size, wasCompressed: res.wasCompressed });
      recordDiagnosticEvent(jobId, "FINAL_FILE_CREATED", { fileSize: res.file.size });
      return res;
    }
  }
}


