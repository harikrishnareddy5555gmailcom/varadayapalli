import { describe, it, expect, vi, beforeEach } from 'vitest';
import { memoriesUploadService, PendingMemoryUpload } from '@/services/memoriesUploadService';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { uploadSemaphore, MAX_UPLOAD_CONCURRENCY } from '@/services/media/uploadSemaphore';
import { compressionRegistry, getCompressionKey } from '@/services/media/compressionRegistry';
import {
  hardwareSerializer,
  setVmeWatchdogStallThresholdForTest,
  getVmeSerializerStatus,
} from '@/services/media/vmeService';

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
                id: 'supabase-mem-p19-id',
                caption: 'p19 test',
                image_urls: ['https://res.cloudinary.com/test-cloud/video/upload/v12345/vid.mp4'],
                village_id: 'village-123',
                author_id: 'author-456',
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

vi.mock('@/services/storageService', () => ({
  uploadFile: mockUploadFile,
}));

vi.mock('@/services/cloudinaryDeleteService', () => ({
  deleteCloudinaryAsset: mockDeleteCloudinaryAsset,
  deleteCloudinaryAssets: mockDeleteCloudinaryAssets,
  parseCloudinaryUrl: (url: string) => {
    const match = url.match(/res\.cloudinary\.com\/([^/]+)\/(?:image|video)\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/);
    if (!match) return null;
    return { cloudName: match[1], publicId: match[2], resourceType: 'video' };
  },
}));

vi.mock('@/services/supabaseService', () => ({
  supabase: {
    rpc: mockSupabaseRpc,
    from: mockSupabaseFrom,
  },
}));

describe('Phase 1.9 — Multi-Video Queue Reliability, Upload Concurrency & Compression Deduplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoriesUploadService.resetForTest();
    setVmeWatchdogStallThresholdForTest(null);
  });

  // TEST 1: Upload semaphore never exceeds 3 concurrent uploads
  it('TEST 1: Upload semaphore never exceeds 3 concurrent uploads', async () => {
    let activeUploadCount = 0;
    let maxObservedUploads = 0;

    mockUploadFile.mockImplementation(async (file, onProgress, signal) => {
      activeUploadCount++;
      maxObservedUploads = Math.max(maxObservedUploads, activeUploadCount);
      // Simulate network duration
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 60);
        signal?.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new Error('Cancelled by user'));
        });
      });
      activeUploadCount--;
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    // Enqueue 8 video files
    const files = Array.from({ length: 8 }, (_, i) => ({
      file: new File([`video payload ${i}`], `concurrent_video_${i}.mp4`, { type: 'video/mp4' }),
      type: 'video' as const,
      preview: `blob:v${i}`,
    }));

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Concurrency test',
      files,
      compressEnabled: false,
    });

    // Wait for all uploads to complete
    await new Promise((r) => setTimeout(r, 650));

    expect(maxObservedUploads).toBeLessThanOrEqual(MAX_UPLOAD_CONCURRENCY);
    expect(maxObservedUploads).toBe(MAX_UPLOAD_CONCURRENCY);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 2: Semaphore releases after successful upload
  it('TEST 2: Semaphore releases slot after successful upload', async () => {
    mockUploadFile.mockImplementationOnce(async (file) => {
      expect(uploadSemaphore.activeUploads).toBe(1);
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    const file = new File(['data'], 'release_test.mp4', { type: 'video/mp4' });
    await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Release test',
      files: [{ file, type: 'video', preview: 'blob:1' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 3: Semaphore releases after failed upload
  it('TEST 3: Semaphore releases slot after failed upload', async () => {
    mockUploadFile.mockRejectedValueOnce(new Error('Cloudinary 503 Service Unavailable'));

    const file = new File(['data'], 'fail_test.mp4', { type: 'video/mp4' });
    await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Fail release test',
      files: [{ file, type: 'video', preview: 'blob:1' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 4: Semaphore releases after cancellation
  it('TEST 4: Semaphore releases slot after cancellation', async () => {
    mockUploadFile.mockImplementationOnce(async (file, onProgress, signal) => {
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('Cancelled by user')));
      });
    });

    const file = new File(['data'], 'cancel_test.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Cancel test',
      files: [{ file, type: 'video', preview: 'blob:1' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 50));
    expect(uploadSemaphore.activeUploads).toBe(1);

    await memoriesUploadService.cancelUpload(uploadId);
    await new Promise((r) => setTimeout(r, 50));

    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 5: 10 uploads eventually process without deadlock
  it('TEST 5: 10 uploads eventually process without deadlock', async () => {
    let completedCount = 0;
    mockUploadFile.mockImplementation(async (file) => {
      await new Promise((r) => setTimeout(r, 30));
      completedCount++;
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    const files = Array.from({ length: 10 }, (_, i) => ({
      file: new File([`payload ${i}`], `batch10_${i}.mp4`, { type: 'video/mp4' }),
      type: 'video' as const,
      preview: `blob:v${i}`,
    }));

    await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: '10 uploads batch',
      files,
      compressEnabled: false,
    });

    // Allow time for all 10 to cycle through max concurrency 3
    await new Promise((r) => setTimeout(r, 600));

    expect(completedCount).toBe(10);
    expect(uploadSemaphore.activeUploads).toBe(0);
    expect(uploadSemaphore.queuedUploads).toBe(0);
  });

  // TEST 6: One upload failure does not block later uploads (Failure isolation)
  it('TEST 6: One upload failure does not block later uploads', async () => {
    const executedFiles: string[] = [];

    mockUploadFile.mockImplementation(async (file) => {
      executedFiles.push(file.name);
      if (file.name === 'video_2.mp4' || file.name === 'video_5.mp4') {
        throw new Error('Random simulated upload network drop');
      }
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    const files = [1, 2, 3, 4, 5, 6].map((num) => ({
      file: new File([`video ${num}`], `video_${num}.mp4`, { type: 'video/mp4' }),
      type: 'video' as const,
      preview: `blob:${num}`,
    }));

    await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Failure isolation test',
      files,
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 350));

    // Ensure all 6 files were attempted, failures did not starve subsequent files
    expect(executedFiles).toContain('video_1.mp4');
    expect(executedFiles).toContain('video_2.mp4');
    expect(executedFiles).toContain('video_3.mp4');
    expect(executedFiles).toContain('video_4.mp4');
    expect(executedFiles).toContain('video_5.mp4');
    expect(executedFiles).toContain('video_6.mp4');
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 7: Eager compression + Share does NOT cause duplicate VME compression
  it('TEST 7: Eager compression + Share does NOT cause duplicate VME compression', async () => {
    let compressionInvocationCount = 0;

    const file = new File(['dummy large video data'], 'eager_share.mp4', {
      type: 'video/mp4',
      lastModified: 1700000000000,
    });

    // Use compressionRegistry directly to test deduplication authority
    const runCompression = () =>
      compressionRegistry.run(file, async () => {
        compressionInvocationCount++;
        await new Promise((r) => setTimeout(r, 80));
        return {
          file: new File(['compressed data'], 'eager_share.mp4', { type: 'video/mp4' }),
          wasCompressed: true,
        };
      });

    // 1. Eager compression begins on file select
    const eagerPromise = runCompression();

    // 2. User immediately clicks Share while eager compression is running
    const sharePromise = runCompression();

    const [res1, res2] = await Promise.all([eagerPromise, sharePromise]);

    // Exactly one compression execution occurred!
    expect(compressionInvocationCount).toBe(1);
    expect(res1.file).toBe(res2.file);
  });

  // TEST 8: Share while eager compression is still running reuses the same Promise
  it('TEST 8: Share while eager compression is still running reuses the exact same Promise', async () => {
    const file = new File(['video bytes'], 'same_promise.mp4', {
      type: 'video/mp4',
      lastModified: 1700000000001,
    });

    let executionCount = 0;
    const task = () =>
      compressionRegistry.run(file, async () => {
        executionCount++;
        await new Promise((r) => setTimeout(r, 100));
        return {
          file: new File(['comp'], 'same_promise.mp4', { type: 'video/mp4' }),
          wasCompressed: true,
        };
      });

    const p1 = task();
    const p2 = task();

    // Verify both calls point to the same active in-flight task
    const [out1, out2] = await Promise.all([p1, p2]);
    expect(executionCount).toBe(1);
    expect(out1).toEqual(out2);
  });

  // TEST 9: Eager compression completed before Share is reused
  it('TEST 9: Eager compression completed before Share returns cached output in 0ms', async () => {
    let executionCount = 0;
    const file = new File(['video bytes pre'], 'pre_completed.mp4', {
      type: 'video/mp4',
      lastModified: 1700000000002,
    });

    // 1. Eager compression completes
    await compressionRegistry.run(file, async () => {
      executionCount++;
      return {
        file: new File(['compressed bytes'], 'pre_completed.mp4', { type: 'video/mp4' }),
        wasCompressed: true,
      };
    });

    expect(executionCount).toBe(1);

    // 2. Share runs later
    let progressFired = false;
    const result = await compressionRegistry.run(
      file,
      async () => {
        executionCount++;
        return { file, wasCompressed: false };
      },
      {
        onProgress: (pct) => {
          if (pct === 100) progressFired = true;
        },
      }
    );

    // Should NOT execute again; completed cache returned output
    expect(executionCount).toBe(1);
    expect(result.wasCompressed).toBe(true);
    expect(progressFired).toBe(true);
  });

  // TEST 10: Cancelled eager compression cannot later enqueue/upload
  it('TEST 10: Cancelled eager compression cannot later enqueue or upload', async () => {
    const file = new File(['bytes'], 'cancel_eager.mp4', {
      type: 'video/mp4',
      lastModified: 1700000000003,
    });

    const eagerController = new AbortController();
    const eagerPromise = compressionRegistry.run(
      file,
      async (progress, signal) => {
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Cancelled by user')));
        });
      },
      { signal: eagerController.signal }
    );

    // User removes or cancels file before completion
    eagerController.abort();

    await expect(eagerPromise).rejects.toThrow('Cancelled by user');

    // Key must be removed from in-flight registry
    const key = getCompressionKey(file, 'standard');
    expect(compressionRegistry.hasInFlight(key)).toBe(false);
  });

  // TEST 11: Hung VME task is detected and released by watchdog
  it('TEST 11: Hung VME task is detected and released by watchdog', async () => {
    setVmeWatchdogStallThresholdForTest(60); // 60ms threshold for test

    let watchdogErrorReceived = false;

    // Simulate hung VME job that never resolves or progresses
    const hungPromise = hardwareSerializer.run(async () => {
      return new Promise(() => {
        // never resolves, never rejects, zero progress
      });
    }, undefined, 'hung-job-1');

    try {
      await hungPromise;
    } catch (err: any) {
      if (err.message.includes('[VME][WATCHDOG][STALL]')) {
        watchdogErrorReceived = true;
      }
    }

    expect(watchdogErrorReceived).toBe(true);
    // Serializer slot must be decremented back to 0
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 12: Hung VME task does not block next queued video
  it('TEST 12: Hung VME task does not block next queued video', async () => {
    setVmeWatchdogStallThresholdForTest(60); // 60ms stall threshold

    // Task 1 hangs
    const task1 = hardwareSerializer.run(async () => {
      return new Promise(() => {});
    }, undefined, 'hung-video-1');

    // Task 2 is waiting in serializer queue
    let task2Completed = false;
    const task2 = hardwareSerializer.run(async () => {
      task2Completed = true;
      return 'video-2-success';
    }, undefined, 'video-2');

    // Task 1 should abort via watchdog and Task 2 should complete
    await expect(task1).rejects.toThrow('[VME][WATCHDOG][STALL]');
    const result2 = await task2;

    expect(task2Completed).toBe(true);
    expect(result2).toBe('video-2-success');
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 13: Long-running but continuously progressing VME task is NOT killed
  it('TEST 13: Long-running but continuously progressing VME task is NOT killed by watchdog', async () => {
    setVmeWatchdogStallThresholdForTest(100); // 100ms stall threshold

    // Task takes 250ms total (> 100ms threshold), but sends activity every 30ms (< 100ms)
    const longRunningTask = hardwareSerializer.run(async (recordActivity) => {
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 35));
        recordActivity(); // heartbeat!
      }
      return 'completed-long-job';
    }, undefined, 'long-video');

    const result = await longRunningTask;
    expect(result).toBe('completed-long-job');
  });

  // TEST 14: Cancellation releases VME serializer slot
  it('TEST 14: Cancellation releases VME serializer slot immediately', async () => {
    const controller = new AbortController();

    const task = hardwareSerializer.run(async () => {
      return new Promise((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(new Error('Cancelled by user')));
      });
    }, controller.signal);

    expect(hardwareSerializer.activeJobs).toBe(1);

    controller.abort();

    await expect(task).rejects.toThrow('Cancelled by user');
    await new Promise((r) => setTimeout(r, 60));
    expect(hardwareSerializer.activeJobs).toBe(0);
  });

  // TEST 15: Offline pause releases upload semaphore slot
  it('TEST 15: Pausing a file releases upload semaphore slot', async () => {
    mockUploadFile.mockImplementationOnce(async (file, onProgress, signal) => {
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('Cancelled by user')));
      });
    });

    const file = new File(['payload'], 'pause_sem.mp4', { type: 'video/mp4' });
    let currentUploads: PendingMemoryUpload[] = [];
    memoriesUploadService.subscribe((u) => {
      currentUploads = u;
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Pause slot test',
      files: [{ file, type: 'video', preview: 'blob:p' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 50));
    expect(uploadSemaphore.activeUploads).toBe(1);

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    const fileId = targetUpload!.files[0].id;

    // Pause file
    await memoriesUploadService.pauseFileItem(uploadId, fileId);

    expect(targetUpload!.files[0].status).toBe('paused');
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 16: Online recovery reacquires semaphore correctly
  it('TEST 16: Resuming a paused file reacquires upload semaphore slot and finishes', async () => {
    let hasPaused = false;
    mockUploadFile.mockImplementation(async (file, onProgress, signal) => {
      if (!hasPaused) {
        return new Promise((_, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('Cancelled by user')));
        });
      }
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    const file = new File(['payload'], 'resume_sem.mp4', { type: 'video/mp4' });
    let currentUploads: PendingMemoryUpload[] = [];
    memoriesUploadService.subscribe((u) => {
      currentUploads = u;
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Resume slot test',
      files: [{ file, type: 'video', preview: 'blob:r' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 50));
    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    const fileId = targetUpload!.files[0].id;

    // Pause file
    await memoriesUploadService.pauseFileItem(uploadId, fileId);
    expect(uploadSemaphore.activeUploads).toBe(0);

    // Resume file
    hasPaused = true;
    await memoriesUploadService.resumeFileItem(uploadId, fileId);

    await new Promise((r) => setTimeout(r, 80));
    expect(targetUpload!.files[0].status).toBe('done');
    expect(uploadSemaphore.activeUploads).toBe(0);
  });

  // TEST 17: Phase 1.8 cancellation race remains protected
  it('TEST 17: Late HTTP 200 after cancellation cleans orphan asset and blocks resurrection', async () => {
    let resolveLateUpload: (url: string) => void;
    mockUploadFile.mockImplementationOnce(async (file, onProgress, signal) => {
      return new Promise((resolve) => {
        resolveLateUpload = resolve;
      });
    });

    const file = new File(['payload'], 'race_protect.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User',
      authorAvatar: null,
      caption: 'Race test',
      files: [{ file, type: 'video', preview: 'blob:race' }],
      compressEnabled: false,
    });

    await new Promise((r) => setTimeout(r, 50));

    // Cancel while in-flight
    await memoriesUploadService.cancelUpload(uploadId);
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);

    mockSupabaseFrom.mockClear();

    // Late HTTP 200 arrives
    const lateUrl = 'https://res.cloudinary.com/test-cloud/video/upload/v999/race_protect.mp4';
    resolveLateUpload!(lateUrl);

    await new Promise((r) => setTimeout(r, 80));

    // Late asset was cleaned, and no Supabase post was resurrected
    expect(mockDeleteCloudinaryAsset).toHaveBeenCalledWith(lateUrl);
    expect(mockSupabaseFrom).not.toHaveBeenCalled();
    expect(uploadSemaphore.activeUploads).toBe(0);
  });
});
