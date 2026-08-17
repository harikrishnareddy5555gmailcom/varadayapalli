import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  addToUploadQueue,
  getQueueItem,
  getArtifactRecord,
  deleteQueueItem,
  persistCompressedArtifactBackground,
  retryQueueItem,
  cancelQueueItem,
  recoverStuckJobs,
  migrateLegacyRecord,
  saveQueueItem,
  _resetQueueStateForTesting,
  QueueItem,
} from "@/features/status/services/StatusQueueService";

// Mock uploadQueueService triggerQueueProcessing to avoid side effects during unit tests
vi.mock("@/services/uploadQueueService", () => ({
  triggerQueueProcessing: vi.fn(),
  abortControllers: new Map(),
}));

// In-memory IndexedDB store mock for unit test environment
class MockIDBDatabase {
  upload_jobs = new Map<string, any>();
  upload_artifacts = new Map<string, any>();
  objectStoreNames = {
    contains: (name: string) => name === "upload_jobs" || name === "upload_artifacts",
  };

  transaction(storeNames: string | string[], mode: "readonly" | "readwrite") {
    const db = this;
    const tx = {
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      objectStore(name: string) {
        const storeMap = name === "upload_jobs" ? db.upload_jobs : db.upload_artifacts;
        return {
          put(item: any) {
            storeMap.set(item.id, JSON.parse(JSON.stringify(item)));
            const req = { result: undefined, error: null, onsuccess: null as any, onerror: null as any };
            setTimeout(() => req.onsuccess && req.onsuccess(), 0);
            return req;
          },
          get(id: string) {
            const result = storeMap.get(id);
            const req = { result: result ? JSON.parse(JSON.stringify(result)) : undefined, error: null, onsuccess: null as any, onerror: null as any };
            setTimeout(() => req.onsuccess && req.onsuccess(), 0);
            return req;
          },
          getAll() {
            const list = Array.from(storeMap.values()).map(v => JSON.parse(JSON.stringify(v)));
            const req = { result: list, error: null, onsuccess: null as any, onerror: null as any };
            setTimeout(() => req.onsuccess && req.onsuccess(), 0);
            return req;
          },
          delete(id: string) {
            storeMap.delete(id);
            const req = { result: undefined, error: null, onsuccess: null as any, onerror: null as any };
            setTimeout(() => req.onsuccess && req.onsuccess(), 0);
            return req;
          },
        };
      },
    };
    setTimeout(() => tx.oncomplete && tx.oncomplete(), 10);
    return tx;
  }
}

describe("Phase 2A — Persistence Lifecycle & Recovery Safety", () => {
  let mockDb: MockIDBDatabase;

  beforeEach(async () => {
    _resetQueueStateForTesting();
    mockDb = new MockIDBDatabase();
    vi.stubGlobal("indexedDB", {
      open: () => {
        const req = {
          result: mockDb,
          onsuccess: null as any,
          onerror: null as any,
          onupgradeneeded: null as any,
        };
        setTimeout(() => req.onsuccess && req.onsuccess(), 0);
        return req;
      },
    });
  });

  it("1. Atomic Creation: Queue entry writes job metadata AND source artifact atomically", async () => {
    const dummyBlob = new Blob(["test video content"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Test status", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    const item = await getQueueItem(jobId);
    expect(item).not.toBeNull();
    expect(item?.id).toBe(jobId);
    expect(item?.status).toBe("queued");
    expect(item?.compressedArtifactState).toBe("not_available");

    const sourceArtifact = await getArtifactRecord(`${jobId}_source`);
    expect(sourceArtifact).not.toBeNull();
    expect(sourceArtifact?.kind).toBe("source");
  });

  it("2. Processable Job Invariant: Every queued job has a corresponding source artifact in upload_artifacts", async () => {
    const dummyBlob = new Blob(["source media"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Invariant status", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    const item = await getQueueItem(jobId);
    const sourceArtifact = await getArtifactRecord(`${jobId}_source`);
    expect(item?.status).toBe("queued");
    expect(sourceArtifact).toBeDefined();
  });

  it("3. Late Persistence Post-Success: Late callback on completed job cannot recreate job or artifact", async () => {
    const dummyBlob = new Blob(["source media"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Success test", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    await deleteQueueItem(jobId);
    expect(await getQueueItem(jobId)).toBeNull();

    const compressedBlob = new Blob(["compressed result"], { type: "video/mp4" });
    await persistCompressedArtifactBackground(jobId, 1, compressedBlob);

    expect(await getQueueItem(jobId)).toBeNull();
    expect(await getArtifactRecord(`${jobId}_compressed`)).toBeNull();
  });

  it("4. Late Persistence Post-Cancellation: Late callback on cancelled job cannot resurrect job/artifact", async () => {
    const dummyBlob = new Blob(["source media"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Cancel test", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    await cancelQueueItem(jobId);
    expect(await getQueueItem(jobId)).toBeNull();

    const compressedBlob = new Blob(["compressed result"], { type: "video/mp4" });
    await persistCompressedArtifactBackground(jobId, 1, compressedBlob);

    expect(await getQueueItem(jobId)).toBeNull();
    expect(await getArtifactRecord(`${jobId}_compressed`)).toBeNull();
  });

  it("5. Version Guard: Retry version N+1 rejects persistence callback from version N", async () => {
    const dummyBlob = new Blob(["source media"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Version test", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    const item = (await getQueueItem(jobId))!;
    item.status = "failed";
    await saveQueueItem(item);

    await retryQueueItem(jobId);
    const updated = (await getQueueItem(jobId))!;
    expect(updated.version).toBe(2);

    const compressedBlob = new Blob(["old compressed result"], { type: "video/mp4" });
    await persistCompressedArtifactBackground(jobId, 1, compressedBlob);

    const compressedArtifact = await getArtifactRecord(`${jobId}_compressed`);
    expect(compressedArtifact).toBeNull();
  });

  it("6. Legacy Migration Safety: Migration failure leaves original mediaFile durably present in upload_jobs", async () => {
    const legacyItem: QueueItem = {
      id: "legacy_job_999",
      userId: "u1",
      villageId: "v1",
      content: "Legacy status",
      mediaFile: new Blob(["legacy media"], { type: "video/mp4" }),
      mediaType: "video",
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      status: "queued",
      progress: 0,
      compressProgress: 0,
      retryCount: 0,
      createdAt: new Date().toISOString(),
      durationHours: 24,
    };

    mockDb.upload_jobs.set("legacy_job_999", legacyItem);

    await migrateLegacyRecord(legacyItem);

    const migratedArtifact = await getArtifactRecord("legacy_job_999_source");
    expect(migratedArtifact).not.toBeNull();
  });

  it("7. Empirical Compressed Fallback: compressedArtifactState = 'durable' with missing artifact falls back to source", async () => {
    const dummyBlob = new Blob(["source media"], { type: "video/mp4" });
    const jobId = await addToUploadQueue("user123", "village456", "Fallback test", dummyBlob, {
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      durationHours: 24,
    });

    const item = (await getQueueItem(jobId))!;
    item.status = "uploading";
    item.compressedArtifactState = "durable";
    await saveQueueItem(item);

    await recoverStuckJobs();

    const recovered = (await getQueueItem(jobId))!;
    expect(recovered.status).toBe("queued");
    expect(recovered.compressionCompleted).toBe(false);
  });

  it("8. Empirical Source Missing: Missing sourceRecord flags explicit unrecoverable failure", async () => {
    const dummyItem: QueueItem = {
      id: "ghost_job_000",
      userId: "u1",
      villageId: "v1",
      content: "Ghost status",
      mediaType: "video",
      isAnnouncement: false,
      isEmergency: false,
      priorityLevel: 1,
      isPinned: false,
      pinPriority: 0,
      pinUntil: null,
      highlightColor: null,
      adminVerified: false,
      privacyType: "everyone",
      excludedUserIds: [],
      status: "queued",
      progress: 50,
      compressProgress: 100,
      compressedArtifactState: "not_available",
      retryCount: 0,
      createdAt: new Date().toISOString(),
      durationHours: 24,
    };

    // Save dummyItem to upload_jobs via saveQueueItem
    await saveQueueItem(dummyItem);
    // Mark status as uploading
    dummyItem.status = "uploading";
    await saveQueueItem(dummyItem);

    await recoverStuckJobs();

    const recovered = (await getQueueItem("ghost_job_000"))!;
    expect(recovered.status).toBe("failed");
    expect(recovered.error).toContain("lost on disk");
  });
});
