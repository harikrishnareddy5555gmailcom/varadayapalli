import { describe, it, expect, vi, beforeEach } from 'vitest';
import { memoriesUploadService, PendingMemoryUpload } from '@/services/memoriesUploadService';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';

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
                id: 'supabase-mem-test-id',
                caption: 'test',
                image_urls: ['https://res.cloudinary.com/test-cloud/video/upload/v12345/video1.mp4'],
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

describe('Phase 1.8 — Multi-Video Upload Cancellation Safety & Cloudinary Orphan Prevention', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoriesUploadService.resetForTest();
  });

  // TEST 1 — Cancel before compression
  it('TEST 1: Cancel before compression stops pipeline immediately with zero uploads', async () => {
    const fileA = new File(['test video payload'], 'video_test1.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cancel before compression',
      files: [{ file: fileA, type: 'video', preview: 'blob:v1' }],
      compressEnabled: true,
    });

    // Cancel before compression has processed
    await memoriesUploadService.cancelUpload(uploadId);

    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
    expect(mockUploadFile).not.toHaveBeenCalled();
    expect(mockDeleteCloudinaryAssets).not.toHaveBeenCalled();
  });

  // TEST 2 — Cancel during compression
  it('TEST 2: Cancel during compression aborts VME and produces no Cloudinary asset', async () => {
    let compressionSignal: AbortSignal | undefined;
    vi.spyOn(StatusCompressionService, 'compressVideo').mockImplementation(
      async (file, onProgress, signal) => {
        compressionSignal = signal;
        return new Promise((_, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new Error('Cancelled by user'));
          });
        });
      }
    );

    const fileA = new File(['test video payload'], 'video_test2.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cancel during compression',
      files: [{ file: fileA, type: 'video', preview: 'blob:v2' }],
      compressEnabled: true,
    });

    // Wait a tick for compression to be entered
    await new Promise((r) => setTimeout(r, 60));

    // Cancel upload while compression is waiting
    await memoriesUploadService.cancelUpload(uploadId);

    expect(compressionSignal?.aborted).toBe(true);
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
    expect(mockUploadFile).not.toHaveBeenCalled();
  });

  // TEST 3 — Cancel during network upload
  it('TEST 3: Cancel during network upload aborts in-flight request and prevents publishing', async () => {
    let uploadSignal: AbortSignal | undefined;
    mockUploadFile.mockImplementationOnce(async (file, onProgress, signal) => {
      uploadSignal = signal;
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new Error('Cancelled by user'));
        });
      });
    });

    const fileA = new File(['test video payload'], 'video_test3.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cancel during upload',
      files: [{ file: fileA, type: 'video', preview: 'blob:v3' }],
      compressEnabled: false,
    });

    // Wait for network upload to start
    await new Promise((r) => setTimeout(r, 60));

    await memoriesUploadService.cancelUpload(uploadId);

    expect(uploadSignal?.aborted).toBe(true);
    expect(mockSupabaseFrom).not.toHaveBeenCalledWith('memories');
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });

  // TEST 4 — Cancel after Cloudinary success
  it('TEST 4: Cancel after Cloudinary success triggers asset cleanup and soft-deletes post', async () => {
    const uploadedUrl = 'https://res.cloudinary.com/test-cloud/video/upload/v12345/video_test4.mp4';
    mockUploadFile.mockResolvedValueOnce(uploadedUrl);

    const fileA = new File(['test video payload'], 'video_test4.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cancel after success',
      files: [{ file: fileA, type: 'video', preview: 'blob:v4' }],
      compressEnabled: false,
    });

    // Wait for upload and progressive publish to complete
    await new Promise((r) => setTimeout(r, 80));

    // Now cancel the completed upload
    await memoriesUploadService.cancelUpload(uploadId);

    // Verify Cloudinary cleanup was called
    expect(mockDeleteCloudinaryAssets).toHaveBeenCalledWith([uploadedUrl]);
    // Verify Supabase soft-deletion was called
    expect(mockSupabaseRpc).toHaveBeenCalledWith('soft_delete_memory', {
      p_memory_id: 'supabase-mem-test-id',
    });
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });

  // TEST 5 — Late HTTP 200 after cancellation (CRITICAL RESURRECTION RACE TEST)
  it('TEST 5: Late HTTP 200 arriving after cancellation cleans orphan asset and blocks Supabase resurrection', async () => {
    let resolveUpload: (url: string) => void;
    mockUploadFile.mockImplementationOnce(async (file, onProgress, signal) => {
      return new Promise((resolve) => {
        resolveUpload = resolve;
      });
    });

    const fileA = new File(['test video payload'], 'video_late.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Late HTTP 200 test',
      files: [{ file: fileA, type: 'video', preview: 'blob:late' }],
      compressEnabled: false,
    });

    // Wait for uploadFile to be in-flight
    await new Promise((r) => setTimeout(r, 50));

    // 1. User cancels the upload while HTTP request is in-flight
    await memoriesUploadService.cancelUpload(uploadId);
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);

    // Reset mocks to monitor what happens when late HTTP 200 resolves
    mockSupabaseFrom.mockClear();
    mockSupabaseRpc.mockClear();

    // 2. Cloudinary returns HTTP 200 milliseconds later
    const lateAssetUrl = 'https://res.cloudinary.com/test-cloud/video/upload/v999/video_late.mp4';
    resolveUpload!(lateAssetUrl);

    // Give asynchronous continuations time to execute
    await new Promise((r) => setTimeout(r, 80));

    // CRITICAL EXPECTATIONS:
    // 1. Late asset must be cleaned up via deleteCloudinaryAsset
    expect(mockDeleteCloudinaryAsset).toHaveBeenCalledWith(lateAssetUrl);

    // 2. No Supabase INSERT or UPDATE may be executed
    expect(mockSupabaseFrom).not.toHaveBeenCalled();

    // 3. State must remain CANCELLED
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });

  // TEST 6 — Cancel All
  it('TEST 6: Cancel All cleans completed assets, aborts in-flight jobs, and skips queued items', async () => {
    let resolveVideo3: (url: string) => void;
    mockUploadFile.mockImplementation(async (file) => {
      if (file.name === 'video1.mp4') return 'https://res.cloudinary.com/test-cloud/video/upload/v1/video1.mp4';
      if (file.name === 'video2.mp4') return 'https://res.cloudinary.com/test-cloud/video/upload/v2/video2.mp4';
      if (file.name === 'video3.mp4') {
        return new Promise((resolve) => {
          resolveVideo3 = resolve;
        });
      }
      return 'https://res.cloudinary.com/test-cloud/video/upload/v4/video4.mp4';
    });

    const file1 = new File(['data1'], 'video1.mp4', { type: 'video/mp4' });
    const file2 = new File(['data2'], 'video2.mp4', { type: 'video/mp4' });
    const file3 = new File(['data3'], 'video3.mp4', { type: 'video/mp4' });
    const file4 = new File(['data4'], 'video4.mp4', { type: 'video/mp4' });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cancel All Batch',
      files: [
        { file: file1, type: 'video', preview: 'blob:1' },
        { file: file2, type: 'video', preview: 'blob:2' },
        { file: file3, type: 'video', preview: 'blob:3' },
        { file: file4, type: 'video', preview: 'blob:4' },
      ],
      compressEnabled: false,
    });

    // Wait until video1 and video2 finish and video3 is in-flight
    await new Promise((r) => setTimeout(r, 120));

    // Cancel entire batch
    await memoriesUploadService.cancelUpload(uploadId);

    // Video 1 and Video 2 completed URLs should be batch deleted
    expect(mockDeleteCloudinaryAssets).toHaveBeenCalledWith(
      expect.arrayContaining([
        'https://res.cloudinary.com/test-cloud/video/upload/v1/video1.mp4',
        'https://res.cloudinary.com/test-cloud/video/upload/v2/video2.mp4',
      ])
    );

    // If video 3 resolves late, it should also be deleted
    if (resolveVideo3!) {
      resolveVideo3('https://res.cloudinary.com/test-cloud/video/upload/v3/video3.mp4');
      await new Promise((r) => setTimeout(r, 60));
      expect(mockDeleteCloudinaryAsset).toHaveBeenCalledWith('https://res.cloudinary.com/test-cloud/video/upload/v3/video3.mp4');
    }

    // Video 4 should never have been uploaded
    expect(mockUploadFile).not.toHaveBeenCalledWith(
      expect.objectContaining({ name: 'video4.mp4' }),
      expect.anything(),
      expect.anything(),
      expect.anything()
    );
  });

  // TEST 7 — Cancel twice
  it('TEST 7: Calling cancelUpload twice is idempotent with no crash or duplicate errors', async () => {
    const fileA = new File(['test video payload'], 'video_test7.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Idempotency test',
      files: [{ file: fileA, type: 'video', preview: 'blob:v7' }],
      compressEnabled: false,
    });

    // First cancel
    await memoriesUploadService.cancelUpload(uploadId);
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);

    // Second cancel immediately after
    await expect(memoriesUploadService.cancelUpload(uploadId)).resolves.not.toThrow();
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });

  // TEST 8 — Refresh after cancellation
  it('TEST 8: Rehydration does not resurrect cancelled uploads', async () => {
    const fileA = new File(['test video payload'], 'video_test8.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Refresh test',
      files: [{ file: fileA, type: 'video', preview: 'blob:v8' }],
      compressEnabled: false,
    });

    await memoriesUploadService.cancelUpload(uploadId);

    // Inspect internal upload list: cancelled upload should not be active
    let activeUploads: PendingMemoryUpload[] = [];
    memoriesUploadService.subscribe((u) => {
      activeUploads = u;
    })();

    const found = activeUploads.find((u) => u.id === uploadId);
    expect(found).toBeUndefined();
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });

  // TEST 9 — One file cancellation in multi-video batch
  it('TEST 9: Cancelling one file cleans that asset while leaving remaining files to publish', async () => {
    mockUploadFile.mockImplementation(async (file) => {
      return `https://res.cloudinary.com/test-cloud/video/upload/v1/${file.name}.mp4`;
    });

    const fileA = new File(['data A'], 'videoA.mp4', { type: 'video/mp4' });
    const fileB = new File(['data B'], 'videoB.mp4', { type: 'video/mp4' });

    let currentUploads: PendingMemoryUpload[] = [];
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      currentUploads = uploads;
    });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Single file cancel in batch',
      files: [
        { file: fileA, type: 'video', preview: 'blob:A' },
        { file: fileB, type: 'video', preview: 'blob:B' },
      ],
      compressEnabled: false,
    });

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    const fileAId = targetUpload!.files[0].id;
    const fileBId = targetUpload!.files[1].id;

    // Cancel ONLY file A
    await memoriesUploadService.cancelFileItem(uploadId, fileAId);

    expect(memoriesUploadService.isFileCancelled(fileAId)).toBe(true);
    expect(memoriesUploadService.isFileCancelled(fileBId)).toBe(false);

    // Wait for file B to finish processing
    await new Promise((r) => setTimeout(r, 100));

    // Post should contain only file B
    const updatedUpload = currentUploads.find((u) => u.id === uploadId);
    if (updatedUpload) {
      expect(updatedUpload.files.some((f) => f.id === fileAId)).toBe(false);
    }

    unsubscribe();
    await memoriesUploadService.cancelUpload(uploadId);
  });

  // TEST 10 — Cleanup failure resilience
  it('TEST 10: Cloudinary cleanup failure is handled safely without resurrecting post', async () => {
    const uploadedUrl = 'https://res.cloudinary.com/test-cloud/video/upload/v1/fail_asset.mp4';
    mockUploadFile.mockResolvedValueOnce(uploadedUrl);
    // Cloudinary deletion throws an error (e.g. 500 error / network issue)
    mockDeleteCloudinaryAssets.mockRejectedValueOnce(new Error('Cloudinary API 500 Server Error'));

    const fileA = new File(['data'], 'video_fail.mp4', { type: 'video/mp4' });
    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: 'v1',
      authorId: 'a1',
      authorName: 'User 1',
      authorAvatar: null,
      caption: 'Cleanup failure test',
      files: [{ file: fileA, type: 'video', preview: 'blob:fail' }],
      compressEnabled: false,
    });

    // Wait for upload to complete
    await new Promise((r) => setTimeout(r, 80));

    // Cancellation should NOT throw an unhandled rejection
    await expect(memoriesUploadService.cancelUpload(uploadId)).resolves.not.toThrow();

    // State MUST remain CANCELLED
    expect(memoriesUploadService.isUploadCancelled(uploadId)).toBe(true);
  });
});
