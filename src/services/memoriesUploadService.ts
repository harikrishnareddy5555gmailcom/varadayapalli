/**
 * memoriesUploadService.ts
 *
 * Persistent, background-resilient upload service for Village Memories.
 *
 * Key Capabilities:
 * 1. Monotonic Unified Progress (0-30% compress, 30-100% upload, never jumps backward).
 * 2. Survives page navigation and full browser reloads (IndexedDB storage).
 * 3. Commits each file's Cloudinary publicUrl immediately upon completion to avoid orphaned files.
 * 4. In-flight preview and playback of completed videos while remaining files finish.
 * 5. Single atomic Supabase commit once all files are successfully uploaded.
 */

import { supabase } from "./supabaseService";
import { uploadFile } from "./storageService";
import { compressImages } from "@/lib/imageCompression";
import { StatusCompressionService } from "@/features/status/services/StatusCompressionService";
import {
  UPLOAD_SAFE_CEILING_BYTES,
  CLOUDINARY_MAX_FILE_BYTES,
  hardwareSerializer,
} from "@/services/media/vmeService";
import { uploadSemaphore, MAX_UPLOAD_CONCURRENCY } from "./media/uploadSemaphore";
import { compressionRegistry } from "./media/compressionRegistry";
import {
  deleteCloudinaryAsset,
  deleteCloudinaryAssets,
  parseCloudinaryUrl,
} from "./cloudinaryDeleteService";
import { toast } from "sonner";
import { QueryClient } from "@tanstack/react-query";

export interface MemoryUploadFileItem {
  id: string;
  fileName: string;
  fileType: "image" | "video";
  fileSize: number;
  file?: File | Blob; // In-memory reference during active session
  previewUrl: string; // Blob ObjectURL or Cloudinary publicUrl
  status: "queued" | "compressing" | "uploading" | "done" | "error" | "paused" | "cancelled";
  compressProgress: number; // 0-100
  uploadProgress: number;   // 0-100
  overallProgress: number;  // 0-100 monotonic
  publicUrl?: string;       // Cloudinary URL once completed
  error?: string;
  originalSize: number;
  compressedSize?: number;
  speedInfo?: {
    speedMBs: number;
    etaSec: number | null;
  };
  hasCompression?: boolean;
  compressionDetails?: {
    originalBytes: number;
    compressedBytes: number;
    savingsPercent: number;
    outputWidth: number;
    outputHeight: number;
    outputFPS: number;
    actualVideoBitrate: number;
    qualityTier: string;
  };
}

export interface PendingMemoryUpload {
  id: string; // tempId
  villageId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  caption: string;
  locationTag?: string;
  createdAt: string;
  status: "uploading" | "completed" | "error" | "cancel_requested" | "cancelled";
  files: MemoryUploadFileItem[];
  supabaseMemoryId?: string; // ID of post once created in Supabase (progressive publishing)
}

// ─────────────────────────────────────────────────────────────────────────────
// INDEXED-DB PERSISTENCE LAYER
// ─────────────────────────────────────────────────────────────────────────────

const DB_NAME = "village_memories_upload_db";
const DB_VERSION = 1;
const STORE_NAME = "pending_memory_uploads";

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

async function persistUploadRecord(upload: PendingMemoryUpload): Promise<void> {
  if (upload.status === "cancelled") {
    await removeUploadRecord(upload.id);
    return;
  }

  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    // Preserve File/Blob in IndexedDB so uploads survive browser refresh and can be retried!
    const sanitizedFiles = upload.files.map((f) => ({
      id: f.id,
      fileName: f.fileName,
      fileType: f.fileType,
      fileSize: f.fileSize,
      file: f.publicUrl ? undefined : f.file, // Native Blob/File clone support in modern IndexedDB
      previewUrl: f.publicUrl || f.previewUrl,
      status: f.status,
      compressProgress: f.compressProgress,
      uploadProgress: f.uploadProgress,
      overallProgress: f.overallProgress,
      publicUrl: f.publicUrl,
      error: f.error,
      originalSize: f.originalSize,
      compressedSize: f.compressedSize,
      hasCompression: f.hasCompression,
    }));

    const sanitizedUpload = {
      ...upload,
      files: sanitizedFiles,
    };

    await new Promise<void>((resolve, reject) => {
      const req = store.put(sanitizedUpload);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("[MemoriesUploadService] Failed to persist to IndexedDB:", err);
  }
}

async function removeUploadRecord(id: string): Promise<void> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    await new Promise<void>((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("[MemoriesUploadService] Failed to delete record from IndexedDB:", err);
  }
}

async function loadPersistedUploads(): Promise<PendingMemoryUpload[]> {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    return new Promise((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON MEMORIES UPLOAD SERVICE
// ─────────────────────────────────────────────────────────────────────────────

type ServiceListener = (uploads: PendingMemoryUpload[]) => void;

class MemoriesUploadService {
  private uploads: PendingMemoryUpload[] = [];
  private listeners: Set<ServiceListener> = new Set();
  private abortMap: Map<string, AbortController> = new Map();
  private isProcessing = false;
  private queryClient: QueryClient | null = null;
  private cancelledUploadIds: Set<string> = new Set();
  private cancelledFileIds: Set<string> = new Set();

  constructor() {
    this.init();
  }

  public setQueryClient(qc: QueryClient) {
    this.queryClient = qc;
  }

  public isUploadCancelled(uploadId: string): boolean {
    return this.cancelledUploadIds.has(uploadId);
  }

  public isFileCancelled(fileId: string): boolean {
    return this.cancelledFileIds.has(fileId);
  }

  public resetForTest(): void {
    this.uploads = [];
    this.isProcessing = false;
    this.abortMap.clear();
    this.cancelledUploadIds.clear();
    this.cancelledFileIds.clear();
    uploadSemaphore.resetForTest();
    compressionRegistry.resetForTest();
    hardwareSerializer.resetForTest();
  }

  /**
   * Safely deletes a Cloudinary asset by URL, logging full diagnostic details.
   * Catches errors so that cleanup failures never disrupt or resurrect UX.
   */
  public async safeDeleteCloudinaryAsset(url: string, uploadId: string, fileId?: string): Promise<void> {
    if (!url || !url.includes("res.cloudinary.com")) return;
    try {
      const parsed = parseCloudinaryUrl(url);
      console.info(`[CLOUDINARY][CLEANUP][START] uploadId=${uploadId} fileId=${fileId || 'all'} cloudName=${parsed?.cloudName || 'unknown'} publicId=${parsed?.publicId || 'unknown'}`);
      await deleteCloudinaryAsset(url);
      console.info(`[CLOUDINARY][CLEANUP][SUCCESS] uploadId=${uploadId} fileId=${fileId || 'all'}`);
    } catch (err: any) {
      console.warn(`[CLOUDINARY][CLEANUP][FAILED] uploadId=${uploadId} fileId=${fileId || 'all'} error=${err?.message || 'Unknown'}`);
    }
  }

  /**
   * Batch deletes multiple Cloudinary assets by URL in a single call.
   */
  public async safeDeleteCloudinaryAssets(urls: string[], uploadId: string): Promise<void> {
    const valid = urls.filter((u) => u && typeof u === "string" && u.includes("res.cloudinary.com"));
    if (valid.length === 0) return;
    try {
      console.info(`[CLOUDINARY][CLEANUP_BATCH][START] uploadId=${uploadId} count=${valid.length}`);
      await deleteCloudinaryAssets(valid);
      console.info(`[CLOUDINARY][CLEANUP_BATCH][SUCCESS] uploadId=${uploadId} count=${valid.length}`);
    } catch (err: any) {
      console.warn(`[CLOUDINARY][CLEANUP_BATCH][FAILED] uploadId=${uploadId} count=${valid.length} error=${err?.message || 'Unknown'}`);
    }
  }

  /**
   * Safely soft-deletes a memory post using the application's existing soft-delete architecture:
   * 1. Attempts `soft_delete_memory` RPC.
   * 2. Falls back to updating `deleted_at`, `deleted_by`, `is_hidden = true`.
   * 3. Falls back to hard delete only if soft delete columns are missing.
   */
  public async softDeleteMemoryPost(memoryId: string, authorId?: string): Promise<void> {
    try {
      if (typeof (supabase as any)?.rpc === "function") {
        const { error: rpcError } = await (supabase as any).rpc("soft_delete_memory", {
          p_memory_id: memoryId,
        });
        if (!rpcError) {
          console.info(`[SUPABASE][SOFT_DELETE][SUCCESS] memoryId=${memoryId} via RPC`);
          return;
        }
      }

      // Fallback if RPC is missing or fails
      if (typeof (supabase as any)?.from === "function") {
        const { error: updateError } = await (supabase as any)
          .from("memories")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: authorId || null,
            is_hidden: true,
            is_featured: false,
          })
          .eq("id", memoryId);

        if (!updateError) {
          console.info(`[SUPABASE][SOFT_DELETE][SUCCESS] memoryId=${memoryId} via table update`);
          return;
        }

        // If soft delete columns are missing, fallback to delete
        console.warn(`[SUPABASE][SOFT_DELETE][FALLBACK_HARD] memoryId=${memoryId}`, updateError);
        await (supabase as any).from("memories").delete().eq("id", memoryId);
      }
    } catch (err) {
      console.warn("[MemoriesUploadService] Memory soft deletion error:", err);
    }
  }

  private async init() {
    // Rehydrate persisted uploads from IndexedDB
    const persisted = await loadPersistedUploads();
    if (persisted.length > 0) {
      // Clean up and ignore any records marked cancelled or cancel_requested so they never resurrect
      const validPersisted: PendingMemoryUpload[] = [];
      for (const u of persisted) {
        if (u.status === "cancelled" || u.status === "cancel_requested") {
          await removeUploadRecord(u.id);
        } else {
          validPersisted.push(u);
        }
      }

      this.uploads = validPersisted.map((u) => ({
        ...u,
        files: u.files
          .filter((f) => f.status !== "cancelled")
          .map((f) => {
            let preview = f.previewUrl;
            if (!f.publicUrl && f.file) {
              try {
                preview = URL.createObjectURL(f.file);
              } catch {}
            }
            return {
              ...f,
              file: f.file,
              previewUrl: preview,
              // If already has publicUrl, it is done; otherwise queue for upload
              status: f.publicUrl
                ? ("done" as const)
                : f.status === "done"
                ? ("done" as const)
                : ("queued" as const),
              overallProgress: f.publicUrl ? 100 : f.overallProgress || 0,
            };
          }),
      }));
      this.notify();
      this.processQueue();
    }

    // Auto-resume on online
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        this.uploads.forEach((u) => {
          if (this.isUploadCancelled(u.id) || u.status === "cancelled" || u.status === "cancel_requested") return;
          u.files.forEach((f) => {
            if (f.status === "paused") f.status = "queued";
          });
        });
        this.notify();
        this.processQueue();
      });

      window.addEventListener("offline", () => {
        this.uploads.forEach((u) => {
          u.files.forEach((f) => {
            if (["uploading", "compressing", "queued"].includes(f.status)) {
              this.pauseFileItem(u.id, f.id);
            }
          });
        });
        this.notify();
      });
    }
  }

  public subscribe(listener: ServiceListener): () => void {
    this.listeners.add(listener);
    listener([...this.uploads]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const snapshot = [...this.uploads];
    this.listeners.forEach((fn) => fn(snapshot));
  }

  /**
   * Calculates strictly monotonic overall progress from 0% to 100%.
   * 0% - 30%: Compression (if enabled)
   * 30% - 100%: Network Upload to Cloudinary
   * Guaranteed: never decreases or jumps backward!
   */
  public computeMonotonicProgress(file: MemoryUploadFileItem): number {
    if (file.status === "done") return 100;
    if (file.status === "error") return file.overallProgress || 0;

    let target = 0;
    if (file.hasCompression) {
      if (file.status === "compressing") {
        target = Math.round((file.compressProgress || 0) * 0.30);
      } else if (file.status === "uploading") {
        target = 30 + Math.round((file.uploadProgress || 0) * 0.70);
      }
    } else {
      target = Math.round(file.uploadProgress || 0);
    }

    const next = Math.max(file.overallProgress || 0, Math.min(99, target));
    file.overallProgress = next;
    return next;
  }

  /**
   * Enqueues a memory upload.
   */
  public async enqueueMemoryUpload(params: {
    villageId: string;
    authorId: string;
    authorName: string;
    authorAvatar: string | null;
    caption: string;
    locationTag?: string;
    files: Array<{ file: File; type: "image" | "video"; preview: string; isPreCompressed?: boolean }>;
    compressEnabled: boolean;
  }): Promise<string> {
    const uploadId = Math.random().toString(36).slice(2) + Date.now().toString(36);

    const fileItems: MemoryUploadFileItem[] = params.files.map((item) => {
      const isPreComp = !!item.isPreCompressed;
      return {
        id: Math.random().toString(36).slice(2) + Date.now().toString(36),
        fileName: item.file.name,
        fileType: item.type,
        fileSize: item.file.size,
        file: item.file,
        previewUrl: item.preview,
        status: "queued",
        compressProgress: isPreComp ? 100 : 0,
        uploadProgress: 0,
        overallProgress: 0,
        originalSize: item.file.size,
        hasCompression: params.compressEnabled && !isPreComp,
      };
    });

    const uploadRecord: PendingMemoryUpload = {
      id: uploadId,
      villageId: params.villageId,
      authorId: params.authorId,
      authorName: params.authorName,
      authorAvatar: params.authorAvatar,
      caption: params.caption,
      locationTag: params.locationTag,
      createdAt: new Date().toISOString(),
      status: "uploading",
      files: fileItems,
    };

    this.uploads.unshift(uploadRecord);
    this.notify();
    await persistUploadRecord(uploadRecord);

    this.processQueue();
    return uploadId;
  }

  /**
   * Queue processor that runs concurrently in the background
   */
  public async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      for (const upload of this.uploads) {
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          continue;
        }

        // Check if all files are already done
        const allDone = upload.files.length > 0 && upload.files.every((f) => f.status === "done" && !!f.publicUrl);
        if (allDone) {
          await this.commitToSupabase(upload);
          continue;
        }

        // Pipelined Producer-Consumer Queue:
        // Compression runs sequentially (1-by-1 on GPU for safety and thermal stability).
        // The instant ANY file finishes compressing, its Cloudinary network upload starts
        // immediately in the background while the compressor moves to the next video!
        const activeUploadPromises: Promise<void>[] = [];

        for (const fileItem of upload.files) {
          if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
            break;
          }

          if (
            fileItem.status === "done" ||
            fileItem.status === "error" ||
            fileItem.status === "paused" ||
            fileItem.status === "cancelled" ||
            this.isFileCancelled(fileItem.id)
          ) {
            continue;
          }

          // If file does not need compression or is already ready for upload
          if (!fileItem.hasCompression || fileItem.status === "uploading") {
            activeUploadPromises.push(this.uploadFileItem(upload, fileItem));
            continue;
          }

          // 1. Sequential GPU compression for this item
          await this.compressFileItem(upload, fileItem);

          // 2. Immediately start parallel network upload for this file if not cancelled
          if (
            fileItem.status === "uploading" &&
            !this.isUploadCancelled(upload.id) &&
            !this.isFileCancelled(fileItem.id) &&
            upload.status !== "cancel_requested" &&
            upload.status !== "cancelled"
          ) {
            activeUploadPromises.push(this.uploadFileItem(upload, fileItem));
          }
        }

        // Wait for all in-flight network uploads in this upload batch to settle
        await Promise.all(activeUploadPromises);

        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          continue;
        }

        // Check again after processing
        const finalAllDone = upload.files.length > 0 && upload.files.every((f) => f.status === "done" && !!f.publicUrl);
        if (finalAllDone) {
          await this.commitToSupabase(upload);
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Phase 1: Compresses a single file item (serialized on GPU to avoid device thermal/memory overload)
   */
  private async compressFileItem(upload: PendingMemoryUpload, fileItem: MemoryUploadFileItem): Promise<void> {
    if (this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
      fileItem.status = "cancelled";
      return;
    }

    if (!fileItem.file) {
      if (fileItem.publicUrl) {
        fileItem.status = "done";
        fileItem.overallProgress = 100;
        this.notify();
      }
      return;
    }

    if (!fileItem.hasCompression || fileItem.status === "uploading" || fileItem.status === "done") {
      fileItem.compressProgress = 100;
      fileItem.status = "uploading";
      this.computeMonotonicProgress(fileItem);
      this.notify();
      return;
    }

    let controller = this.abortMap.get(fileItem.id);
    if (!controller) {
      controller = new AbortController();
      this.abortMap.set(fileItem.id, controller);
    }

    try {
      fileItem.status = "compressing";
      fileItem.compressProgress = 1;
      this.computeMonotonicProgress(fileItem);
      this.notify();

      await new Promise((r) => setTimeout(r, 40));

      if (this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id) || controller.signal.aborted) {
        fileItem.status = "cancelled";
        return;
      }

      if (fileItem.fileType === "image") {
        const [cf] = await compressImages([fileItem.file as File], "memory");
        if (controller.signal.aborted || this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id)) {
          fileItem.status = "cancelled";
          throw new Error("Cancelled by user");
        }
        fileItem.file = cf;
        fileItem.compressedSize = cf.size;
      } else if (fileItem.fileType === "video") {
        const originalFileSize = fileItem.originalSize || fileItem.file?.size || 0;
        try {
          const vmeResult = await StatusCompressionService.compressVideo(
            fileItem.file as File,
            (pct) => {
              if (!controller!.signal.aborted && !this.isUploadCancelled(upload.id) && !this.isFileCancelled(fileItem.id)) {
                fileItem.compressProgress = Math.max(1, Math.min(99, pct));
                this.computeMonotonicProgress(fileItem);
                this.notify();
              }
            },
            controller.signal,
            undefined,
            undefined,
            "standard",
            fileItem.id
          );

          if (controller.signal.aborted || this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id)) {
            fileItem.status = "cancelled";
            throw new Error("Cancelled by user");
          }

          if (vmeResult.file && vmeResult.wasCompressed) {
            fileItem.file = vmeResult.file;
            fileItem.compressedSize = vmeResult.file.size;
            fileItem.hasCompression = true;
            fileItem.compressionDetails = (vmeResult as any).compressionDetails;
            console.info(`[VME][SELECTION]
jobId=${fileItem.id}
originalBytes=${originalFileSize}
compressedBytes=${vmeResult.file.size}
selectedFile=COMPRESSED
reason=COMPRESSED_SELECTED`);
          } else {
            // Uncompressed or compression skipped/fell back to original
            if (originalFileSize >= UPLOAD_SAFE_CEILING_BYTES) {
              console.error(`[UPLOAD][BLOCKED]
jobId=${fileItem.id}
originalBytes=${originalFileSize}
uploadBlockedReason=UPLOAD_BLOCKED_OVERSIZE: Original >= 90MB cannot be uploaded uncompressed`);
              throw new Error("This video could not be compressed safely for upload. Your original file was not uploaded. Please retry.");
            }
            console.info(`[VME][SELECTION]
jobId=${fileItem.id}
originalBytes=${originalFileSize}
compressedBytes=${originalFileSize}
selectedFile=ORIGINAL
reason=ORIGINAL_SELECTED_SAFE_UNDER_LIMIT`);
          }
        } catch (compressErr: any) {
          if (controller.signal.aborted || compressErr?.message === "Cancelled by user" || this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id)) {
            if (fileItem.status !== "paused") {
              fileItem.status = "cancelled";
            }
            throw compressErr;
          }
          if (originalFileSize >= UPLOAD_SAFE_CEILING_BYTES) {
            console.error(`[UPLOAD][BLOCKED]
jobId=${fileItem.id}
originalBytes=${originalFileSize}
uploadBlockedReason=UPLOAD_BLOCKED_OVERSIZE: ${compressErr?.message || 'Compression failed'}`);
            throw new Error("This video could not be compressed safely for upload. Your original file was not uploaded. Please retry.");
          }
          console.warn("[MemoriesUploadService] VME video compression skipped/failed for small video (<90MB), uploading original:", compressErr);
        }
      }

      if (this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id) || controller.signal.aborted) {
        if (fileItem.status !== "paused") {
          fileItem.status = "cancelled";
        }
        return;
      }

      fileItem.hasCompression = false;
      fileItem.compressProgress = 100;
      fileItem.status = "uploading";
      this.computeMonotonicProgress(fileItem);
      this.notify();
    } catch (err: any) {
      if (fileItem.status === "paused") {
        return;
      }
      if (err?.message === "Cancelled by user" || controller.signal.aborted || this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id)) {
        fileItem.status = "cancelled";
        return;
      }
      fileItem.status = "error";
      fileItem.error = err?.message || "Compression failed";
      this.notify();
      await persistUploadRecord(upload);
    }
  }

  /**
   * Phase 2: Uploads a single file item to Cloudinary (runs concurrently in background)
   */
  private async uploadFileItem(upload: PendingMemoryUpload, fileItem: MemoryUploadFileItem): Promise<void> {
    if (this.isUploadCancelled(upload.id) || this.isFileCancelled(fileItem.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
      fileItem.status = "cancelled";
      return;
    }

    if (!fileItem.file) {
      if (fileItem.publicUrl) {
        fileItem.status = "done";
        fileItem.overallProgress = 100;
        this.notify();
      }
      return;
    }

    if (fileItem.status === "done" && fileItem.publicUrl) {
      return;
    }

    let controller = this.abortMap.get(fileItem.id);
    if (!controller) {
      controller = new AbortController();
      this.abortMap.set(fileItem.id, controller);
    }

    let releasePermit: (() => void) | null = null;
    try {
      fileItem.status = "uploading";
      fileItem.uploadProgress = Math.max(1, fileItem.uploadProgress || 1);
      this.computeMonotonicProgress(fileItem);
      this.notify();

      // Acquire upload permit (limits simultaneous uploads to MAX_UPLOAD_CONCURRENCY = 3)
      releasePermit = await uploadSemaphore.acquire(controller.signal);

      if (
        this.isUploadCancelled(upload.id) ||
        this.isFileCancelled(fileItem.id) ||
        controller.signal.aborted ||
        upload.status === "cancel_requested" ||
        upload.status === "cancelled"
      ) {
        fileItem.status = "cancelled";
        return;
      }

      let publicUrl: string;
      const timeoutMs = fileItem.fileType === "video" ? 25 * 60 * 1000 : 4 * 60 * 1000;
      const timeout = window.setTimeout(() => controller!.abort(), timeoutMs);

      // MANDATORY FINAL SAFETY GATE: Enforce absolute Cloudinary limit and oversized original protection
      const currentBytes = fileItem.file?.size ?? fileItem.fileSize;
      const isOriginalFile = !fileItem.compressedSize || currentBytes === fileItem.originalSize;

      if (currentBytes >= CLOUDINARY_MAX_FILE_BYTES) {
        console.error(`[UPLOAD][BLOCKED]
jobId=${fileItem.id}
actualUploadBytes=${currentBytes}
uploadBlockedReason=UPLOAD_BLOCKED_OVERSIZE: Exceeds absolute Cloudinary 100MB limit`);
        throw new Error("This video could not be compressed safely for upload. Your original file was not uploaded. Please retry.");
      }

      if (currentBytes >= UPLOAD_SAFE_CEILING_BYTES) {
        console.error(`[UPLOAD][BLOCKED]
jobId=${fileItem.id}
actualUploadBytes=${currentBytes}
uploadBlockedReason=UPLOAD_BLOCKED_OVERSIZE: Attempted upload of file >= 90MB safe ceiling (isOriginal=${isOriginalFile})`);
        throw new Error("This video could not be compressed safely for upload. Your original file was not uploaded. Please retry.");
      }

      console.info(`[UPLOAD][START]
jobId=${fileItem.id}
actualUploadBytes=${currentBytes}`);

      try {
        publicUrl = await uploadFile(
          fileItem.file,
          (progress, speedInfo) => {
            if (!controller!.signal.aborted && !this.isUploadCancelled(upload.id) && !this.isFileCancelled(fileItem.id)) {
              fileItem.uploadProgress = Math.max(1, Math.min(99, progress));
              if (speedInfo) {
                fileItem.speedInfo = { speedMBs: speedInfo.speedMBs, etaSec: speedInfo.etaSec };
              }
              this.computeMonotonicProgress(fileItem);
              this.notify();
            }
          },
          controller.signal
        );

        if (
          fileItem.fileType === "video" &&
          publicUrl &&
          publicUrl.includes("/video/upload/") &&
          !/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(publicUrl)
        ) {
          const [base, query] = publicUrl.split("?");
          publicUrl = `${base}.mp4${query ? `?${query}` : ""}`;
        }
      } finally {
        window.clearTimeout(timeout);
      }

      // CRITICAL CHECKPOINT 1: Was this upload or file cancelled while in-flight?
      if (
        this.isUploadCancelled(upload.id) ||
        this.isFileCancelled(fileItem.id) ||
        controller.signal.aborted ||
        upload.status === "cancel_requested" ||
        upload.status === "cancelled"
      ) {
        console.info(`[UPLOAD][CANCELLED_POST_RESPONSE] uploadId=${upload.id} fileId=${fileItem.id} publicUrl=${publicUrl || 'none'}`);
        if (publicUrl) {
          await this.safeDeleteCloudinaryAsset(publicUrl, upload.id, fileItem.id);
        }
        fileItem.status = "cancelled";
        return;
      }

      fileItem.status = "done";
      fileItem.publicUrl = publicUrl;
      fileItem.uploadProgress = 100;
      fileItem.overallProgress = 100;
      fileItem.previewUrl = publicUrl;

      // CRITICAL CHECKPOINT 2: Final authoritative check right before progressive publishing
      if (
        this.isUploadCancelled(upload.id) ||
        this.isFileCancelled(fileItem.id) ||
        upload.status === "cancel_requested" ||
        upload.status === "cancelled"
      ) {
        console.info(`[UPLOAD][CANCELLED_PRE_PUBLISH] uploadId=${upload.id} fileId=${fileItem.id} publicUrl=${publicUrl}`);
        await this.safeDeleteCloudinaryAsset(publicUrl, upload.id, fileItem.id);
        fileItem.status = "cancelled";
        return;
      }

      await this.handleProgressivePublish(upload, fileItem);
      await persistUploadRecord(upload);
      this.notify();
    } catch (err: any) {
      if (fileItem.status === "paused") {
        return;
      }
      if (
        err?.message === "Cancelled by user" ||
        controller.signal.aborted ||
        this.isUploadCancelled(upload.id) ||
        this.isFileCancelled(fileItem.id) ||
        upload.status === "cancel_requested" ||
        upload.status === "cancelled"
      ) {
        fileItem.status = "cancelled";
        return;
      }
      const isNetworkIssue =
        (typeof navigator !== "undefined" && !navigator.onLine) ||
        /network|failed to fetch|err_name_not_resolved|disconnected|timeout|aborted/i.test(
          err?.message || ""
        );

      if (isNetworkIssue) {
        fileItem.status = "paused";
        fileItem.error = "Waiting for network";
      } else {
        fileItem.status = "error";
        fileItem.error = err?.message || "Upload failed";
      }
      this.notify();
      await persistUploadRecord(upload);
    } finally {
      if (releasePermit) {
        releasePermit();
      }
      this.abortMap.delete(fileItem.id);
    }
  }

  /**
   * Processes a single file item (compression + upload to Cloudinary) sequentially
   */
  private async processFileItem(upload: PendingMemoryUpload, fileItem: MemoryUploadFileItem): Promise<void> {
    await this.compressFileItem(upload, fileItem);
    if (fileItem.status === "uploading") {
      await this.uploadFileItem(upload, fileItem);
    }
  }

  /**
   * Progressive publishing: creates memory in Supabase on first uploaded file,
   * then appends subsequent finished media directly into the same post!
   */
  private async handleProgressivePublish(upload: PendingMemoryUpload, completedItem: MemoryUploadFileItem) {
    if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
      console.info(`[PUBLISH][BLOCKED] Upload ${upload.id} is cancelled. Skipping progressive publish.`);
      return;
    }
    if (this.isFileCancelled(completedItem.id) || completedItem.status === "cancelled") {
      return;
    }

    const readyUrls = upload.files
      .filter((f) => f.status === "done" && f.publicUrl && !this.isFileCancelled(f.id) && f.status !== "cancelled")
      .map((f) => f.publicUrl as string);

    if (readyUrls.length === 0) return;

    try {
      if (!upload.supabaseMemoryId) {
        // Double check right before DB write
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          return;
        }

        // First media file finished -> create the memory post immediately!
        const { data: insertedMemory, error } = await supabase
          .from("memories")
          .insert({
            village_id: upload.villageId,
            author_id: upload.authorId,
            caption: upload.caption || null,
            image_urls: readyUrls,
            location_tag: upload.locationTag || null,
          })
          .select(
            "id, caption, image_urls, location_tag, created_at, updated_at, author_id, is_featured, is_hidden, deleted_at, deleted_by"
          )
          .single();

        if (error) {
          console.warn("[MemoriesUploadService] Progressive initial publish failed:", error);
          return;
        }

        // Cancellation race guard: if cancelled while insert was awaiting, soft-delete immediately!
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          console.warn("[MemoriesUploadService] Cancelled while inserting post, rolling back memory:", insertedMemory.id);
          await this.softDeleteMemoryPost(insertedMemory.id, upload.authorId);
          return;
        }

        upload.supabaseMemoryId = insertedMemory.id;
        await persistUploadRecord(upload);

        // Optimistically update React Query feed cache so all local views show it instantly
        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) => {
            const nextMemory = {
              ...insertedMemory,
              profiles: {
                full_name: upload.authorName,
                avatar_url: upload.authorAvatar,
              },
              like_count: 0,
              comment_count: 0,
              user_liked: false,
              user_reaction: "❤️",
              liked_by: [],
            };
            return [nextMemory, ...(old ?? []).filter((m) => m.id !== nextMemory.id)];
          });
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }

        if (upload.files.length > 1) {
          toast.success("Post is now live! Remaining files uploading in background...", { duration: 3500 });
        }
      } else {
        // Subsequent media file finished -> append to the existing memory post!
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          return;
        }

        const { error } = await (supabase as any)
          .from("memories")
          .update({ image_urls: readyUrls })
          .eq("id", upload.supabaseMemoryId);

        if (error) {
          console.warn("[MemoriesUploadService] Progressive update failed:", error);
          return;
        }

        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) =>
            (old ?? []).map((m: any) =>
              m.id === upload.supabaseMemoryId ? { ...m, image_urls: readyUrls } : m
            )
          );
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }
      }
    } catch (err) {
      console.warn("[MemoriesUploadService] Progressive publish error:", err);
    }
  }

  /**
   * Finalizes the memory upload once all items are uploaded
   */
  private async commitToSupabase(upload: PendingMemoryUpload) {
    if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
      return;
    }
    if (upload.status === "completed") return;

    const activeFiles = upload.files.filter((f) => !this.isFileCancelled(f.id) && f.status !== "cancelled");
    if (activeFiles.length === 0) return;

    const mediaUrls = activeFiles.map((f) => f.publicUrl).filter(Boolean) as string[];
    if (mediaUrls.length !== activeFiles.length) return; // not all ready

    try {
      if (upload.supabaseMemoryId) {
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") return;

        // Ensure final URL list is updated
        await (supabase as any)
          .from("memories")
          .update({ image_urls: mediaUrls })
          .eq("id", upload.supabaseMemoryId);

        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) =>
            (old ?? []).map((m: any) =>
              m.id === upload.supabaseMemoryId ? { ...m, image_urls: mediaUrls } : m
            )
          );
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }
      } else {
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") return;

        const { data: insertedMemory, error } = await supabase
          .from("memories")
          .insert({
            village_id: upload.villageId,
            author_id: upload.authorId,
            caption: upload.caption || null,
            image_urls: mediaUrls,
            location_tag: upload.locationTag || null,
          })
          .select(
            "id, caption, image_urls, location_tag, created_at, updated_at, author_id, is_featured, is_hidden, deleted_at, deleted_by"
          )
          .single();

        if (error) throw error;

        // Cancellation race guard
        if (this.isUploadCancelled(upload.id) || upload.status === "cancel_requested" || upload.status === "cancelled") {
          await this.softDeleteMemoryPost(insertedMemory.id, upload.authorId);
          return;
        }

        upload.supabaseMemoryId = insertedMemory.id;

        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) => {
            const nextMemory = {
              ...insertedMemory,
              profiles: {
                full_name: upload.authorName,
                avatar_url: upload.authorAvatar,
              },
              like_count: 0,
              comment_count: 0,
              user_liked: false,
              user_reaction: "❤️",
              liked_by: [],
            };
            return [nextMemory, ...(old ?? []).filter((m) => m.id !== nextMemory.id)];
          });
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }
      }

      upload.status = "completed";

      // Purge from IndexedDB and state after completion
      await removeUploadRecord(upload.id);
      setTimeout(() => {
        this.uploads = this.uploads.filter((u) => u.id !== upload.id);
        this.notify();
      }, 2000);

      toast.success("All media uploaded to memory!", { duration: 3500 });
    } catch (err: any) {
      console.error("[MemoriesUploadService] Failed to commit memory to Supabase:", err);
      upload.status = "error";
      this.notify();
      toast.error(err?.message ?? "Failed to save memory to village");
    }
  }

  /**
   * Pauses an active file upload so another item can be prioritized
   */
  public async pauseFileItem(uploadId: string, fileId: string): Promise<void> {
    if (this.isUploadCancelled(uploadId)) return;

    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    const fileItem = upload.files.find((f) => f.id === fileId);
    if (!fileItem) return;

    fileItem.status = "paused";
    fileItem.error = undefined;

    const controller = this.abortMap.get(fileId);
    if (controller) {
      try {
        controller.abort();
      } catch {}
      this.abortMap.delete(fileId);
    }
    await persistUploadRecord(upload);
    this.notify();

    // Trigger queue so next queued file can start immediately!
    this.processQueue();
  }

  /**
   * Resumes a paused file upload
   */
  public async resumeFileItem(uploadId: string, fileId: string): Promise<void> {
    if (this.isUploadCancelled(uploadId)) return;

    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    const fileItem = upload.files.find((f) => f.id === fileId);
    if (!fileItem) return;

    fileItem.status = "queued";
    fileItem.error = undefined;
    await persistUploadRecord(upload);
    this.notify();

    this.processQueue();
  }

  /**
   * Cancels a single file within an upload without destroying the rest of the post.
   */
  public async cancelFileItem(uploadId: string, fileId: string): Promise<void> {
    // 1. Authoritative cancellation latch for this file item FIRST
    this.cancelledFileIds.add(fileId);

    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    const fileIndex = upload.files.findIndex((f) => f.id === fileId);
    if (fileIndex === -1) return;

    const fileItem = upload.files[fileIndex];
    fileItem.status = "cancelled";

    // 2. Abort compression / network upload controller
    const controller = this.abortMap.get(fileItem.id);
    if (controller) {
      try {
        controller.abort();
      } catch {}
      this.abortMap.delete(fileItem.id);
    }

    // 3. Revoke object URL preview if blob
    try {
      if (fileItem.previewUrl && fileItem.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(fileItem.previewUrl);
      }
    } catch {}

    // 4. Delete Cloudinary asset if already uploaded
    if (fileItem.publicUrl && typeof fileItem.publicUrl === "string" && fileItem.publicUrl.includes("res.cloudinary.com")) {
      await this.safeDeleteCloudinaryAsset(fileItem.publicUrl, uploadId, fileId);
    }

    // 5. Remove the file item from the upload's files list
    upload.files.splice(fileIndex, 1);

    // 6. Edge Case: If no files remain in this upload
    if (upload.files.length === 0) {
      if (upload.supabaseMemoryId && !upload.caption?.trim()) {
        await this.softDeleteMemoryPost(upload.supabaseMemoryId, upload.authorId);
        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) =>
            (old ?? []).filter((m) => m.id !== upload.supabaseMemoryId)
          );
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }
      }
      this.uploads = this.uploads.filter((u) => u.id !== uploadId);
      this.notify();
      await removeUploadRecord(uploadId);
      toast.info("Upload cancelled (no remaining files)");
      return;
    }

    // 7. If post is already live in Supabase, update its image_urls (excluding the cancelled one)
    if (upload.supabaseMemoryId) {
      const remainingReadyUrls = upload.files
        .filter((f) => f.status === "done" && f.publicUrl && !this.isFileCancelled(f.id) && f.status !== "cancelled")
        .map((f) => f.publicUrl as string);

      try {
        await (supabase as any)
          .from("memories")
          .update({ image_urls: remainingReadyUrls })
          .eq("id", upload.supabaseMemoryId);

        if (this.queryClient) {
          this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) =>
            (old ?? []).map((m: any) =>
              m.id === upload.supabaseMemoryId ? { ...m, image_urls: remainingReadyUrls } : m
            )
          );
          this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
        }
      } catch {}
    }

    // 8. Persist updated record in IndexedDB and notify UI
    await persistUploadRecord(upload);
    this.notify();
    toast.info(`Removed ${fileItem.fileType === "video" ? "video" : "file"} from upload`);

    // 9. Edge Case: If all remaining files are already finished ("done"), trigger commit!
    const allRemainingDone = upload.files.every((f) => f.status === "done" && !!f.publicUrl);
    if (allRemainingDone) {
      await this.commitToSupabase(upload);
    } else {
      this.processQueue();
    }
  }

  /**
   * Discards an entire pending memory upload
   */
  public async cancelUpload(uploadId: string): Promise<void> {
    // 1. Authoritative cancellation latch FIRST: Idempotent check
    this.cancelledUploadIds.add(uploadId);

    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) {
      // Still ensure cleanup from IndexedDB if already removed or duplicate cancel
      await removeUploadRecord(uploadId);
      return;
    }

    upload.status = "cancel_requested";
    this.notify();

    // 2. Abort all active controllers and mark all files cancelled
    const completedUrlsToClean: string[] = [];

    upload.files.forEach((f) => {
      this.cancelledFileIds.add(f.id);
      f.status = "cancelled";

      if (f.publicUrl && typeof f.publicUrl === "string" && f.publicUrl.includes("res.cloudinary.com")) {
        completedUrlsToClean.push(f.publicUrl);
      }

      const controller = this.abortMap.get(f.id);
      if (controller) {
        try {
          controller.abort();
        } catch {}
        this.abortMap.delete(f.id);
      }
      try {
        if (f.previewUrl && f.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(f.previewUrl);
        }
      } catch {}
    });

    // 3. Clean up Cloudinary assets that already completed upload
    if (completedUrlsToClean.length > 0) {
      await this.safeDeleteCloudinaryAssets(completedUrlsToClean, uploadId);
    }

    // 4. Soft-delete memory in Supabase if it was already partially published
    if (upload.supabaseMemoryId) {
      await this.softDeleteMemoryPost(upload.supabaseMemoryId, upload.authorId);
      if (this.queryClient) {
        this.queryClient.setQueryData<any[]>(["memories", upload.villageId], (old) =>
          (old ?? []).filter((m) => m.id !== upload.supabaseMemoryId)
        );
        this.queryClient.invalidateQueries({ queryKey: ["memories", upload.villageId] });
      }
    }

    // 5. Finalize cancelled state and clean local store
    upload.status = "cancelled";
    this.uploads = this.uploads.filter((u) => u.id !== uploadId);
    this.notify();
    await removeUploadRecord(uploadId);
    toast.info("Upload discarded");
  }

  /**
   * Retries a specific failed file
   */
  public retryFile(uploadId: string, fileId: string) {
    if (this.isUploadCancelled(uploadId)) {
      toast.error("Upload has been cancelled");
      return;
    }

    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    const file = upload.files.find((f) => f.id === fileId);
    if (!file) return;

    if (!file.file && !file.publicUrl) {
      toast.error("Original file unavailable. Please discard and re-select.");
      return;
    }

    this.cancelledFileIds.delete(fileId);
    file.status = "queued";
    file.error = undefined;
    file.compressProgress = 0;
    file.uploadProgress = 0;
    file.overallProgress = 0;

    this.notify();
    persistUploadRecord(upload);
    this.processQueue();
  }

  /**
   * Batch pauses all active/queued items in an upload batch
   */
  public async pauseAll(uploadId: string): Promise<void> {
    if (this.isUploadCancelled(uploadId)) return;
    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    for (const f of upload.files) {
      if (["uploading", "compressing", "queued"].includes(f.status)) {
        await this.pauseFileItem(uploadId, f.id);
      }
    }
  }

  /**
   * Batch resumes all paused items in an upload batch
   */
  public async resumeAll(uploadId: string): Promise<void> {
    if (this.isUploadCancelled(uploadId)) return;
    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    for (const f of upload.files) {
      if (f.status === "paused") {
        await this.resumeFileItem(uploadId, f.id);
      }
    }
  }

  /**
   * Batch retries all failed items in an upload batch
   */
  public retryFailed(uploadId: string): void {
    if (this.isUploadCancelled(uploadId)) return;
    const upload = this.uploads.find((u) => u.id === uploadId);
    if (!upload) return;

    for (const f of upload.files) {
      if (f.status === "error") {
        this.retryFile(uploadId, f.id);
      }
    }
  }
}

export const memoriesUploadService = new MemoriesUploadService();
