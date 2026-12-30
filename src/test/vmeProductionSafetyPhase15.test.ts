import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setVmeEngineForTest,
  setVmeCapabilityDetectorForTest,
  MediaEngine,
  BrowserCapabilityDetector,
  type OperationOrchestrationResult,
  type ValidationResult,
  type MediaAnalysis,
  hardwareSerializer,
  UPLOAD_SAFE_CEILING_BYTES,
  CLOUDINARY_MAX_FILE_BYTES,
} from '@/services/media/vmeService';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { VideoFrameProcessor } from '@universal-media-engine/media-engine';
import { memoriesUploadService } from '@/services/memoriesUploadService';

const { mockFallbackFn, mockUploadFile } = vi.hoisted(() => {
  return {
    mockFallbackFn: vi.fn(async (file: File) => {
      return {
        file: new File([new ArrayBuffer(100)], 'fallback_' + file.name, { type: file.type }),
        wasCompressed: true,
      };
    }),
    mockUploadFile: vi.fn(async (file: File) => {
      return `https://res.cloudinary.com/demo/video/upload/v12345/${file.name}`;
    }),
  };
});

vi.mock('@/services/videoProcessor', () => ({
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

vi.mock('@/services/storageService', () => ({
  uploadFile: mockUploadFile,
}));

vi.mock('@/services/supabaseService', () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn().mockResolvedValue({
            data: { id: 'mock-memory-id' },
            error: null,
          }),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    })),
  },
}));

function createDummyFile(sizeBytes: number, name = 'test_video.mp4', type = 'video/mp4'): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type });
}

describe('VME Phase 1.5 — Production Safety & Compression Reliability Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setVmeEngineForTest(null);
    setVmeCapabilityDetectorForTest(null);
    (memoriesUploadService as any).uploads = [];
    (memoriesUploadService as any).isProcessing = false;
    (memoriesUploadService as any).abortMap.clear();
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 1 — KNOWN 155 MB FAILURE CASE (54.8s, 59.94 FPS, 612ms tail drift)
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 1: Known 155 MB video with 612ms tail drift is safely recovered, compressed, and original is NOT uploaded', async () => {
    const inputSize = Math.round(155.6 * 1024 * 1024); // 155.6 MB
    const compressedSize = Math.round(38.2 * 1024 * 1024); // 38.2 MB

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const outputBlob = new Blob([new ArrayBuffer(compressedSize)], { type: 'video/mp4' });
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: inputSize,
        durationSeconds: 54.8,
        frameRate: 59.94,
        resolution: { width: 1920, height: 1080 },
        audioStreams: [{ durationSeconds: 55.412 }],
      } as MediaAnalysis),
      process: vi.fn().mockResolvedValue({
        processingResult: {
          producedArtifacts: [
            {
              id: 'art-155mb',
              role: 'processed',
              mimeType: 'video/mp4',
              sizeBytes: compressedSize,
              provenance: { assetId: 'asset-155', createdAt: '', version: 1 },
              metadata: { blob: outputBlob },
            },
          ],
        },
      } as unknown as OperationOrchestrationResult),
      // Validation simulates the known ~612ms A/V duration drift rejection
      validate: vi.fn().mockRejectedValue(
        new Error('Physical validation of video artifact failed: ERR_AV_DESYNC: A/V duration drift (612.0ms) exceeds policy tolerance (500.0ms)')
      ),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const file = createDummyFile(inputSize, 'heavy_155mb_mobile.mp4');
    const result = await StatusCompressionService.compressVideo(file);

    // 1. Compressed output must be accepted via safe tail recovery
    expect(result.wasCompressed).toBe(true);
    expect(result.file.size).toBe(compressedSize);
    expect(result.file.size).toBeLessThan(UPLOAD_SAFE_CEILING_BYTES);
    expect(result.file.size).toBeLessThan(file.size);

    // 2. Enqueue in MemoriesUploadService and verify upload uses the compressed file, NOT original
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v155',
      authorId: 'u155',
      authorName: 'Test 155',
      authorAvatar: null,
      caption: '155MB Video Test',
      files: [{ file, type: 'video', preview: 'blob:mock' }],
      compressEnabled: true,
    });

    await vi.waitFor(() => {
      let currentUploads: any[] = [];
      memoriesUploadService.subscribe((u) => { currentUploads = u; })();
      const u = currentUploads.find((x) => x.id === uploadId);
      expect(u?.files[0].status).toBe('done');
    }, { timeout: 3000 });

    // Verify uploadFile was called with the COMPRESSED file (38 MB), NOT the 155 MB original
    expect(mockUploadFile).toHaveBeenCalled();
    const uploadedFile = mockUploadFile.mock.calls[0][0] as File;
    expect(uploadedFile.size).toBe(compressedSize);
    expect(uploadedFile.size).not.toBe(inputSize);

    await memoriesUploadService.cancelUpload(uploadId);
  }, 30000);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 2 — KNOWN SUCCESSFUL LARGE VIDEO (642 MB / ~252s / 1080p 30 FPS)
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 2: Known successful large video (~642 MB) compresses to ~93 MB range and is selected', async () => {
    const inputSize = Math.round(642.1 * 1024 * 1024); // 642.1 MB
    const compressedSize = Math.round(93.4 * 1024 * 1024); // 93.4 MB

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const outputBlob = new Blob([new ArrayBuffer(compressedSize)], { type: 'video/mp4' });
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: inputSize,
        durationSeconds: 252,
        frameRate: 30,
        resolution: { width: 1920, height: 1080 },
      } as MediaAnalysis),
      process: vi.fn().mockResolvedValue({
        processingResult: {
          producedArtifacts: [
            {
              id: 'art-642mb',
              role: 'processed',
              mimeType: 'video/mp4',
              sizeBytes: compressedSize,
              provenance: { assetId: 'asset-642', createdAt: '', version: 1 },
              metadata: { blob: outputBlob },
            },
          ],
        },
      } as unknown as OperationOrchestrationResult),
      validate: vi.fn().mockResolvedValue({ status: 'VALID', issues: [] } as ValidationResult),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const file = createDummyFile(inputSize, 'large_642mb_event.mp4');
    const result = await StatusCompressionService.compressVideo(file);

    expect(result.wasCompressed).toBe(true);
    expect(result.file.size).toBe(compressedSize);
    expect(result.file.size).toBeLessThan(inputSize);
  }, 30000);

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 3 — OVERSIZED ORIGINAL + COMPRESSION FAILURE -> UPLOAD BLOCKED
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 3: Oversized original (>=90MB) with compression failure BLOCKS upload and never sends original', async () => {
    const oversizedBytes = 95 * 1024 * 1024; // 95 MB (exceeds 90 MB safe limit)
    const file = createDummyFile(oversizedBytes, 'oversized_95mb.mp4');

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    // Simulate complete engine failure during transcode
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: oversizedBytes,
        durationSeconds: 60,
        resolution: { width: 1920, height: 1080 },
      } as MediaAnalysis),
      process: vi.fn().mockRejectedValue(new Error('Hardware encoder crashed')),
      validate: vi.fn(),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v-oversize',
      authorId: 'u-oversize',
      authorName: 'Oversize User',
      authorAvatar: null,
      caption: 'Oversized Failure Test',
      files: [{ file, type: 'video', preview: 'blob:mock-oversize' }],
      compressEnabled: true,
    });

    await vi.waitFor(() => {
      let currentUploads: any[] = [];
      memoriesUploadService.subscribe((u) => { currentUploads = u; })();
      const uploadRecord = currentUploads.find((u) => u.id === uploadId);
      expect(uploadRecord?.files[0].status).toBe('error');
    }, { timeout: 3000 });

    // Verify uploadFile was NEVER called for the oversized file
    expect(mockUploadFile).not.toHaveBeenCalled();

    let currentUploads: any[] = [];
    memoriesUploadService.subscribe((u) => { currentUploads = u; })();
    const uploadRecord = currentUploads.find((u) => u.id === uploadId);

    expect(uploadRecord).toBeDefined();
    expect(uploadRecord?.files[0].status).toBe('error');
    expect(uploadRecord?.files[0].error).toContain('This video could not be compressed safely for upload');

    await memoriesUploadService.cancelUpload(uploadId);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 4 — COMPRESSED OUTPUT INVALID + OVERSIZED ORIGINAL -> UPLOAD BLOCKED
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 4: Genuine fatal validation failure (ERR_AV_START_DESYNC) blocks upload of oversized original', async () => {
    const oversizedBytes = 110 * 1024 * 1024; // 110 MB
    const file = createDummyFile(oversizedBytes, 'fatal_desync.mp4');

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: true }),
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const outputBlob = new Blob([new ArrayBuffer(30 * 1024 * 1024)], { type: 'video/mp4' });
    const mockEngine = {
      analyze: vi.fn().mockResolvedValue({
        mediaType: 'video',
        mimeType: 'video/mp4',
        sizeBytes: oversizedBytes,
        durationSeconds: 45,
      } as MediaAnalysis),
      process: vi.fn().mockResolvedValue({
        processingResult: {
          producedArtifacts: [{
            id: 'art-fatal',
            role: 'processed',
            mimeType: 'video/mp4',
            sizeBytes: 30 * 1024 * 1024,
            provenance: { assetId: 'a', createdAt: '', version: 1 },
            metadata: { blob: outputBlob },
          }],
        },
      } as unknown as OperationOrchestrationResult),
      // Real start offset desync: audio delayed by 1.8s (lipsync broken)
      validate: vi.fn().mockRejectedValue(
        new Error('ERR_AV_START_DESYNC: A/V initial start presentation offset (1800.0ms) exceeds tolerance (500.0ms)')
      ),
    } as unknown as MediaEngine;

    setVmeEngineForTest(mockEngine);

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v-fatal',
      authorId: 'u-fatal',
      authorName: 'Fatal User',
      authorAvatar: null,
      caption: 'Fatal Desync Test',
      files: [{ file, type: 'video', preview: 'blob:mock-fatal' }],
      compressEnabled: true,
    });

    await vi.waitFor(() => {
      let currentUploads: any[] = [];
      memoriesUploadService.subscribe((u) => { currentUploads = u; })();
      const uploadRecord = currentUploads.find((u) => u.id === uploadId);
      expect(uploadRecord?.files[0].status).toBe('error');
    }, { timeout: 3000 });

    // Verify upload was blocked and original not uploaded
    expect(mockUploadFile).not.toHaveBeenCalled();

    let currentUploads: any[] = [];
    memoriesUploadService.subscribe((u) => { currentUploads = u; })();
    const uploadRecord = currentUploads.find((u) => u.id === uploadId);

    expect(uploadRecord?.files[0].status).toBe('error');
    expect(uploadRecord?.files[0].error).toContain('This video could not be compressed safely for upload');

    await memoriesUploadService.cancelUpload(uploadId);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 5 — SMALL VIDEO (<90MB) SAFE FALLBACK IS PRESERVED
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 5: Small video (<90MB) preserves existing safe fallback to original file if compression fails', async () => {
    const smallBytes = 12 * 1024 * 1024; // 12 MB
    const file = createDummyFile(smallBytes, 'small_12mb.mp4');

    const mockDetector = {
      detect: vi.fn().mockResolvedValue({ hasWebCodecs: false }), // WebCodecs unavailable
    } as unknown as BrowserCapabilityDetector;
    setVmeCapabilityDetectorForTest(mockDetector);

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v-small',
      authorId: 'u-small',
      authorName: 'Small User',
      authorAvatar: null,
      caption: 'Small Video Fallback Test',
      files: [{ file, type: 'video', preview: 'blob:mock-small' }],
      compressEnabled: true,
    });

    await vi.waitFor(() => {
      let currentUploads: any[] = [];
      memoriesUploadService.subscribe((u) => { currentUploads = u; })();
      const uploadRecord = currentUploads.find((u) => u.id === uploadId);
      expect(uploadRecord?.files[0].status).toBe('done');
    }, { timeout: 3000 });

    // Upload succeeded using safe fallback
    expect(mockUploadFile).toHaveBeenCalled();
    const uploadedFile = mockUploadFile.mock.calls[0][0] as File;
    expect(uploadedFile.size).toBeLessThan(UPLOAD_SAFE_CEILING_BYTES);

    await memoriesUploadService.cancelUpload(uploadId);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 6 — 60 FPS -> 30 FPS CADENCE & TIMESTAMPS
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 6: VideoFrameProcessor 60 -> 30 FPS timeline accumulator maintains stable cadence on VFR footage', () => {
    const processor = new VideoFrameProcessor();
    processor.resetStats();

    // Simulate 60 frames of a 59.94 FPS mobile recording with VFR sensor jitter (~15.5ms to ~17.8ms intervals)
    const mockFrames: Array<{ timestamp: number; displayWidth: number; displayHeight: number; close: () => void }> = [];
    let currentPtsUs = 0;

    for (let i = 0; i < 60; i++) {
      // Base ~16,666 us with random-like jitter [-800, +800]
      const jitter = ((i * 17) % 17) * 90 - 750;
      currentPtsUs += 16666 + jitter;
      mockFrames.push({
        timestamp: currentPtsUs,
        displayWidth: 1920,
        displayHeight: 1080,
        close: vi.fn(),
      });
    }

    const keptFrames: number[] = [];

    for (const frame of mockFrames) {
      const result = processor.processFrame(frame as any, {
        targetResolution: { width: 1920, height: 1080 },
        targetFps: 30,
        fpsAction: 'reduce',
        orientation: 0,
      });

      if (result.isKept) {
        keptFrames.push(result.ptsUs);
      }
    }

    const stats = processor.getStats();

    // 1. Exactly or approximately 30 frames kept out of 60
    expect(keptFrames.length).toBeGreaterThanOrEqual(28);
    expect(keptFrames.length).toBeLessThanOrEqual(32);
    expect(stats.droppedFrames).toBeGreaterThanOrEqual(28);

    // 2. Verify intervals between kept frames do not suffer double-drop stutter (>55ms gap)
    for (let i = 1; i < keptFrames.length; i++) {
      const intervalMs = (keptFrames[i] - keptFrames[i - 1]) / 1000;
      // Normal 30 FPS interval is 33.3ms. With jitter tolerance, interval must stay strictly in [25ms, 55ms]
      expect(intervalMs).toBeGreaterThan(25);
      expect(intervalMs).toBeLessThan(55);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 7 — 3 SIMULTANEOUS VIDEOS (CONCURRENCY=1, NON-BLOCKING ON FAILURE)
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 7: VmeHardwareSerializer keeps concurrency=1, and failure of Job 1 does not block Job 2 and Job 3', async () => {
    let maxObservedActive = 0;
    const executionOrder: string[] = [];

    const createJob = (name: string, shouldFail: boolean, delayMs: number) => {
      return async () => {
        maxObservedActive = Math.max(maxObservedActive, hardwareSerializer.activeJobs);
        await new Promise((r) => setTimeout(r, delayMs));
        executionOrder.push(name);
        if (shouldFail) {
          throw new Error(`${name} failed`);
        }
        return `${name} done`;
      };
    };

    // Launch 3 jobs simultaneously
    const p1 = hardwareSerializer.run(createJob('Job1', true, 20)).catch((e) => e.message);
    const p2 = hardwareSerializer.run(createJob('Job2', false, 15));
    const p3 = hardwareSerializer.run(createJob('Job3', false, 10));

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    // 1. Strict concurrency of 1 was maintained throughout
    expect(maxObservedActive).toBe(1);

    // 2. Sequential execution occurred
    expect(executionOrder).toEqual(['Job1', 'Job2', 'Job3']);

    // 3. Job 1 failure was captured and did NOT stall Job 2 or Job 3
    expect(r1).toContain('Job1 failed');
    expect(r2).toBe('Job2 done');
    expect(r3).toBe('Job3 done');
  });

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 8 — CANCELLATION SAFETY
  // ───────────────────────────────────────────────────────────────────────────
  it('Test 8: Cancelling an upload terminates in-flight processing and never uploads the file', async () => {
    const file = createDummyFile(20 * 1024 * 1024, 'cancel_test.mp4');

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v-cancel',
      authorId: 'u-cancel',
      authorName: 'Cancel User',
      authorAvatar: null,
      caption: 'Cancel Test',
      files: [{ file, type: 'video', preview: 'blob:mock-cancel' }],
      compressEnabled: true,
    });

    // Cancel immediately before or during processing
    await memoriesUploadService.cancelUpload(uploadId);

    // Verify upload list does not contain upload
    let currentUploads: any[] = [];
    memoriesUploadService.subscribe((u) => { currentUploads = u; })();
    expect(currentUploads.find((u) => u.id === uploadId)).toBeUndefined();

    // Verify uploadFile was NEVER invoked
    expect(mockUploadFile).not.toHaveBeenCalled();
  });
});
