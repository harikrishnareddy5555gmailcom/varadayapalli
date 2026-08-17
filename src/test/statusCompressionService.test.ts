import { describe, it, expect, vi, beforeEach } from "vitest";
import { compressVideoSilent } from "@/services/videoProcessor";
import {
  StatusCompressionService,
  MIN_COMPRESSION_SAVINGS_RATIO,
  SMALL_FILE_BYPASS_THRESHOLD_MB,
  TARGET_MAX_SIZE_MB,
  MIN_BITRATE_FLOOR_STANDARD_BPS,
  MIN_BITRATE_FLOOR_HD_BPS,
} from "@/features/status/services/StatusCompressionService";
import {
  MediaEngine,
  BrowserCapabilityDetector,
  VmeError,
  type MediaAnalysis,
  type OperationOrchestrationResult,
  type ValidationResult,
  type QualityPolicy,
  type ProcessOptions,
} from "@universal-media-engine/media-engine";

const { mockFallbackFn } = vi.hoisted(() => {
  return {
    mockFallbackFn: vi.fn(async (file: File) => {
      return {
        file: new File([new ArrayBuffer(100)], "fallback_" + file.name, { type: file.type }),
        wasCompressed: true,
      };
    }),
  };
});

vi.mock("@/services/videoProcessor", () => ({
  compressVideoSilent: mockFallbackFn,
  getVideoMetadata: vi.fn(),
  extractVideoThumbnail: vi.fn(),
  extractVideoThumbnailFile: vi.fn(),
  extractFilmstripThumbnails: vi.fn(),
  estimateProcessingTime: vi.fn(),
  getMaxClipSeconds: vi.fn(() => 60),
  getSegmentBreakdown: vi.fn(() => []),
  mergeImageAndAudioToVideo: vi.fn(),
}));

function createDummyFile(sizeBytes: number, name = "test_video.mp4", type = "video/mp4"): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type });
}

describe("StatusCompressionService Smart Compression & Duration-Aware VME Policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    StatusCompressionService.setEngineForTest(null);
    StatusCompressionService.setCapabilityDetectorForTest(null);
  });

  // ── Pure Helper & Constant Unit Tests ──────────────────────────────────────
  describe("Policy Constants & Pure Helpers", () => {
    it("exports isolated policy constants", () => {
      expect(MIN_COMPRESSION_SAVINGS_RATIO).toBe(0.10);
      expect(SMALL_FILE_BYPASS_THRESHOLD_MB).toBe(15);
      expect(TARGET_MAX_SIZE_MB).toBe(40);
      expect(MIN_BITRATE_FLOOR_STANDARD_BPS).toBe(1_000_000);
      expect(MIN_BITRATE_FLOOR_HD_BPS).toBe(2_000_000);
    });

    it("shouldAttemptPreAnalysisCompression pre-check logic", () => {
      expect(StatusCompressionService.shouldAttemptPreAnalysisCompression(10 * 1024 * 1024, false, { bitrateBps: 1_800_000 })).toBe(false);
      expect(StatusCompressionService.shouldAttemptPreAnalysisCompression(10 * 1024 * 1024, false, { bitrateBps: 10_000_000 })).toBe(true);
      expect(StatusCompressionService.shouldAttemptPreAnalysisCompression(20 * 1024 * 1024, false)).toBe(true);
      expect(StatusCompressionService.shouldAttemptPreAnalysisCompression(5 * 1024 * 1024, true)).toBe(true);
    });

    it("getOrientationAwareResolution helper matrix", () => {
      expect(StatusCompressionService.getOrientationAwareResolution(1920, 1080, "standard")).toEqual({ maxWidth: 1280, maxHeight: 720 });
      expect(StatusCompressionService.getOrientationAwareResolution(1080, 1920, "standard")).toEqual({ maxWidth: 720, maxHeight: 1280 });
      expect(StatusCompressionService.getOrientationAwareResolution(1080, 1080, "standard")).toEqual({ maxWidth: 720, maxHeight: 720 });
      expect(StatusCompressionService.getOrientationAwareResolution(1920, 1080, "hd")).toEqual({ maxWidth: 1920, maxHeight: 1080 });
      expect(StatusCompressionService.getOrientationAwareResolution(1080, 1920, "hd")).toEqual({ maxWidth: 1080, maxHeight: 1920 });
      expect(StatusCompressionService.getOrientationAwareResolution(1080, 1080, "hd")).toEqual({ maxWidth: 1080, maxHeight: 1080 });
    });
  });

  // ── Milestone B Duration-Aware Bitrate Unit Tests ─────────────────────────
  describe("Milestone B Duration-Aware Bitrate Calculation Matrix", () => {
    // 1-7: Standard (720p) preset tests (Base 2.0 Mbps, Min Floor 1.0 Mbps)
    it("1. 30-second standard -> caps at base 2.0 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(30, "standard");
      expect(bps).toBe(2_000_000);
    });

    it("2. 60-second standard -> caps at base 2.0 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(60, "standard");
      expect(bps).toBe(2_000_000);
    });

    it("3. 90-second standard -> caps at base 2.0 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(90, "standard");
      expect(bps).toBe(2_000_000);
    });

    it("4. 120-second standard -> caps at base 2.0 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(120, "standard");
      expect(bps).toBe(2_000_000);
    });

    it("5. 180-second standard -> dynamically scales to ~1.58 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(180, "standard");
      expect(bps).toBe(1_584_515); // Under 2.0 Mbps, above 1.0 Mbps
    });

    it("6. 300-second standard -> enforces 1.0 Mbps quality floor", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(300, "standard");
      expect(bps).toBe(1_000_000); // Hits 1.0 Mbps floor (0.95M -> 1.0M)
    });

    it("7. 600-second standard -> enforces 1.0 Mbps quality floor", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(600, "standard");
      expect(bps).toBe(1_000_000); // Hits 1.0 Mbps floor
    });

    // 8-12: HD (1080p) preset tests (Base 4.5 Mbps, Min Floor 2.0 Mbps)
    it("8. 30-second HD -> caps at base 4.5 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(30, "hd");
      expect(bps).toBe(4_500_000);
    });

    it("9. 60-second HD -> caps at base 4.5 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(60, "hd");
      expect(bps).toBe(4_500_000);
    });

    it("10. 120-second HD -> dynamically scales to ~2.38 Mbps", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(120, "hd");
      expect(bps).toBe(2_376_772);
    });

    it("11. 300-second HD -> enforces 2.0 Mbps quality floor", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(300, "hd");
      expect(bps).toBe(2_000_000); // Hits 2.0 Mbps floor
    });

    it("12. 600-second HD -> enforces 2.0 Mbps quality floor", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(600, "hd");
      expect(bps).toBe(2_000_000); // Hits 2.0 Mbps floor
    });

    // 13-15: Source bitrate caps and quality floor enforcement
    it("13. Source bitrate lower than target -> never inflates target above source bitrate", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(60, "standard", 1_500_000);
      expect(bps).toBe(1_500_000); // Capped at source 1.5 Mbps
    });

    it("14. Source bitrate higher than target -> respects preset cap", () => {
      const bps = StatusCompressionService.getDurationAwareTargetBitrate(60, "standard", 10_000_000);
      expect(bps).toBe(2_000_000); // Capped at 2.0 Mbps
    });

    it("15. Enforces minimum bitrate floors for Standard (1 Mbps) and HD (2 Mbps)", () => {
      const bpsStd = StatusCompressionService.getDurationAwareTargetBitrate(1000, "standard");
      const bpsHd = StatusCompressionService.getDurationAwareTargetBitrate(1000, "hd");
      expect(bpsStd).toBe(1_000_000);
      expect(bpsHd).toBe(2_000_000);
    });
  });

  // ── Integration Tests ──────────────────────────────────────────────────────
  describe("Milestone B & C VME 1.1 Processing & Fast Trim Integration", () => {
    it("18. Passes duration-aware target bitrate to VME QualityPolicy", async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      let passedPolicy: QualityPolicy | undefined;
      const outputBlob = new Blob([new ArrayBuffer(10 * 1024 * 1024)], { type: "video/mp4" });

      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: "video",
          mimeType: "video/mp4",
          sizeBytes: 50 * 1024 * 1024,
          durationSeconds: 180, // 3 minute video
          resolution: { width: 1280, height: 720 },
          analyzedAt: new Date().toISOString(),
        } as MediaAnalysis),
        process: vi.fn().mockImplementation(async (_src, opts: ProcessOptions) => {
          passedPolicy = opts.qualityPolicy;
          return {
            processingResult: {
              producedArtifacts: [
                {
                  id: "art-1",
                  role: "processed",
                  mimeType: "video/mp4",
                  sizeBytes: 10 * 1024 * 1024,
                  provenance: { assetId: "asset-1", createdAt: "", version: 1 },
                  metadata: { blob: outputBlob },
                },
              ],
            },
          } as unknown as OperationOrchestrationResult;
        }),
        validate: vi.fn().mockResolvedValue({ status: "VALID" }),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);

      const file = createDummyFile(50 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file);

      expect(res.wasCompressed).toBe(true);
      expect(passedPolicy?.targetBitrateRange?.targetBps).toBe(1_584_515); // Duration-aware bitrate for 180s
      expect(passedPolicy?.maxSizeBytes).toBe(40 * 1024 * 1024);
    });

    it("19. VME 1.1 Fast Trim: passes selectedSegment to VME process() and accepts valid trimmed output", async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      let passedOptions: ProcessOptions | undefined;
      const outputBlob = new Blob([new ArrayBuffer(8 * 1024 * 1024)], { type: "video/mp4" });

      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: "video",
          mimeType: "video/mp4",
          sizeBytes: 30 * 1024 * 1024,
          durationSeconds: 60,
          resolution: { width: 1920, height: 1080 },
          analyzedAt: new Date().toISOString(),
        } as MediaAnalysis),
        process: vi.fn().mockImplementation(async (_src, opts: ProcessOptions) => {
          passedOptions = opts;
          return {
            processingResult: {
              producedArtifacts: [
                {
                  id: "art-1",
                  role: "processed",
                  mimeType: "video/mp4",
                  sizeBytes: 8 * 1024 * 1024,
                  provenance: { assetId: "asset-1", createdAt: "", version: 1 },
                  metadata: { blob: outputBlob },
                },
              ],
            },
          } as unknown as OperationOrchestrationResult;
        }),
        validate: vi.fn().mockResolvedValue({ status: "VALID" }),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);

      const file = createDummyFile(30 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file, undefined, undefined, 10.0, 30.0);

      expect(res.wasCompressed).toBe(true);
      expect(passedOptions?.selectedSegment).toEqual({ startTimeSeconds: 10.0, endTimeSeconds: 30.0 });
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it("20. VME 1.1 Fast Trim: invalid trim range (start >= end) falls back to compressVideoSilent", async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          durationSeconds: 60,
        } as MediaAnalysis),
        process: vi.fn(),
        validate: vi.fn(),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);

      const file = createDummyFile(30 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file, undefined, undefined, 40.0, 30.0); // Invalid (start > end)

      expect(mockFallbackFn).toHaveBeenCalled();
      expect(res.wasCompressed).toBe(true);
    });

    it("21. 4K Video Scaling: 3840x2160 landscape scales to 1920x1080 for HD preset", async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      let passedPolicy: QualityPolicy | undefined;
      const outputBlob = new Blob([new ArrayBuffer(15 * 1024 * 1024)], { type: "video/mp4" });

      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          resolution: { width: 3840, height: 2160 },
          durationSeconds: 30,
        } as MediaAnalysis),
        process: vi.fn().mockImplementation(async (_src, opts: ProcessOptions) => {
          passedPolicy = opts.qualityPolicy;
          return {
            processingResult: {
              producedArtifacts: [
                {
                  id: "art-1",
                  role: "processed",
                  mimeType: "video/mp4",
                  sizeBytes: 15 * 1024 * 1024,
                  provenance: { assetId: "asset-1", createdAt: "", version: 1 },
                  metadata: { blob: outputBlob },
                },
              ],
            },
          } as unknown as OperationOrchestrationResult;
        }),
        validate: vi.fn().mockResolvedValue({ status: "VALID" }),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);

      const file = createDummyFile(100 * 1024 * 1024);
      await StatusCompressionService.compressVideo(file, undefined, undefined, undefined, undefined, "hd");

      expect(passedPolicy?.targetResolution).toEqual({ maxWidth: 1920, maxHeight: 1080 });
    });

    it("22. Encode-and-compare & cancellation preserved", async () => {
      const controller = new AbortController();
      controller.abort();

      const file = createDummyFile(50 * 1024 * 1024);
      await expect(
        StatusCompressionService.compressVideo(file, undefined, controller.signal)
      ).rejects.toThrow("Cancelled by user");

      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it("23. VME failure fallback preserved", async () => {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      const mockEngine = {
        analyze: vi.fn().mockRejectedValue(new Error("VME failure")),
        process: vi.fn(),
        validate: vi.fn(),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);

      const file = createDummyFile(50 * 1024 * 1024);
      const res = await StatusCompressionService.compressVideo(file);

      expect(mockFallbackFn).toHaveBeenCalled();
      expect(res.wasCompressed).toBe(true);
    });
  });

  // ── Phase 1 Fix — Trim Classification Consistency Tests ──────────────────
  // Verifies that isUserTrimmed (evaluated post-analysis) uses the same semantics
  // as uploadQueueService.ts: trimEnd must be >= 0.5s before the source end
  // to qualify as a real user trim.  Full-duration selections must NOT bypass
  // the encode-and-compare 10 % savings requirement.
  describe("Phase 1 Fix — Trim Classification Consistency (post-analysis isUserTrimmed)", () => {
    /**
     * Shared helper: builds a mock engine whose analyze() returns the given
     * sourceDuration. process() returns a VME output that is only 5% smaller
     * than the input — intentionally below the 10% MIN_COMPRESSION_SAVINGS_RATIO.
     * If isUserTrimmed is incorrectly true, this savings threshold is bypassed and
     * wasCompressed=true; if correctly false, the original file is returned.
     */
    function buildEngineWithDuration(sourceDuration: number, inputSizeBytes: number) {
      const mockDetector = {
        detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
      } as unknown as BrowserCapabilityDetector;
      StatusCompressionService.setCapabilityDetectorForTest(mockDetector);

      // VME output = 95% of input (only 5% smaller — below 10% threshold)
      const outputSize = Math.floor(inputSizeBytes * 0.95);
      const outputBlob = new Blob([new ArrayBuffer(outputSize)], { type: "video/mp4" });

      const mockEngine = {
        analyze: vi.fn().mockResolvedValue({
          mediaType: "video",
          mimeType: "video/mp4",
          sizeBytes: inputSizeBytes,
          durationSeconds: sourceDuration,
          resolution: { width: 1280, height: 720 },
          analyzedAt: new Date().toISOString(),
        } as MediaAnalysis),
        process: vi.fn().mockResolvedValue({
          processingResult: {
            producedArtifacts: [
              {
                id: "art-1",
                role: "processed",
                mimeType: "video/mp4",
                sizeBytes: outputSize,
                provenance: { assetId: "asset-1", createdAt: "", version: 1 },
                metadata: { blob: outputBlob },
              },
            ],
          },
        } as unknown as OperationOrchestrationResult),
        validate: vi.fn().mockResolvedValue({ status: "VALID" } as ValidationResult),
      } as unknown as MediaEngine;

      StatusCompressionService.setEngineForTest(mockEngine);
      return mockEngine;
    }

    it("24. trimEnd === sourceDuration → NOT a user trim → encode-and-compare runs → original retained (< 10% savings)", async () => {
      // trimEnd equals the source duration exactly — this is a full-duration
      // selection and must NOT be classified as a real user trim.
      // Because the VME output is only 5% smaller, encode-and-compare must
      // discard it and return the original file.
      const sourceDuration = 60;
      const inputSize = 20 * 1024 * 1024; // 20 MB
      buildEngineWithDuration(sourceDuration, inputSize);

      const file = createDummyFile(inputSize);
      // trimEnd = sourceDuration (full selection, no real trim)
      const res = await StatusCompressionService.compressVideo(
        file, undefined, undefined,
        undefined,     // trimStart = undefined
        sourceDuration // trimEnd = full duration
      );

      // Must return original because savings < 10% and it is NOT a user trim
      expect(res.file).toBe(file);
      expect(res.wasCompressed).toBe(false);
      // Fallback must NOT have been called (non-beneficial VME → retain original, not fallback)
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it("25. trimEnd === sourceDuration - 0.4 → NOT a user trim (< 0.5s gap) → encode-and-compare runs → original retained", async () => {
      // A trimEnd that is only 0.4s before the source end is within the 0.5s
      // tolerance and should NOT be classified as a real user trim.
      const sourceDuration = 60;
      const inputSize = 20 * 1024 * 1024;
      buildEngineWithDuration(sourceDuration, inputSize);

      const file = createDummyFile(inputSize);
      const res = await StatusCompressionService.compressVideo(
        file, undefined, undefined,
        undefined,
        sourceDuration - 0.4  // 59.6s — inside 0.5s tolerance
      );

      expect(res.file).toBe(file);
      expect(res.wasCompressed).toBe(false);
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it("26. trimEnd === sourceDuration - 1.0 → IS a user trim (≥ 0.5s gap) → encode-and-compare bypassed → trimmed output accepted", async () => {
      // A trimEnd 1.0s before the source end is a real user trim.
      // The encode-and-compare 10% requirement is bypassed for user trims;
      // the VME trimmed output (even if only 5% smaller) is accepted.
      const sourceDuration = 60;
      const inputSize = 20 * 1024 * 1024;
      const engine = buildEngineWithDuration(sourceDuration, inputSize);

      const file = createDummyFile(inputSize);
      const res = await StatusCompressionService.compressVideo(
        file, undefined, undefined,
        undefined,
        sourceDuration - 1.0  // 59.0s — a genuine end trim
      );

      // VME process() must have been called with the selected segment
      expect(engine.process).toHaveBeenCalled();
      const callArgs = (engine.process as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(callArgs[1].selectedSegment).toMatchObject({
        endTimeSeconds: expect.closeTo(sourceDuration - 1.0, 1),
      });

      // Trimmed output is accepted regardless of savings ratio
      expect(res.wasCompressed).toBe(true);
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });

    it("27. trimStart > 0.2 with no trimEnd → IS a user trim → encode-and-compare bypassed", async () => {
      // A non-zero trimStart (> 0.2s) always qualifies as a real user trim,
      // regardless of trimEnd. The encode-and-compare threshold is bypassed.
      const sourceDuration = 60;
      const inputSize = 20 * 1024 * 1024;
      const engine = buildEngineWithDuration(sourceDuration, inputSize);

      const file = createDummyFile(inputSize);
      const res = await StatusCompressionService.compressVideo(
        file, undefined, undefined,
        5.0,      // trimStart = 5s (> 0.2s threshold → real start trim)
        undefined // trimEnd = undefined
      );

      expect(engine.process).toHaveBeenCalled();
      const callArgs = (engine.process as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(callArgs[1].selectedSegment).toMatchObject({
        startTimeSeconds: expect.closeTo(5.0, 1),
      });

      // Trimmed output is accepted regardless of savings ratio
      expect(res.wasCompressed).toBe(true);
      expect(mockFallbackFn).not.toHaveBeenCalled();
    });
  });
});
