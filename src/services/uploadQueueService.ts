/**
 * uploadQueueService.ts
 *
 * Persistent status upload queue using IndexedDB.
 * Manages uploads through states: queued, preparing, compressing, uploading, processing, publishing, completed, failed, paused.
 * Automatically recovers on app restart, network reconnection, or login/logout.
 *
 * Features:
 * - Auto-retry on transient failures (up to 3 attempts, exponential backoff)
 * - Real-time upload speed (MB/s) and ETA
 * - Instant React query invalidation on job completion
 * - Stuck job recovery after page reload
 */

import { supabase } from "./supabaseService";
import { uploadFile } from "./storageService";
import { compressVideoSilent, mergeImageAndAudioToVideo } from "./videoProcessor";
import { toast } from "sonner";

export interface UploadSpeedInfo {
  speedMBs: number;
  etaSec: number | null;
  loadedBytes: number;
  totalBytes: number;
}

export interface QueueItem {
  id: string;
  userId: string;
  villageId: string;
  content: string;
  mediaFile: File | null;
  mediaType: "image" | "video" | "audio" | null;
  trimStart?: number;
  trimEnd?: number;
  // Announcement / Pin details
  isAnnouncement: boolean;
  isEmergency: boolean;
  priorityLevel: number;
  isPinned: boolean;
  pinPriority: number;
  pinUntil: string | null;
  highlightColor: string | null;
  adminVerified: boolean;
  // Privacy configuration
  privacyType: "everyone" | "village_only" | "friends_only" | "custom_exclude" | "admin_only" | "family_only";
  excludedUserIds: string[];
  // Progress states
  status: "queued" | "preparing" | "compressing" | "uploading" | "processing" | "publishing" | "completed" | "failed" | "paused";
  progress: number;
  compressProgress: number;
  error?: string;
  retryCount: number;
  createdAt: string;
  durationHours: number;
  quality?: "standard" | "hd";
  audioFile?: File | null;
  // Speed info (runtime only, not persisted)
  speedInfo?: UploadSpeedInfo;
  compressionCompleted?: boolean;
  uploadedBytes?: number;
  uploadId?: string;
}

const DB_NAME = "village_status_upload_queue";
const DB_VERSION = 2; // bumped for retryCount field
const STORE_NAME = "upload_jobs";
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 2000;

// ── In-memory file cache (cleared on app restart/reload) ─────────────────────
const inMemoryFiles = new Map<string, File>();
const inMemoryAudioFiles = new Map<string, File>();

let dbInstance: IDBDatabase | null = null;

function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      // Migration: add retryCount column to existing items
      if (event.oldVersion < 2) {
        // No structural change needed — retryCount defaults to 0 when read
      }
    };
    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(dbInstance);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function saveQueueItem(item: QueueItem): Promise<void> {
  // Store files in-memory before persisting metadata
  if (item.mediaFile) {
    inMemoryFiles.set(item.id, item.mediaFile);
  }
  if (item.audioFile) {
    inMemoryAudioFiles.set(item.id, item.audioFile);
  }

  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const getReq = store.get(item.id);
    getReq.onsuccess = () => {
      const existing = getReq.result;

      // If the item was deleted (cancelled), don't resurrect it
      if (!existing && !["queued", "preparing"].includes(item.status)) {
        resolve();
        return;
      }

      // If the item was explicitly paused, don't overwrite it with active statuses
      if (existing && existing.status === "paused" && ["compressing", "uploading"].includes(item.status)) {
        resolve();
        return;
      }

      // Don't persist raw binary files and runtime speedInfo to IndexedDB
      const { speedInfo: _drop, mediaFile: _dropFile, audioFile: _dropAudio, ...persistItem } = item as any;
      const putReq = store.put(persistItem);
      putReq.onsuccess = () => {
        resolve();
        notifyListeners();
      };
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function getQueueItem(id: string): Promise<QueueItem | null> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const item = req.result ?? null;
      if (item) {
        if (item.retryCount === undefined) item.retryCount = 0;
        // Restore from memory
        item.mediaFile = inMemoryFiles.get(item.id) || null;
        item.audioFile = inMemoryAudioFiles.get(item.id) || null;
      }
      resolve(item);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllQueueItems(): Promise<QueueItem[]> {
  try {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const sorted = (req.result ?? []) as QueueItem[];
        sorted.forEach((item) => {
          if (item.retryCount === undefined) item.retryCount = 0;
          // Restore from memory
          item.mediaFile = inMemoryFiles.get(item.id) || null;
          item.audioFile = inMemoryAudioFiles.get(item.id) || null;
        });
        sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        resolve(sorted);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn("Failed to open IndexedDB", e);
    return [];
  }
}

export async function deleteQueueItem(id: string): Promise<void> {
  // Clear files from memory
  inMemoryFiles.delete(id);
  inMemoryAudioFiles.delete(id);

  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => {
      resolve();
      notifyListeners();
    };
    req.onerror = () => reject(req.error);
  });
}

// ── In-memory speed info map (runtime-only, not in IndexedDB) ─────────────────
const speedInfoMap = new Map<string, UploadSpeedInfo>();

export function getSpeedInfo(id: string): UploadSpeedInfo | undefined {
  return speedInfoMap.get(id);
}

// Event System to notify react state changes
type Listener = (items: QueueItem[]) => void;
const listeners = new Set<Listener>();

export function subscribeToQueue(listener: Listener): () => void {
  listeners.add(listener);
  getAllQueueItems().then((items) => {
    // Attach runtime speed info before notifying
    items.forEach((item) => {
      const si = speedInfoMap.get(item.id);
      if (si) (item as any).speedInfo = si;
    });
    listener(items);
  });
  return () => {
    listeners.delete(listener);
  };
}

async function notifyListeners() {
  const items = await getAllQueueItems();
  // Attach runtime speed info
  items.forEach((item) => {
    const si = speedInfoMap.get(item.id);
    if (si) (item as any).speedInfo = si;
  });
  listeners.forEach((listener) => {
    try {
      listener(items);
    } catch (e) {
      console.error("Queue listener error", e);
    }
  });
}

// Processing Queue Manager
let abortControllers = new Map<string, AbortController>();

export async function addToUploadQueue(
  userId: string,
  villageId: string,
  content: string,
  mediaFile: File | null,
  options: {
    trimStart?: number;
    trimEnd?: number;
    isAnnouncement: boolean;
    isEmergency: boolean;
    priorityLevel: number;
    isPinned: boolean;
    pinPriority: number;
    pinUntil: string | null;
    highlightColor: string | null;
    adminVerified: boolean;
    privacyType: "everyone" | "village_only" | "friends_only" | "custom_exclude" | "admin_only" | "family_only";
    excludedUserIds: string[];
    durationHours: number;
    quality?: "standard" | "hd";
    audioFile?: File | null;
  }
): Promise<string> {
  const mediaType = mediaFile
    ? (mediaFile.type.startsWith("video/")
        ? "video"
        : mediaFile.type.startsWith("audio/")
        ? "audio"
        : "image")
    : null;

  const item: QueueItem = {
    id: Math.random().toString(36).substring(2) + Date.now().toString(),
    userId,
    villageId,
    content,
    mediaFile,
    mediaType,
    trimStart: options.trimStart,
    trimEnd: options.trimEnd,
    isAnnouncement: options.isAnnouncement,
    isEmergency: options.isEmergency,
    priorityLevel: options.priorityLevel,
    isPinned: options.isPinned,
    pinPriority: options.pinPriority,
    pinUntil: options.pinUntil,
    highlightColor: options.highlightColor,
    adminVerified: options.adminVerified,
    privacyType: options.privacyType,
    excludedUserIds: options.excludedUserIds,
    status: "queued",
    progress: 0,
    compressProgress: 0,
    retryCount: 0,
    createdAt: new Date().toISOString(),
    durationHours: options.durationHours,
    quality: options.quality,
    audioFile: options.audioFile,
  };

  if (mediaFile) inMemoryFiles.set(item.id, mediaFile);
  if (options.audioFile) inMemoryAudioFiles.set(item.id, options.audioFile);

  await saveQueueItem(item);
  triggerQueueProcessing();
  return item.id;
}

export async function pauseQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item) return;

  // ONLY abort the active network upload.
  // For compression, we pause the elements in-place without throwing abort exceptions!
  if (item.status === "uploading") {
    const ctrl = abortControllers.get(id);
    if (ctrl) {
      ctrl.abort();
      abortControllers.delete(id);
    }
  }

  item.status = "paused";
  await saveQueueItem(item);
  triggerQueueProcessing();
}

export async function resumeQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item) return;

  item.status = "queued";
  item.error = undefined;
  item.retryCount = 0;
  await saveQueueItem(item);
  triggerQueueProcessing();
}

export async function cancelQueueItem(id: string): Promise<void> {
  await deleteQueueItem(id);
  speedInfoMap.delete(id);
  const ctrl = abortControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    abortControllers.delete(id);
  }
  triggerQueueProcessing();
}

export async function retryQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item || item.status !== "failed") return;

  // If the media file blob is gone (page was refreshed), we can't retry media uploads
  if (item.mediaType && (!item.mediaFile || item.mediaFile.size === 0)) {
    toast.error("Cannot retry — original file is no longer available. Please re-upload.");
    return;
  }

  item.status = "queued";
  item.progress = 0;
  item.compressProgress = 0;
  item.error = undefined;
  item.retryCount = 0;
  await saveQueueItem(item);
  triggerQueueProcessing();
}

export function triggerQueueProcessing(): void {
  if (typeof navigator !== "undefined" && !navigator.onLine) return; // offline
  processQueue().catch((e) => console.error("Error running upload queue processing", e));
}

export async function recoverStuckJobs(): Promise<void> {
  const items = await getAllQueueItems();
  let recovered = false;
  for (const item of items) {
    if (["preparing", "compressing", "uploading", "processing", "publishing"].includes(item.status)) {
      // File blobs cannot survive a page reload — if file is gone, fail the job
      if (item.mediaFile === null || item.mediaFile === undefined || item.mediaFile.size === 0) {
        if (!item.mediaType) {
          // Text-only status — can re-queue safely
          item.status = "queued";
          item.progress = 0;
          item.compressProgress = 0;
        } else {
          // Had a media file but it's gone — cannot resume
          item.status = "failed";
          item.error = "Upload interrupted — file unavailable. Please re-post.";
        }
      } else {
        // File is still available (same session) — re-queue from start
        item.status = "queued";
        item.progress = 0;
        item.compressProgress = 0;
      }
      await saveQueueItem(item);
      recovered = true;
    }
  }
  if (recovered) triggerQueueProcessing();
}

// ── Client-side cleanup trigger: called on app startup ───────────────────────
// Triggers the edge function to delete expired statuses from Cloudinary+DB.
// This is a best-effort fallback for when pg_cron is not available.
let lastClientCleanupMs = 0;
const CLIENT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export async function triggerClientSideCleanup(): Promise<void> {
  const now = Date.now();
  if (now - lastClientCleanupMs < CLIENT_CLEANUP_INTERVAL_MS) return;
  lastClientCleanupMs = now;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    // Only admins can call this; ignore errors silently
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/village-status-cleanup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: "{}",
    });
  } catch {
    // Best-effort, ignore failures
  }
}

// Automatically subscribe to network and visibility changes
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    triggerQueueProcessing();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      triggerQueueProcessing();
    }
  });
}

// ─── Smart Parallel Upload Engine ────────────────────────────────────────────
// Each file gets its OWN independent compress+upload pipeline running in parallel.
// Concurrency limits per type to avoid CPU/network congestion:
//   Images (Web Worker compress + upload): up to 4 parallel
//   Videos that need re-encode (trim / >95MB): max 1 at a time (CPU-bound canvas)
//   Videos direct upload (no trim, <95MB):  up to 3 parallel (pure network)
const MAX_CONCURRENT_IMAGES = 4;
const MAX_CONCURRENT_VIDEO_DIRECT = 3;
const MAX_CONCURRENT_VIDEO_ENCODE = 1;

const activeUploads = new Set<string>();
// Track which jobs currently running need re-encoding
const activeEncodingJobs = new Set<string>();

function getAvailableSlots(queuedItems: QueueItem[]): QueueItem[] {
  const toStart: QueueItem[] = [];
  const currentImageUploads = [...activeUploads].filter(id => {
    // We track type via a side map
    return activeJobTypes.get(id) === "image";
  }).length;
  const currentVideoDirectUploads = [...activeUploads].filter(id => {
    return activeJobTypes.get(id) === "video_direct";
  }).length;
  const currentVideoEncodeUploads = activeEncodingJobs.size;

  for (const item of queuedItems) {
    if (activeUploads.has(item.id)) continue;

    const needsEncode = item.mediaType === "video" &&
      ((item.trimStart != null && item.trimStart > 0) || (item.trimEnd != null && item.trimEnd > 0) || (item.mediaFile?.size ?? 0) >= 95 * 1024 * 1024);

    if (item.mediaType === "image" || (item.mediaType === "image" && item.audioFile)) {
      if (currentImageUploads + toStart.filter(j => j.mediaType === "image").length < MAX_CONCURRENT_IMAGES) {
        toStart.push(item);
      }
    } else if (needsEncode) {
      if (currentVideoEncodeUploads + toStart.filter(j => (j as any)._needsEncode).length < MAX_CONCURRENT_VIDEO_ENCODE) {
        (item as any)._needsEncode = true;
        toStart.push(item);
      }
    } else {
      // Direct video or audio upload
      if (currentVideoDirectUploads + toStart.filter(j => j.mediaType === "video" && !(j as any)._needsEncode).length < MAX_CONCURRENT_VIDEO_DIRECT) {
        toStart.push(item);
      }
    }
  }
  return toStart;
}

// Side map to track the type of each active job for slot calculation
const activeJobTypes = new Map<string, "image" | "video_direct" | "video_encode">();

async function processQueue() {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return;
  }

  try {
    const items = await getAllQueueItems();
    const queuedItems = items.filter((item) => item.status === "queued" && !activeUploads.has(item.id));

    if (queuedItems.length === 0) return;

    const itemsToStart = getAvailableSlots(queuedItems);

    itemsToStart.forEach((item) => {
      activeUploads.add(item.id);
      // Register job type for slot tracking
      const needsEncode = (item as any)._needsEncode;
      if (item.mediaType === "image") {
        activeJobTypes.set(item.id, "image");
      } else if (needsEncode) {
        activeJobTypes.set(item.id, "video_encode");
        activeEncodingJobs.add(item.id);
      } else {
        activeJobTypes.set(item.id, "video_direct");
      }
      runUploadJob(item)
        .catch((err) => {
          console.error("Queue job error", err);
        })
        .finally(() => {
          activeUploads.delete(item.id);
          activeJobTypes.delete(item.id);
          activeEncodingJobs.delete(item.id);
          triggerQueueProcessing();
        });
    });
  } catch (err) {
    console.error("Queue processing error", err);
  }
}

// Core processing runner for a single item
async function runUploadJob(item: QueueItem) {
  const abortCtrl = new AbortController();
  abortControllers.set(item.id, abortCtrl);

  try {
    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 1. Preparing
    item.status = "preparing";
    await saveQueueItem(item);

    let finalFile = item.mediaFile;
    let finalPreviewUrl: string | null = null;

    if (item.mediaFile) {
      if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

      // 2. Dynamic Slicing and Compression
      if (!item.compressionCompleted) {
        item.status = "compressing";
        item.compressProgress = 0;
        await saveQueueItem(item);

        if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

        if (item.mediaType === "image" && item.audioFile) {
          // Image + background music → merge into video (unavoidable encode)
          try {
            let lastMergeUpdate = 0;
            const mergedFile = await mergeImageAndAudioToVideo(
              item.mediaFile,
              item.audioFile,
              async (progress) => {
                const now = Date.now();
                if (now - lastMergeUpdate >= 100 || progress === 100) {
                  lastMergeUpdate = now;
                  item.compressProgress = progress;
                  await saveQueueItem(item);
                }
              },
              abortCtrl.signal,
              item.id
            );
            finalFile = mergedFile;
            item.mediaFile = mergedFile;
            item.mediaType = "video";
            item.compressionCompleted = true;
            await saveQueueItem(item);
          } catch (e: any) {
            if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
              throw new Error("Cancelled by user");
            }
            console.warn("Background music merging failed", e);
          }
        } else if (item.mediaType === "image") {
          try {
            const { compressImage } = await import("../lib/imageCompression");
            const compressedFile = await compressImage(item.mediaFile!, "status");
            finalFile = compressedFile;
            item.mediaFile = compressedFile;
            item.compressionCompleted = true;
            await saveQueueItem(item);
          } catch (e: any) {
            console.warn("Image compression failed, using original", e);
          }
        } else if (item.mediaType === "video") {
          // WhatsApp-speed: ONLY re-encode if trim was requested OR file exceeds Cloudinary limit
          const hasTrim = (item.trimStart != null && item.trimStart > 0) || (item.trimEnd != null && item.trimEnd > 0);
          const mustCompress = item.mediaFile.size >= 95 * 1024 * 1024;

          if (hasTrim || mustCompress) {
            try {
              let lastCompressUpdate = 0;
              const { file: compressedFile } = await compressVideoSilent(
                item.mediaFile,
                async (progress) => {
                  const now = Date.now();
                  if (now - lastCompressUpdate >= 100 || progress === 100) {
                    lastCompressUpdate = now;
                    item.compressProgress = progress;
                    await saveQueueItem(item);
                  }
                },
                abortCtrl.signal,
                item.trimStart,
                item.trimEnd,
                item.quality,
                item.id
              );
              finalFile = compressedFile;
              item.mediaFile = compressedFile;
              item.compressionCompleted = true;
              await saveQueueItem(item);
            } catch (e: any) {
              if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
                throw new Error("Cancelled by user");
              }
              console.warn("Video compression failed, falling back to original file", e);
            }
          }
        }
      } else {
        // Skipped because compression completed previously
        item.compressProgress = 100;
        await saveQueueItem(item);
      }

      item.compressProgress = 100;
      await saveQueueItem(item);

      if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

      // 3. Uploading (with speed tracking & offset resumption)
      item.status = "uploading";
      item.progress = item.progress || 0;
      await saveQueueItem(item);

      try {
        let lastUploadUpdate = 0;
        finalPreviewUrl = await uploadFile(
          finalFile!,
          async (progress, speedInfo) => {
            const now = Date.now();
            if (now - lastUploadUpdate >= 100 || progress === 100) {
              lastUploadUpdate = now;
              item.progress = progress;
              // Store speed info in runtime map (not persisted)
              if (speedInfo) {
                speedInfoMap.set(item.id, speedInfo);
                // Persist resumption details
                item.uploadedBytes = speedInfo.loadedBytes;
                if (speedInfo.uploadId) {
                  item.uploadId = speedInfo.uploadId;
                }
              }
              await saveQueueItem(item);
            }
          },
          abortCtrl.signal,
          item.uploadedBytes,
          item.uploadId
        );
      } catch (e: any) {
        if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
          throw new Error("Cancelled by user");
        }
        throw e;
      }

      // Clear speed info after upload
      speedInfoMap.delete(item.id);
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 4. Processing / Publishing
    item.status = "processing";
    await saveQueueItem(item);

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    item.status = "publishing";
    await saveQueueItem(item);

    // Attach trim parameters to preview URL as query parameters
    if (finalPreviewUrl && item.mediaType === "video" && (item.trimStart !== undefined || item.trimEnd !== undefined)) {
      try {
        const urlObj = new URL(finalPreviewUrl);
        if (item.trimStart !== undefined && item.trimStart > 0) {
          urlObj.searchParams.set("trim_start", String(item.trimStart));
        }
        if (item.trimEnd !== undefined) {
          urlObj.searchParams.set("trim_end", String(item.trimEnd));
        }
        finalPreviewUrl = urlObj.toString();
      } catch (e) {
        console.warn("Failed to append trim parameters to URL", e);
      }
    }

    const compositeBackground = `font-sans|linear-gradient(135deg, #128c7e, #075e54)`;
    const hours = item.durationHours || 24;
    const expiresAt = new Date(Date.now() + Math.max(1, hours) * 60 * 60 * 1000).toISOString();

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    const { data: statusPost, error: insertError } = await (supabase as any)
      .from("village_statuses")
      .insert({
        village_id: item.villageId,
        author_id: item.userId,
        content: item.content || null,
        media_url: finalPreviewUrl,
        media_type: item.mediaType,
        background: compositeBackground,
        author_is_secret: false,
        expires_at: expiresAt,
        is_announcement: item.isAnnouncement,
        is_emergency: item.isEmergency,
        priority_level: item.priorityLevel,
        is_pinned: item.isPinned,
        pin_priority: item.pinPriority,
        pin_until: item.pinUntil,
        highlight_color: item.highlightColor,
        admin_verified: item.adminVerified,
      })
      .select("id")
      .single();

    if (insertError) throw insertError;

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // Insert hidden users if custom privacy setup
    if (item.privacyType === "custom_exclude" && item.excludedUserIds.length > 0) {
      const hiddenRows = item.excludedUserIds.map((hiddenUserId) => ({
        status_id: statusPost.id,
        user_id: hiddenUserId,
      }));
      const { error: hiddenError } = await (supabase as any)
        .from("village_status_hidden_users")
        .insert(hiddenRows);
      if (hiddenError) throw hiddenError;
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // Insert mentions
    const mentions = extractMentions(item.content);
    if (mentions.length > 0) {
      const { data: profiles } = await (supabase as any)
        .from("profiles")
        .select("user_id, full_name")
        .eq("village_id", item.villageId);

      const mentionedIds = (profiles ?? [])
        .filter((p: any) => mentions.includes(p.full_name?.replace(/\s+/g, "")))
        .map((p: any) => p.user_id);

      if (mentionedIds.length > 0) {
        const mentionRows = mentionedIds.map((mId: string) => ({
          status_id: statusPost.id,
          mentioned_user_id: mId,
        }));
        await (supabase as any).from("village_status_mentions").insert(mentionRows);
      }
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 5. Completed — fire a DOM event so VillageStatusBar can instantly refresh
    item.status = "completed";
    item.progress = 100;
    await saveQueueItem(item);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("village-status-uploaded", {
        detail: { villageId: item.villageId, statusId: statusPost.id },
      }));
    }

    // Remove from queue after a short delay so UI can show "Done ✓"
    setTimeout(() => deleteQueueItem(item.id).catch(() => {}), 5000);

  } catch (error: any) {
    console.error("Upload job failed", error);
    speedInfoMap.delete(item.id);

    if (error?.message === "Cancelled by user" || abortCtrl.signal.aborted) {
      return;
    }

    // Auto-retry logic
    const retryCount = (item.retryCount ?? 0) + 1;
    const isRetryable = retryCount <= MAX_RETRIES && isRetryableError(error);

    if (isRetryable) {
      const delayMs = RETRY_BASE_DELAY_MS * Math.pow(2, retryCount - 1);
      console.warn(`Upload job will retry (attempt ${retryCount}/${MAX_RETRIES}) in ${delayMs}ms`);

      item.status = "queued";
      item.retryCount = retryCount;
      item.progress = 0;
      item.compressProgress = 0;
      item.error = `Retrying... (attempt ${retryCount}/${MAX_RETRIES})`;
      await saveQueueItem(item);

      setTimeout(() => {
        activeUploads.delete(item.id);
        triggerQueueProcessing();
      }, delayMs);
    } else {
      item.status = "failed";
      item.error = error.message || "Unknown error occurred";
      await saveQueueItem(item);
      toast.error(`Status upload failed: ${item.error}`);
    }
  } finally {
    abortControllers.delete(item.id);
  }
}

/**
 * Returns true if the error is likely transient (network blip, timeout, etc.)
 * and the job should be retried automatically.
 */
function isRetryableError(error: any): boolean {
  const msg = (error?.message ?? "").toLowerCase();
  return (
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("fetch") ||
    msg.includes("failed to fetch") ||
    msg.includes("load failed") ||
    msg.includes("net::err") ||
    msg.includes("econnreset") ||
    msg.includes("socket hang") ||
    msg.includes("503") ||
    msg.includes("429")
  );
}

function extractMentions(text: string): string[] {
  if (!text) return [];
  const regex = /@([a-zA-Z0-9_]+)/g;
  const matches = text.match(regex) ?? [];
  return matches.map((m) => m.substring(1));
}
