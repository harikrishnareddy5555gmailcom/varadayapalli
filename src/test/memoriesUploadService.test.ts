import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  memoriesUploadService,
  PendingMemoryUpload,
  MemoryUploadFileItem,
} from "@/services/memoriesUploadService";

describe("Memories Upload Service - Multi-Video Cancellation & Edge Cases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("cancelling one video in a 2-video upload removes only that video, keeping the post and second video intact", async () => {
    // Mock files
    const fileA = new File(["dummy video data 1"], "video1.mp4", { type: "video/mp4" });
    const fileB = new File(["dummy video data 2"], "video2.mp4", { type: "video/mp4" });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "test-village-123",
      authorId: "test-user-456",
      authorName: "Test User",
      authorAvatar: null,
      caption: "Two test videos",
      files: [
        { file: fileA, type: "video", preview: "blob:http://localhost/video1" },
        { file: fileB, type: "video", preview: "blob:http://localhost/video2" },
      ],
      compressEnabled: false,
    });

    // Check subscriber state
    let currentUploads: PendingMemoryUpload[] = [];
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      currentUploads = uploads;
    });

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    expect(targetUpload).toBeDefined();
    expect(targetUpload?.files.length).toBe(2);

    const firstFileId = targetUpload!.files[0].id;
    const secondFileId = targetUpload!.files[1].id;

    // Cancel ONLY the first video
    await memoriesUploadService.cancelFileItem(uploadId, firstFileId);

    // Verify upload post still exists
    const updatedUpload = currentUploads.find((u) => u.id === uploadId);
    expect(updatedUpload).toBeDefined();
    // Verify only 1 file remains (second video)
    expect(updatedUpload?.files.length).toBe(1);
    expect(updatedUpload?.files[0].id).toBe(secondFileId);
    expect(updatedUpload?.files[0].fileName).toBe("video2.mp4");

    // Clean up
    await memoriesUploadService.cancelUpload(uploadId);
    unsubscribe();
  });

  it("cancelling the last remaining file in an upload discards the entire upload", async () => {
    const fileA = new File(["dummy video data"], "solo.mp4", { type: "video/mp4" });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "test-village-123",
      authorId: "test-user-456",
      authorName: "Test User",
      authorAvatar: null,
      caption: "Solo video test",
      files: [{ file: fileA, type: "video", preview: "blob:http://localhost/solo" }],
      compressEnabled: false,
    });

    let currentUploads: PendingMemoryUpload[] = [];
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      currentUploads = uploads;
    });

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    expect(targetUpload?.files.length).toBe(1);

    const fileId = targetUpload!.files[0].id;

    // Cancel the only file
    await memoriesUploadService.cancelFileItem(uploadId, fileId);

    // Post should be discarded completely
    const remaining = currentUploads.find((u) => u.id === uploadId);
    expect(remaining).toBeUndefined();

    unsubscribe();
  });

  it("preserves the original file reference in the upload record for refresh and retry resilience", async () => {
    const fileA = new File(["dummy video data"], "video_persist.mp4", { type: "video/mp4" });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "test-village-123",
      authorId: "test-user-456",
      authorName: "Test User",
      authorAvatar: null,
      caption: "Persistence test",
      files: [{ file: fileA, type: "video", preview: "blob:http://localhost/video_persist" }],
      compressEnabled: false,
    });

    let currentUploads: PendingMemoryUpload[] = [];
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      currentUploads = uploads;
    });

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    expect(targetUpload).toBeDefined();
    expect(targetUpload?.files[0].file).toBeDefined();
    expect((targetUpload?.files[0].file as File).name).toBe("video_persist.mp4");

    // Clean up
    await memoriesUploadService.cancelUpload(uploadId);
    unsubscribe();
  });

  it("pausing a file updates its status to 'paused' and resuming sets it back to 'queued'", async () => {
    const fileA = new File(["dummy video data 1"], "video_pause.mp4", { type: "video/mp4" });
    const fileB = new File(["dummy video data 2"], "video_next.mp4", { type: "video/mp4" });

    const uploadId = await memoriesUploadService.enqueueMemoryUpload({
      villageId: "test-village-123",
      authorId: "test-user-456",
      authorName: "Test User",
      authorAvatar: null,
      caption: "Pause/Resume test",
      files: [
        { file: fileA, type: "video", preview: "blob:http://localhost/video_pause" },
        { file: fileB, type: "video", preview: "blob:http://localhost/video_next" },
      ],
      compressEnabled: false,
    });

    let currentUploads: PendingMemoryUpload[] = [];
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      currentUploads = uploads;
    });

    const targetUpload = currentUploads.find((u) => u.id === uploadId);
    expect(targetUpload).toBeDefined();
    const fileId = targetUpload!.files[0].id;

    // Pause first file
    await memoriesUploadService.pauseFileItem(uploadId, fileId);
    expect(targetUpload!.files[0].status).toBe("paused");

    // Resume first file
    await memoriesUploadService.resumeFileItem(uploadId, fileId);
    expect(targetUpload!.files[0].status).toBe("queued");

    // Clean up
    await memoriesUploadService.cancelUpload(uploadId);
    unsubscribe();
  });
});

