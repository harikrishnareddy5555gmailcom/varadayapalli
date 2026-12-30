import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  VmeService,
  compressVideo,
  detectWebCodecsHardware,
  getVmeEngine,
  setVmeEngineForTest,
  getVmeCapabilityDetector,
  setVmeCapabilityDetectorForTest,
  type VmeCompressionOptions,
} from "@/services/media/vmeService";
import type {
  MediaEngine,
  BrowserCapabilityDetector,
  OperationOrchestrationResult,
  ValidationResult,
  ProcessOptions,
} from "@universal-media-engine/media-engine";

const { mockCompressVideoSilent } = vi.hoisted(() => {
  return {
    mockCompressVideoSilent: vi.fn(async (file: File) => {
      return {
        file: new File([new ArrayBuffer(1234)], "silent_" + file.name, { type: "video/mp4" }),
        wasCompressed: true,
      };
    }),
  };
});

vi.mock("@/services/videoProcessor", () => ({
  compressVideoSilent: mockCompressVideoSilent,
}));

function createDummyFile(sizeBytes = 10 * 1024 * 1024, name = "test_sample.mp4", type = "video/mp4"): File {
  return new File([new ArrayBuffer(sizeBytes)], name, { type });
}

describe("VmeService Production Facade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setVmeEngineForTest(null);
    setVmeCapabilityDetectorForTest(null);
  });

  afterEach(() => {
    setVmeEngineForTest(null);
    setVmeCapabilityDetectorForTest(null);
  });

  it("1. Exposes singleton engine and capability detector management", () => {
    const engine1 = getVmeEngine();
    const engine2 = getVmeEngine();
    expect(engine1).toBe(engine2);

    const detector1 = getVmeCapabilityDetector();
    const detector2 = getVmeCapabilityDetector();
    expect(detector1).toBe(detector2);

    const mockEngine = {} as MediaEngine;
    setVmeEngineForTest(mockEngine);
    expect(getVmeEngine()).toBe(mockEngine);
  });

  it("2. Hardware detection reports not accelerated when WebCodecs is unavailable", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: false, hardwareAcceleration: "none" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const status = await detectWebCodecsHardware(true);
    expect(status.isSupported).toBe(false);
    expect(status.hasHardwareAcceleration).toBe(false);
  });

  it("3. Falls back to compressVideoSilent when hardware WebCodecs is unsupported", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: false, hardwareAcceleration: "none" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const file = createDummyFile(20 * 1024 * 1024);
    const result = await compressVideo(file, { quality: "standard" });

    expect(result.wasCompressed).toBe(true);
    expect(result.isFallback).toBe(true);
    expect(mockCompressVideoSilent).toHaveBeenCalledTimes(1);
    expect(result.file.name).toBe("silent_test_sample.mp4");
  });

  it("4. Successfully runs VME compression when hardware WebCodecs is available", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: "full" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const outputBlob = new Blob([new ArrayBuffer(8 * 1024 * 1024)], { type: "video/mp4" });
    let passedOptions: ProcessOptions | undefined;

    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: "video",
        mimeType: "video/mp4",
        sizeBytes: 20 * 1024 * 1024,
        durationSeconds: 45,
        resolution: { width: 1920, height: 1080 },
        analyzedAt: new Date().toISOString(),
      }),
      process: vi.fn().mockImplementation(async (_source, opts: ProcessOptions) => {
        passedOptions = opts;
        return {
          processingResult: {
            producedArtifacts: [
              {
                id: "art-test-1",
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
      validate: vi.fn().mockResolvedValue({ status: "VALID" } as ValidationResult),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const file = createDummyFile(20 * 1024 * 1024);
    const progressSpy = vi.fn();
    const result = await compressVideo(file, {
      quality: "standard",
      trimStart: 5,
      trimEnd: 25,
      onProgress: progressSpy,
    });

    expect(result.wasCompressed).toBe(true);
    expect(result.isFallback).toBe(false);
    expect(mockCompressVideoSilent).not.toHaveBeenCalled();
    expect(result.file.type).toBe("video/mp4");
    expect(mockEngine.validate).toHaveBeenCalled();
    expect(passedOptions?.selectedSegment).toEqual({ startTimeSeconds: 5, endTimeSeconds: 25 });
  });

  it("5. Automatically falls back to compressVideoSilent if VME transcode or validation fails", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: "full" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({ durationSeconds: 30 }),
      process: vi.fn().mockRejectedValue(new Error("GPU transcode pipeline error")),
      validate: vi.fn(),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const file = createDummyFile(25 * 1024 * 1024);
    const result = await compressVideo(file);

    expect(result.wasCompressed).toBe(true);
    expect(result.isFallback).toBe(true);
    expect(mockCompressVideoSilent).toHaveBeenCalledTimes(1);
  });

  it("6. Rejects with cancellation error when AbortSignal is already triggered", async () => {
    const controller = new AbortController();
    controller.abort();

    const file = createDummyFile();
    await expect(compressVideo(file, { signal: controller.signal })).rejects.toThrow("Cancelled by user");
    expect(mockCompressVideoSilent).not.toHaveBeenCalled();
  });

  it("7. Serializes concurrent video compressions to prevent GPU overload", async () => {
    let activeEncoders = 0;
    let maxConcurrentObserved = 0;

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: "full" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({ durationSeconds: 20 }),
      process: vi.fn().mockImplementation(async () => {
        activeEncoders++;
        maxConcurrentObserved = Math.max(maxConcurrentObserved, activeEncoders);
        // Simulate async GPU work
        await new Promise((resolve) => setTimeout(resolve, 30));
        activeEncoders--;
        return {
          transcodedArtifact: {
            type: "video/mp4",
            payload: new Uint8Array([1, 2, 3]),
          },
        };
      }),
      validate: vi.fn().mockResolvedValue({ status: "VALID", valid: true }),
    } as unknown as MediaEngine;
    setVmeEngineForTest(mockEngine);

    // Launch 3 compressions concurrently
    const p1 = compressVideo(createDummyFile(10 * 1024 * 1024, "vid1.mp4"));
    const p2 = compressVideo(createDummyFile(10 * 1024 * 1024, "vid2.mp4"));
    const p3 = compressVideo(createDummyFile(10 * 1024 * 1024, "vid3.mp4"));

    const results = await Promise.all([p1, p2, p3]);
    expect(results).toHaveLength(3);
    // Strict concurrency = 1
    expect(maxConcurrentObserved).toBe(1);
    expect(activeEncoders).toBe(0);
  });

  it("8. Allows aborting a queued compression before it starts executing", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: "full" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    let secondStarted = false;
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({ durationSeconds: 20 }),
      process: vi.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return {
          transcodedArtifact: {
            type: "video/mp4",
            payload: new Uint8Array([1, 2, 3]),
          },
        };
      }),
      validate: vi.fn().mockResolvedValue({ status: "VALID", valid: true }),
    } as unknown as MediaEngine;
    setVmeEngineForTest(mockEngine);

    const controller2 = new AbortController();

    const p1 = compressVideo(createDummyFile(10 * 1024 * 1024, "vid1.mp4"));
    const p2 = compressVideo(createDummyFile(10 * 1024 * 1024, "vid2.mp4"), { signal: controller2.signal });

    // Abort p2 while p1 is actively encoding
    controller2.abort();

    await expect(p2).rejects.toThrow("Cancelled by user");
    const r1 = await p1;
    expect(r1.wasCompressed).toBe(true);
  });

  it("9. Re-compressing the same completed file returns cached result instantly without re-invoking engine", async () => {
    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true, hardwareAcceleration: "full" }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    let processCallCount = 0;
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({ durationSeconds: 10 }),
      process: vi.fn().mockImplementation(async () => {
        processCallCount++;
        return {
          transcodedArtifact: {
            type: "video/mp4",
            payload: new Uint8Array([1, 2, 3, 4]),
          },
        };
      }),
      validate: vi.fn().mockResolvedValue({ status: "VALID", valid: true }),
    } as unknown as MediaEngine;
    setVmeEngineForTest(mockEngine);

    const testFile = createDummyFile(15 * 1024 * 1024, "duplicate_test.mp4");

    // First compression
    const res1 = await compressVideo(testFile);
    expect(res1.wasCompressed).toBe(true);
    expect(processCallCount).toBe(1);

    // Second compression of same file shortly after (e.g. upload queue or retry)
    const res2 = await compressVideo(testFile);
    expect(res2.wasCompressed).toBe(true);
    expect(res2.file.name).toBe(res1.file.name);
    // engine.process must NOT have been called a second time
    expect(processCallCount).toBe(1);
  });
});
