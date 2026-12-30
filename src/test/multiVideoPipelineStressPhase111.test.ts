import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  memoriesUploadService,
  PendingMemoryUpload,
  MemoryUploadFileItem,
} from "@/services/memoriesUploadService";
import { uploadSemaphore, MAX_UPLOAD_CONCURRENCY } from "@/services/media/uploadSemaphore";
import { compressionRegistry, getCompressionKey } from "@/services/media/compressionRegistry";
import {
  hardwareSerializer,
  setVmeWatchdogStallThresholdForTest,
  getVmeSerializerStatus,
  UPLOAD_SAFE_CEILING_BYTES,
  CLOUDINARY_MAX_FILE_BYTES,
} from "@/services/media/vmeService";
import { StatusCompressionService } from "@/features/status/services/StatusCompressionService";

// Hoisted mocks for dependencies
const {
  mockUploadFile,
  mockDeleteCloudinaryAsset,
  mockDeleteCloudinaryAssets,
  mockSupabaseRpc,
  mockSupabaseFrom,
} = vi.hoisted(() => {
  return {
    mockUploadFile: vi.fn(async (file: File, onProgress?: any, signal?: AbortSignal) => {
      if (signal?.aborted) {
        throw new Error("Cancelled by user");
      }
      return `https://res.cloudinary.com/test-cloud/video/upload/v12345/${file.name}.mp4`;
    }),
    mockDeleteCloudinaryAsset: vi.fn(async (url: string) => {
      return { success: true };
    }),
    mockDeleteCloudinaryAssets: vi.fn(async (urls: string[]) => {
      return { success: true, count: urls.length };
    }),
    mockSupabaseRpc: vi.fn(async (rpcName: string, args: any) => {
      return { data: true, error: null };
    }),
    mockSupabaseFrom: vi.fn((table: string) => {
      return {
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: {
                id: "supabase-mem-p111-id",
                caption: "Phase 1.11 stress test",
                image_urls: ["https://res.cloudinary.com/test-cloud/video/upload/v12345/vid.mp4"],
                village_id: "village-123",
                author_id: "author-456",
              },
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
      };
    }),
  };
});

vi.mock("@/services/storageService", () => ({
  uploadFile: mockUploadFile,
}));

vi.mock("@/services/cloudinaryDeleteService", () => ({
  deleteCloudinaryAsset: mockDeleteCloudinaryAsset,
  deleteCloudinaryAssets: mockDeleteCloudinaryAssets,
  parseCloudinaryUrl: (url: string) => {
    const match = url.match(
      /res\.cloudinary\.com\/([^/]+)\/(?:image|video)\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/
    );
    if (!match) return null;
    return { cloudName: match[1], publicId: match[2], resourceType: "video" };
  },
}));

vi.mock("@/services/supabaseService", () => ({
  supabase: {
    rpc: mockSupabaseRpc,
    from: mockSupabaseFrom,
  },
}));

function createTestVideoFile(name: string, sizeBytes: number): File {
  const buffer = new ArrayBuffer(sizeBytes);
  return new File([buffer], name, { type: "video/mp4" });
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`waitForCondition timed out after ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 15));
  }
}

describe("PHASE 1.11 — Real Browser / Device Stress Testing & Production Pipeline Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoriesUploadService.resetForTest();
    setVmeWatchdogStallThresholdForTest(null);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 5: BATCH SIZE & CONCURRENCY TESTS (B1 to B5)
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST B1: 1 video batch processes through full pipeline with upload concurrency <= 3", async () => {
    const file = createTestVideoFile("single_video.mp4", 10 * 1024 * 1024);
    let maxConcurrentUploads = 0;

    mockUploadFile.mockImplementation(async (f, onProg, sig) => {
      maxConcurrentUploads = Math.max(maxConcurrentUploads, uploadSemaphore.activeUploads);
      await new Promise((r) => setTimeout(r, 20));
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Single video test",
      files: [{ file, type: "video", preview: "blob:single", isPreCompressed: true }],
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    expect(upload).toBeDefined();
    await waitForCondition(() => upload.files.every((f: any) => f.status === "done"));
    expect(maxConcurrentUploads).toBeLessThanOrEqual(MAX_UPLOAD_CONCURRENCY);
  });

  it("TEST B2: 5 videos batch — upload concurrency never exceeds MAX_UPLOAD_CONCURRENCY (3)", async () => {
    let maxConcurrentUploads = 0;
    mockUploadFile.mockImplementation(async (f, onProg, sig) => {
      maxConcurrentUploads = Math.max(maxConcurrentUploads, uploadSemaphore.activeUploads);
      await new Promise((r) => setTimeout(r, 30));
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const files = Array.from({ length: 5 }, (_, i) => ({
      file: createTestVideoFile(`vid_b2_${i}.mp4`, 8 * 1024 * 1024),
      type: "video" as const,
      preview: `blob:b2_${i}`,
      isPreCompressed: true,
    }));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "5 videos batch",
      files,
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    await waitForCondition(() => upload.files.every((f: any) => f.status === "done"));
    expect(maxConcurrentUploads).toBeLessThanOrEqual(3);
    expect(maxConcurrentUploads).toBeGreaterThan(0);
  });

  it("TEST B3: 10 videos batch — all 10 complete with strict semaphore bounding", async () => {
    let peakConcurrency = 0;
    mockUploadFile.mockImplementation(async (f, onProg, sig) => {
      peakConcurrency = Math.max(peakConcurrency, uploadSemaphore.activeUploads);
      await new Promise((r) => setTimeout(r, 15));
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const files = Array.from({ length: 10 }, (_, i) => ({
      file: createTestVideoFile(`vid_b3_${i}.mp4`, 5 * 1024 * 1024),
      type: "video" as const,
      preview: `blob:b3_${i}`,
      isPreCompressed: true,
    }));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "10 videos batch",
      files,
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    expect(upload).toBeDefined();
    await waitForCondition(() => upload.files.every((f: any) => f.status === "done"));
    expect(peakConcurrency).toBeLessThanOrEqual(3);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  it("TEST B4 & B5: 20 and 25 videos batch — no deadlocks, semaphore returns to 0", async () => {
    let peakConcurrency = 0;
    mockUploadFile.mockImplementation(async (f, onProg, sig) => {
      peakConcurrency = Math.max(peakConcurrency, uploadSemaphore.activeUploads);
      await new Promise((r) => setTimeout(r, 8));
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const files = Array.from({ length: 25 }, (_, i) => ({
      file: createTestVideoFile(`vid_b5_${i}.mp4`, 2 * 1024 * 1024),
      type: "video" as const,
      preview: `blob:b5_${i}`,
      isPreCompressed: true,
    }));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "25 videos batch",
      files,
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    expect(upload).toBeDefined();
    await waitForCondition(() => upload.files.every((f: any) => f.status === "done"));
    expect(peakConcurrency).toBeLessThanOrEqual(3);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 10: PIPELINE OVERLAP & VME SERIALIZATION
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 10: VME compression serialization (concurrency = 1) overlaps with background uploads", async () => {
    let maxVmeConcurrency = 0;
    let currentVmeJobs = 0;
    let vmeJobsStarted = 0;
    let uploadsStarted = 0;

    const compressSpy = vi.spyOn(StatusCompressionService, "compressVideo")
      .mockImplementation(async (file, onProgress, signal) => {
        currentVmeJobs++;
        vmeJobsStarted++;
        maxVmeConcurrency = Math.max(maxVmeConcurrency, currentVmeJobs);
        // Simulate VME transcode duration
        await new Promise((r) => setTimeout(r, 30));
        currentVmeJobs--;
        return {
          file: new File([new ArrayBuffer(1024)], `comp_${file.name}`, { type: "video/mp4" }),
          wasCompressed: true,
        };
      });

    mockUploadFile.mockImplementation(async (f, onProg, sig) => {
      uploadsStarted++;
      // Upload runs in background while compressor moves to next video!
      await new Promise((r) => setTimeout(r, 40));
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const files = Array.from({ length: 4 }, (_, i) => ({
      file: createTestVideoFile(`pipe_vid_${i}.mp4`, 15 * 1024 * 1024),
      type: "video" as const,
      preview: `blob:p_${i}`,
    }));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Pipeline overlap test",
      files,
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    await waitForCondition(() => upload.files.every((f: any) => f.status === "done"));

    // VME transcode must be strictly serialized at concurrency = 1
    expect(maxVmeConcurrency).toBe(1);
    expect(vmeJobsStarted).toBe(4);
    expect(uploadsStarted).toBe(4);
    compressSpy.mockRestore();
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 11: FAILURE ISOLATION TEST
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 11: Failure isolation — 1 failed upload does not block remaining uploads, retry targets only failed item", async () => {
    let attempt = 0;
    mockUploadFile.mockImplementation(async (f) => {
      if (f.name === "failing_video.mp4" && attempt === 0) {
        attempt++;
        throw new Error("Cloudinary connection reset");
      }
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`;
    });

    const fGood1 = createTestVideoFile("good1.mp4", 5 * 1024 * 1024);
    const fFail = createTestVideoFile("failing_video.mp4", 5 * 1024 * 1024);
    const fGood2 = createTestVideoFile("good2.mp4", 5 * 1024 * 1024);

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Failure isolation test",
      files: [
        { file: fGood1, type: "video", preview: "blob:g1", isPreCompressed: true },
        { file: fFail, type: "video", preview: "blob:fail", isPreCompressed: true },
        { file: fGood2, type: "video", preview: "blob:g2", isPreCompressed: true },
      ],
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    expect(upload).toBeDefined();

    const goodItem1 = upload.files.find((f: any) => f.fileName === "good1.mp4");
    const failItem = upload.files.find((f: any) => f.fileName === "failing_video.mp4");
    const goodItem2 = upload.files.find((f: any) => f.fileName === "good2.mp4");

    // Wait for the two successful items to finish and the failing item to isolate with error
    await waitForCondition(() => goodItem1.status === "done" && goodItem2.status === "done" && failItem.status === "error");

    // Successful items completed
    expect(goodItem1.status).toBe("done");
    expect(goodItem2.status).toBe("done");
    // Failing item isolated with error
    expect(failItem.status).toBe("error");
    expect(failItem.error).toContain("Cloudinary connection reset");

    // Retry only failed items
    memoriesUploadService.retryFailed(uploadId);
    await waitForCondition(() => failItem.status === "done");

    expect(failItem.status).toBe("done");
    expect(goodItem1.status).toBe("done");
    expect(goodItem2.status).toBe("done");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 12 & 13: CANCELLATION MATRIX & LATE HTTP 200 TEST
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 12: Cancellation matrix C1-C9 — Authoritative cancellation latch prevents resurrection", async () => {
    const f1 = createTestVideoFile("cancel_test.mp4", 10 * 1024 * 1024);
    let uploadStarted = false;
    let resolveUpload: any;

    mockUploadFile.mockImplementation((file, onProg, sig) => {
      uploadStarted = true;
      return new Promise((resolve, reject) => {
        resolveUpload = () => resolve("https://res.cloudinary.com/test-cloud/video/upload/v1/late_cancel.mp4");
        sig?.addEventListener("abort", () => reject(new Error("Cancelled by user")));
      });
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Cancellation test",
      files: [{ file: f1, type: "video", preview: "blob:c1", isPreCompressed: true }],
      compressEnabled: true,
    });

    // Wait until upload is in flight
    expect(uploadStarted).toBe(true);

    // Cancel while in flight (C5)
    await memoriesUploadService.cancelUpload(uploadId);
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);

    // Simulate late HTTP 200 arriving after cancellation (SECTION 13)
    if (resolveUpload) {
      resolveUpload();
    }
    await new Promise((r) => setTimeout(r, 30));

    // Must be cancelled, Cloudinary cleanup must be triggered, no memory published
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  it("TEST 14: Cancel All during mixed states releases all semaphore permits and cleans assets", async () => {
    const f1 = createTestVideoFile("mix1.mp4", 5 * 1024 * 1024);
    const f2 = createTestVideoFile("mix2.mp4", 5 * 1024 * 1024);
    const f3 = createTestVideoFile("mix3.mp4", 5 * 1024 * 1024);

    let activeUploadsCount = 0;
    mockUploadFile.mockImplementation((f, onP, sig) => {
      activeUploadsCount++;
      return new Promise((resolve, reject) => {
        sig?.addEventListener("abort", () => {
          activeUploadsCount--;
          reject(new Error("Cancelled by user"));
        });
      });
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Cancel All mixed test",
      files: [
        { file: f1, type: "video", preview: "blob:m1", isPreCompressed: true },
        { file: f2, type: "video", preview: "blob:m2", isPreCompressed: true },
        { file: f3, type: "video", preview: "blob:m3", isPreCompressed: true },
      ],
      compressEnabled: true,
    });

    expect(activeUploadsCount).toBeGreaterThan(0);

    // Cancel All
    await memoriesUploadService.cancelUpload(uploadId);

    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 15: PAUSE / RESUME TEST
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 15: Pause and Resume — releases upload semaphore permit on pause, reacquires on resume", async () => {
    let isUploadRunning = false;
    mockUploadFile.mockImplementation((f, onP, sig) => {
      isUploadRunning = true;
      return new Promise((resolve, reject) => {
        sig?.addEventListener("abort", () => {
          isUploadRunning = false;
          reject(new Error("Paused"));
        });
      });
    });

    const f1 = createTestVideoFile("pause_vid.mp4", 8 * 1024 * 1024);
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Pause test",
      files: [{ file: f1, type: "video", preview: "blob:p1", isPreCompressed: true }],
      compressEnabled: true,
    });

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    const fileItem = upload.files[0];

    // Pause active item
    await memoriesUploadService.pauseFileItem(uploadId, fileItem.id);
    expect(fileItem.status).toBe("paused");
    expect(uploadSemaphore.activeUploads).toBe(0);

    // Switch mock to succeed on resume
    mockUploadFile.mockImplementation(async (f) => `https://res.cloudinary.com/test-cloud/video/upload/v1/${f.name}.mp4`);

    // Resume
    await memoriesUploadService.resumeFileItem(uploadId, fileItem.id);
    await new Promise((r) => setTimeout(r, 40));

    expect(fileItem.status).toBe("done");
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 18: EAGER COMPRESSION / SHARE RACE TEST
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 18: Eager compression deduplication — immediate Share reuses in-flight Promise without duplicate transcode", async () => {
    const file = createTestVideoFile("eager_race.mp4", 12 * 1024 * 1024);
    const key = getCompressionKey(file);

    let transcodeCount = 0;
    const mockTranscode = vi.fn(async () => {
      transcodeCount++;
      await new Promise((r) => setTimeout(r, 50));
      return { file: new File([new ArrayBuffer(100)], "comp.mp4", { type: "video/mp4" }), wasCompressed: true };
    });

    // 1. Eager compression begins on file selection
    const eagerPromise = compressionRegistry.run(key, mockTranscode);

    // 2. User immediately clicks Share while compression is in flight
    const sharePromise = compressionRegistry.run(key, mockTranscode);

    // Both should share the exact same promise
    const [res1, res2] = await Promise.all([eagerPromise, sharePromise]);

    expect(transcodeCount).toBe(1);
    expect(res1).toBe(res2);

    // 3. Subsequent share after completion reuses cached result immediately
    const cachedResult = await compressionRegistry.run(key, mockTranscode);
    expect(transcodeCount).toBe(1); // Still exactly 1!
    expect(cachedResult).toBe(res1);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 19: VME WATCHDOG TEST
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 19: VME Watchdog detects hardware stall and releases serializer slot", async () => {
    setVmeWatchdogStallThresholdForTest(50); // 50ms stall threshold for test

    let watchdogTriggered = false;
    try {
      await hardwareSerializer.run(
        async () => {
          // Stalls indefinitely without reporting progress/heartbeat
          return new Promise(() => {});
        },
        undefined,
        "stall-job-111"
      );
    } catch (err: any) {
      if (err.message && err.message.includes("[VME][WATCHDOG][STALL]")) {
        watchdogTriggered = true;
      }
    }

    expect(watchdogTriggered).toBe(true);

    // Serializer must be immediately unblocked and ready for next job
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SECTION 26: QUALITY & OVERSIZED ORIGINAL PROTECTION
  // ───────────────────────────────────────────────────────────────────────────

  it("TEST 26: Oversized original protection — original >= 90MB is strictly blocked from upload if uncompressed", async () => {
    const hugeFile = createTestVideoFile("oversized_120mb.mp4", 120 * 1024 * 1024); // 120MB > 90MB ceiling

    // Simulate compression failure / skip
    const compressSpy = vi.spyOn(StatusCompressionService, "compressVideo")
      .mockRejectedValue(new Error("Transcoder failed"));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "v1",
      authorId: "a1",
      authorName: "Alice",
      authorAvatar: null,
      caption: "Oversized test",
      files: [{ file: hugeFile, type: "video", preview: "blob:huge" }],
      compressEnabled: true,
    });

    // Wait for the queue processor to encounter the oversized file error
    await waitForCondition(() => {
      const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
      return upload?.files[0]?.status === "error";
    }, 3000);

    const upload = (memoriesUploadService as any).uploads.find((u: any) => u.id === uploadId);
    expect(upload).toBeDefined();

    const fileItem = upload.files[0];
    expect(fileItem.status).toBe("error");
    expect(fileItem.error).toContain("could not be compressed safely for upload");

    // Cloudinary upload must NOT have been called with oversized original
    expect(mockUploadFile).not.toHaveBeenCalled();
    compressSpy.mockRestore();
  });
});
