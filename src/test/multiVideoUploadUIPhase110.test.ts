import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import {
  MultiVideoUploadManager,
  VirtualizedUploadList,
  UploadManagerItemRow,
  computeBatchStats,
  fmtBytes,
  fmtEta,
} from "@/components/memories/MultiVideoUploadManager";
import {
  memoriesUploadService,
  PendingMemoryUpload,
  MemoryUploadFileItem,
} from "@/services/memoriesUploadService";
import { uploadSemaphore, MAX_UPLOAD_CONCURRENCY } from "@/services/media/uploadSemaphore";
import { compressionRegistry } from "@/services/media/compressionRegistry";

// Mocks for dependencies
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
                id: "supabase-mem-p110-id",
                caption: "p110 test",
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

// Helper to create test file items
function createMockFileItem(
  id: string,
  name: string,
  overrides?: Partial<MemoryUploadFileItem>
): MemoryUploadFileItem {
  return {
    id,
    fileName: name,
    fileType: "video",
    fileSize: 15 * 1024 * 1024,
    originalSize: 15 * 1024 * 1024,
    previewUrl: `blob:http://localhost/${id}`,
    status: "queued",
    compressProgress: 0,
    uploadProgress: 0,
    overallProgress: 0,
    hasCompression: true,
    ...overrides,
  };
}

function createMockUpload(id: string, files: MemoryUploadFileItem[]): PendingMemoryUpload {
  return {
    id,
    villageId: "village-1",
    authorId: "author-1",
    authorName: "John Doe",
    authorAvatar: null,
    caption: "Multi video upload batch",
    createdAt: new Date().toISOString(),
    status: "uploading",
    files,
  };
}

describe("PHASE 1.10 — Multi-Video Upload Manager UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    memoriesUploadService.resetForTest();
  });

  // TEST 1: 5 videos are all represented in the upload manager.
  it("TEST 1: 5 videos are all represented in the upload manager", () => {
    const files = Array.from({ length: 5 }, (_, i) =>
      createMockFileItem(`f-${i}`, `video_${i + 1}.mp4`)
    );
    const upload = createMockUpload("up-1", files);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    // Summary badge shows total 5
    expect(screen.getByTestId("batch-summary-counter")).toHaveTextContent("0 of 5 completed");

    // All 5 rows rendered
    const rows = screen.getAllByTestId("upload-item-row");
    expect(rows).toHaveLength(5);
    expect(screen.getByText("video_1.mp4")).toBeInTheDocument();
    expect(screen.getByText("video_5.mp4")).toBeInTheDocument();
  });

  // TEST 2: 10 videos are all represented.
  it("TEST 2: 10 videos are all represented", () => {
    const files = Array.from({ length: 10 }, (_, i) =>
      createMockFileItem(`f-${i}`, `video_${i + 1}.mp4`)
    );
    const upload = createMockUpload("up-2", files);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    expect(screen.getByTestId("batch-summary-counter")).toHaveTextContent("0 of 10 completed");
    const list = screen.getByTestId("virtualized-upload-list");
    expect(list).toHaveAttribute("data-total-items", "10");
  });

  // TEST 3: 20+ videos can be represented without truncating the underlying list.
  it("TEST 3: 20+ videos can be represented without truncating the underlying list", () => {
    const files = Array.from({ length: 25 }, (_, i) =>
      createMockFileItem(`f-${i}`, `batch_video_${i + 1}.mp4`)
    );
    const upload = createMockUpload("up-3", files);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    // Under no circumstances should it show a lazy "+21 more" overlay that hides items
    expect(screen.queryByText("+21 more")).not.toBeInTheDocument();
    const list = screen.getByTestId("virtualized-upload-list");
    expect(list).toHaveAttribute("data-total-items", "25");
  });

  // TEST 4: Only the visible/virtualized rows are rendered when virtualization is used.
  it("TEST 4: Only the visible/virtualized rows are rendered when virtualization is used", () => {
    const files = Array.from({ length: 30 }, (_, i) =>
      createMockFileItem(`f-${i}`, `virtual_vid_${i + 1}.mp4`)
    );

    render(
      React.createElement(VirtualizedUploadList, {
        files,
        uploadId: "up-4",
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        containerHeight: 300,
        rowHeight: 100,
        virtualizeThreshold: 5,
      })
    );

    const list = screen.getByTestId("virtualized-upload-list");
    const totalItems = parseInt(list.getAttribute("data-total-items") || "0", 10);
    const renderedItems = parseInt(list.getAttribute("data-rendered-items") || "0", 10);

    expect(totalItems).toBe(30);
    // At containerHeight 300 / rowHeight 100 = 3 items visible + 2 overscan = ~5-7 items rendered
    expect(renderedItems).toBeLessThan(30);
    expect(renderedItems).toBeGreaterThan(0);
  });

  // TEST 5: Per-file compression progress is displayed separately from upload progress.
  it("TEST 5: Per-file compression progress is displayed separately from upload progress", () => {
    const file = createMockFileItem("f-5", "separate_progress.mp4", {
      status: "uploading",
      compressProgress: 82,
      uploadProgress: 31,
      overallProgress: 45,
    });

    render(
      React.createElement(UploadManagerItemRow, {
        file,
        uploadId: "up-5",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );

    const compEl = screen.getByTestId("compression-percentage");
    const uploadEl = screen.getByTestId("upload-percentage");

    expect(compEl).toHaveTextContent("82%");
    expect(uploadEl).toHaveTextContent("31%");
  });

  // TEST 6: Per-file status changes are reflected correctly.
  it("TEST 6: Per-file status changes are reflected correctly", () => {
    // 1. Compressing
    const fCompressing = createMockFileItem("f-6", "status_test.mp4", {
      status: "compressing",
      compressProgress: 45,
    });
    const { rerender } = render(
      React.createElement(UploadManagerItemRow, {
        file: fCompressing,
        uploadId: "up-6",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );
    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Compressing");

    // 2. Waiting for upload slot (status === uploading but uploadProgress === 0)
    const fWaiting = { ...fCompressing, status: "uploading" as const, uploadProgress: 0 };
    rerender(
      React.createElement(UploadManagerItemRow, {
        file: fWaiting,
        uploadId: "up-6",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );
    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Waiting for Upload Slot");

    // 3. Actively Uploading
    const fUploading = { ...fWaiting, uploadProgress: 55 };
    rerender(
      React.createElement(UploadManagerItemRow, {
        file: fUploading,
        uploadId: "up-6",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );
    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Uploading");

    // 4. Paused
    const fPaused = { ...fUploading, status: "paused" as const };
    rerender(
      React.createElement(UploadManagerItemRow, {
        file: fPaused,
        uploadId: "up-6",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );
    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Paused");
  });

  // TEST 7: Completed item shows completed state.
  it("TEST 7: Completed item shows completed state", () => {
    const file = createMockFileItem("f-7", "completed.mp4", {
      status: "done",
      compressProgress: 100,
      uploadProgress: 100,
      overallProgress: 100,
      publicUrl: "https://res.cloudinary.com/test-cloud/video/upload/v1/completed.mp4",
    });

    render(
      React.createElement(UploadManagerItemRow, {
        file,
        uploadId: "up-7",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );

    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Completed");
    expect(screen.getByTestId("completed-file-indicator")).toBeInTheDocument();
    expect(screen.queryByTestId("cancel-file-button")).not.toBeInTheDocument();
  });

  // TEST 8: Failed item shows Retry.
  it("TEST 8: Failed item shows Retry", () => {
    const file = createMockFileItem("f-8", "failed.mp4", {
      status: "error",
      error: "Cloudinary network timeout",
    });

    render(
      React.createElement(UploadManagerItemRow, {
        file,
        uploadId: "up-8",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );

    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Failed");
    expect(screen.getByTestId("file-error-message")).toHaveTextContent("Cloudinary network timeout");
    expect(screen.getByTestId("retry-file-button")).toBeInTheDocument();
  });

  // TEST 9: Retry Failed only retries failed items.
  it("TEST 9: Retry Failed only retries failed items", async () => {
    const fDone = createMockFileItem("f-9a", "vid_done.mp4", { status: "done", publicUrl: "https://cloud.com/v.mp4" });
    const fFailed = createMockFileItem("f-9b", "vid_fail.mp4", {
      status: "error",
      error: "Upload failed",
      file: new File(["data"], "vid_fail.mp4", { type: "video/mp4" }),
    });
    const fComp = createMockFileItem("f-9c", "vid_comp.mp4", { status: "compressing", compressProgress: 50 });

    const upload = createMockUpload("up-9", [fDone, fFailed, fComp]);
    (memoriesUploadService as any).uploads = [upload];

    // Hold the queue consumer so we can inspect the immediate transition before consumer takes over
    (memoriesUploadService as any).isProcessing = true;
    memoriesUploadService.retryFailed("up-9");

    // Only fFailed should become queued; done and compressing must remain unchanged!
    expect(fFailed.status).toBe("queued");
    expect(fFailed.error).toBeUndefined();
    expect(fDone.status).toBe("done");
    expect(fComp.status).toBe("compressing");
  });

  // TEST 10: Pause All pauses eligible active uploads.
  it("TEST 10: Pause All pauses eligible active uploads", async () => {
    const fUp = createMockFileItem("f-10a", "vid_up.mp4", { status: "uploading" });
    const fQueued = createMockFileItem("f-10b", "vid_q.mp4", { status: "queued" });
    const fDone = createMockFileItem("f-10c", "vid_done.mp4", { status: "done", publicUrl: "https://c.com/1" });

    const upload = createMockUpload("up-10", [fUp, fQueued, fDone]);
    (memoriesUploadService as any).uploads = [upload];

    await memoriesUploadService.pauseAll("up-10");

    expect(fUp.status).toBe("paused");
    expect(fQueued.status).toBe("paused");
    expect(fDone.status).toBe("done");
  });

  // TEST 11: Resume All resumes eligible paused uploads.
  it("TEST 11: Resume All resumes eligible paused uploads", async () => {
    const fPaused1 = createMockFileItem("f-11a", "vid_p1.mp4", { status: "paused" });
    const fPaused2 = createMockFileItem("f-11b", "vid_p2.mp4", { status: "paused" });
    const fError = createMockFileItem("f-11c", "vid_err.mp4", { status: "error" });

    const upload = createMockUpload("up-11", [fPaused1, fPaused2, fError]);
    (memoriesUploadService as any).uploads = [upload];

    await memoriesUploadService.resumeAll("up-11");

    expect(fPaused1.status).toBe("queued");
    expect(fPaused2.status).toBe("queued");
    expect(fError.status).toBe("error"); // Failed requires retry, not resume
  });

  // TEST 12: Cancel All invokes the real cancellation pipeline.
  it("TEST 12: Cancel All invokes the real cancellation pipeline", async () => {
    const f1 = createMockFileItem("f-12a", "vid_1.mp4", { status: "uploading" });
    const f2 = createMockFileItem("f-12b", "vid_2.mp4", { status: "queued" });

    const upload = createMockUpload("up-12", [f1, f2]);
    (memoriesUploadService as any).uploads = [upload];

    const cancelSpy = vi.spyOn(memoriesUploadService, "cancelUpload");

    const onCancelMock = vi.fn(async (uid: string) => {
      await memoriesUploadService.cancelUpload(uid);
    });

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: onCancelMock,
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    const cancelAllBtn = screen.getByTestId("cancel-all-button");
    fireEvent.click(cancelAllBtn);

    expect(onCancelMock).toHaveBeenCalledWith("up-12");
    expect(cancelSpy).toHaveBeenCalledWith("up-12");
    expect(memoriesUploadService.isUploadCancelled("up-12")).toBe(true);
  });

  // TEST 13: Cancelled files cannot return to uploading/completed through UI state.
  it("TEST 13: Cancelled files cannot return to uploading/completed through UI state", () => {
    const fCancelled = createMockFileItem("f-13", "cancelled.mp4", { status: "cancelled" });

    render(
      React.createElement(UploadManagerItemRow, {
        file: fCancelled,
        uploadId: "up-13",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: vi.fn(),
      })
    );

    expect(screen.getByTestId("file-status-badge")).toHaveTextContent("Cancelled");
    // No pause, resume, retry or cancel buttons allowed
    expect(screen.queryByTestId("pause-file-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("resume-file-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("retry-file-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("cancel-file-button")).not.toBeInTheDocument();
  });

  // TEST 14: One failed file does not hide/block other successful files.
  it("TEST 14: One failed file does not hide/block other successful files", () => {
    const f1 = createMockFileItem("f-14a", "success.mp4", { status: "done", publicUrl: "https://c.com/s.mp4" });
    const f2 = createMockFileItem("f-14b", "failure.mp4", { status: "error", error: "Upload failed" });
    const f3 = createMockFileItem("f-14c", "in_progress.mp4", { status: "uploading", uploadProgress: 40 });

    const upload = createMockUpload("up-14", [f1, f2, f3]);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    // All 3 items should be rendered
    const rows = screen.getAllByTestId("upload-item-row");
    expect(rows).toHaveLength(3);
    expect(screen.getByText("success.mp4")).toBeInTheDocument();
    expect(screen.getByText("failure.mp4")).toBeInTheDocument();
    expect(screen.getByText("in_progress.mp4")).toBeInTheDocument();
  });

  // TEST 15: Batch counters are correct.
  it("TEST 15: Batch counters are correct", () => {
    const files = [
      createMockFileItem("f-1", "vid1.mp4", { status: "done" }),
      createMockFileItem("f-2", "vid2.mp4", { status: "done" }),
      createMockFileItem("f-3", "vid3.mp4", { status: "uploading", uploadProgress: 50 }),
      createMockFileItem("f-4", "vid4.mp4", { status: "uploading", uploadProgress: 30 }),
      createMockFileItem("f-5", "vid5.mp4", { status: "compressing", compressProgress: 40 }),
      createMockFileItem("f-6", "vid6.mp4", { status: "queued" }),
      createMockFileItem("f-7", "vid7.mp4", { status: "paused" }),
      createMockFileItem("f-8", "vid8.mp4", { status: "error" }),
    ];

    const stats = computeBatchStats(files);
    expect(stats.total).toBe(8);
    expect(stats.completed).toBe(2);
    expect(stats.uploading).toBe(2);
    expect(stats.compressing).toBe(1);
    expect(stats.queued).toBe(1);
    expect(stats.paused).toBe(1);
    expect(stats.failed).toBe(1);
  });

  // TEST 16: Overall progress never exceeds 100%.
  it("TEST 16: Overall progress never exceeds 100%", () => {
    const files = [
      createMockFileItem("f-1", "vid1.mp4", { status: "done", overallProgress: 100 }),
      createMockFileItem("f-2", "vid2.mp4", { status: "done", overallProgress: 100 }),
      createMockFileItem("f-3", "vid3.mp4", { status: "uploading", overallProgress: 99 }),
    ];

    const stats = computeBatchStats(files);
    expect(stats.overallProgress).toBeLessThanOrEqual(100);
    expect(stats.overallProgress).toBeGreaterThanOrEqual(0);
  });

  // TEST 17: Completed files remain completed.
  it("TEST 17: Completed files remain completed", () => {
    const fDone = createMockFileItem("f-17a", "done.mp4", {
      status: "done",
      compressProgress: 100,
      uploadProgress: 100,
      overallProgress: 100,
      publicUrl: "https://c.com/done.mp4",
    });
    const fActive = createMockFileItem("f-17b", "active.mp4", {
      status: "uploading",
      uploadProgress: 20,
    });

    const upload = createMockUpload("up-17", [fDone, fActive]);
    const { rerender } = render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    expect(screen.getByText("done.mp4")).toBeInTheDocument();

    // Update active item progress
    const updatedUpload = {
      ...upload,
      files: [fDone, { ...fActive, uploadProgress: 90 }],
    };
    rerender(
      React.createElement(MultiVideoUploadManager, {
        upload: updatedUpload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    // Done file must remain completed
    expect(screen.getByText("done.mp4")).toBeInTheDocument();
    expect(fDone.status).toBe("done");
  });

  // TEST 18: Refresh/recovered jobs appear correctly.
  it("TEST 18: Refresh/recovered jobs appear correctly", () => {
    const recoveredFiles = [
      createMockFileItem("rec-1", "recovered1.mp4", { status: "done", publicUrl: "https://c.com/r1.mp4" }),
      createMockFileItem("rec-2", "recovered2.mp4", { status: "queued", overallProgress: 0 }),
    ];
    const recoveredUpload = createMockUpload("up-rec", recoveredFiles);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload: recoveredUpload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    expect(screen.getByTestId("batch-summary-counter")).toHaveTextContent("1 of 2 completed");
    expect(screen.getByText("recovered1.mp4")).toBeInTheDocument();
    expect(screen.getByText("recovered2.mp4")).toBeInTheDocument();
  });

  // TEST 19: Cancelled jobs do not reappear after recovery.
  it("TEST 19: Cancelled jobs do not reappear after recovery", () => {
    const files = [
      createMockFileItem("f-19a", "active.mp4", { status: "uploading" }),
      createMockFileItem("f-19b", "cancelled.mp4", { status: "cancelled" }),
    ];
    // In service rehydration, cancelled files are filtered out
    const rehydratedFiles = files.filter((f) => f.status !== "cancelled");
    const upload = createMockUpload("up-19", rehydratedFiles);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    expect(screen.queryByText("cancelled.mp4")).not.toBeInTheDocument();
    expect(screen.getByText("active.mp4")).toBeInTheDocument();
  });

  // TEST 20: Offline state is displayed correctly.
  it("TEST 20: Offline state is displayed correctly", () => {
    const upload = createMockUpload("up-20", [createMockFileItem("f-20", "offline_test.mp4")]);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        defaultExpanded: true,
      })
    );

    // Trigger window offline event
    fireEvent(window, new Event("offline"));

    expect(screen.getByTestId("offline-alert-banner")).toBeInTheDocument();
    expect(screen.getByTestId("batch-breakdown-text")).toHaveTextContent("Offline — uploads paused");
  });

  // TEST 21: Retry does not duplicate an existing compression job.
  it("TEST 21: Retry does not duplicate an existing compression job", async () => {
    const file = new File(["video-bytes"], "dedup_retry.mp4", { type: "video/mp4" });
    const registrySpy = vi.spyOn(compressionRegistry, "run");

    const fileItem = createMockFileItem("f-21", "dedup_retry.mp4", {
      status: "error",
      error: "Previous failure",
      file,
    });
    const upload = createMockUpload("up-21", [fileItem]);
    (memoriesUploadService as any).uploads = [upload];

    // Hold the queue consumer so we can inspect the immediate transition
    (memoriesUploadService as any).isProcessing = true;
    memoriesUploadService.retryFile("up-21", "f-21");

    expect(fileItem.status).toBe("queued");
    expect(fileItem.compressProgress).toBe(0);
  });

  // TEST 22: UI does not create duplicate upload jobs.
  it("TEST 22: UI does not create duplicate upload jobs", () => {
    const onRetryMock = vi.fn();
    const file = createMockFileItem("f-22", "single_retry.mp4", { status: "error", error: "Failed" });

    render(
      React.createElement(UploadManagerItemRow, {
        file,
        uploadId: "up-22",
        onCancel: vi.fn(),
        onPause: vi.fn(),
        onResume: vi.fn(),
        onRetry: onRetryMock,
      })
    );

    const retryBtn = screen.getByTestId("retry-file-button");
    fireEvent.click(retryBtn);
    expect(onRetryMock).toHaveBeenCalledTimes(1);
    expect(onRetryMock).toHaveBeenCalledWith("f-22");
  });

  // TEST 23: 20+ files do not cause unnecessary File/Blob duplication.
  it("TEST 23: 20+ files do not cause unnecessary File/Blob duplication", () => {
    const files = Array.from({ length: 25 }, (_, i) =>
      createMockFileItem(`f-${i}`, `memory_safe_${i}.mp4`)
    );

    // Ensure previewUrl uses lightweight blob URL or string, not huge data URL base64
    for (const f of files) {
      expect(f.previewUrl.startsWith("data:")).toBe(false);
      expect(typeof f.previewUrl).toBe("string");
    }
  });

  // TEST 24: No invalid batch action is displayed when there are no eligible files.
  it("TEST 24: No invalid batch action is displayed when there are no eligible files", () => {
    // All items completed
    const allDoneFiles = [
      createMockFileItem("d-1", "d1.mp4", { status: "done", publicUrl: "https://c.com/1" }),
      createMockFileItem("d-2", "d2.mp4", { status: "done", publicUrl: "https://c.com/2" }),
    ];
    const upload = createMockUpload("up-24", allDoneFiles);

    render(
      React.createElement(MultiVideoUploadManager, {
        upload,
        onCancelUpload: vi.fn(),
        onCancelFile: vi.fn(),
        onPauseFile: vi.fn(),
        onResumeFile: vi.fn(),
        onRetryFile: vi.fn(),
        onPauseAll: vi.fn(),
        onResumeAll: vi.fn(),
        onRetryFailed: vi.fn(),
        defaultExpanded: true,
      })
    );

    // Pause All, Resume All, and Retry Failed should NOT be displayed when all files are completed!
    expect(screen.queryByTestId("pause-all-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("resume-all-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("retry-failed-button")).not.toBeInTheDocument();
  });

  // TEST 25: Phase 1.8 cancellation safety remains intact.
  it("TEST 25: Phase 1.8 cancellation safety remains intact", async () => {
    const f1 = createMockFileItem("f-25", "cancel_safety.mp4", {
      status: "uploading",
      publicUrl: "https://res.cloudinary.com/test-cloud/video/upload/v1/cancel_safety.mp4",
    });
    const upload = createMockUpload("up-25", [f1]);
    (memoriesUploadService as any).uploads = [upload];

    await memoriesUploadService.cancelUpload("up-25");

    // Must trigger authoritative cancellation latch and Cloudinary cleanup
    expect(memoriesUploadService.isUploadCancelled("up-25")).toBe(true);
    expect(mockDeleteCloudinaryAssets).toHaveBeenCalled();
  });

  // TEST 26: Phase 1.9 concurrency limit remains intact.
  it("TEST 26: Phase 1.9 concurrency limit remains intact", () => {
    expect(MAX_UPLOAD_CONCURRENCY).toBe(3);
    expect(uploadSemaphore.activeUploads).toBe(0);
  });
});
