/**
 * uploadQueueService.ts
 *
 * Persistent status upload queue using IndexedDB.
 * Manages uploads through states: queued, preparing, compressing, uploading, processing, publishing, completed, failed, paused.
 * Automatically recovers on app restart, network reconnection, or login/logout.
 */

import { supabase } from "./supabaseService";
import { uploadFile } from "./storageService";
import { compressVideoSilent } from "./videoProcessor";
import { toast } from "sonner";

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
  createdAt: string;
  durationHours: number;
  quality?: "standard" | "hd";
}

const DB_NAME = "village_status_upload_queue";
const DB_VERSION = 1;
const STORE_NAME = "upload_jobs";

let dbInstance: IDBDatabase | null = null;

function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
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

      const putReq = store.put(item);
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
    req.onsuccess = () => resolve(req.result ?? null);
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

// Event System to notify react state changes
type Listener = (items: QueueItem[]) => void;
const listeners = new Set<Listener>();

export function subscribeToQueue(listener: Listener): () => void {
  listeners.add(listener);
  getAllQueueItems().then(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function notifyListeners() {
  const items = await getAllQueueItems();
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
    createdAt: new Date().toISOString(),
    durationHours: options.durationHours,
    quality: options.quality,
  };

  await saveQueueItem(item);
  triggerQueueProcessing();
  return item.id;
}

export async function pauseQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item) return;
  
  item.status = "paused";
  await saveQueueItem(item);

  if (["queued", "preparing", "compressing", "uploading"].includes(item.status)) {
    const ctrl = abortControllers.get(id);
    if (ctrl) {
      ctrl.abort();
      abortControllers.delete(id);
    }
  }

  triggerQueueProcessing();
}

export async function resumeQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item) return;
  
  item.status = "queued";
  item.error = undefined;
  await saveQueueItem(item);
  triggerQueueProcessing();
}

export async function cancelQueueItem(id: string): Promise<void> {
  await deleteQueueItem(id);
  const ctrl = abortControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    abortControllers.delete(id);
  }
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
        // Text-only status — can re-queue safely
        if (!item.mediaType) {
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

const MAX_CONCURRENT = 3;
const activeUploads = new Set<string>();

async function processQueue() {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return;
  }

  try {
    const items = await getAllQueueItems();
    const queuedItems = items.filter((item) => item.status === "queued" && !activeUploads.has(item.id));

    const availableSlots = MAX_CONCURRENT - activeUploads.size;
    if (availableSlots <= 0 || queuedItems.length === 0) {
      return;
    }

    const itemsToStart = queuedItems.slice(0, availableSlots);

    itemsToStart.forEach((item) => {
      activeUploads.add(item.id);
      runUploadJob(item)
        .catch((err) => {
          console.error("Queue job error", err);
        })
        .finally(() => {
          activeUploads.delete(item.id);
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

      // Dynamic Slicing and Compression
      item.status = "compressing";
      item.compressProgress = 0;
      await saveQueueItem(item);

      if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

      if (item.mediaType === "video") {
        try {
          let lastCompressUpdate = 0;
          const { file: compressedFile } = await compressVideoSilent(
            item.mediaFile,
            async (progress) => {
              const now = Date.now();
              if (now - lastCompressUpdate >= 300 || progress === 100) {
                lastCompressUpdate = now;
                item.compressProgress = progress;
                await saveQueueItem(item);
              }
            },
            abortCtrl.signal,
            item.trimStart,
            item.trimEnd,
            item.quality
          );
          finalFile = compressedFile;
        } catch (e: any) {
          if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
            throw new Error("Cancelled by user");
          }
          console.warn("Video compression failed, falling back to original file", e);
        }
      }

      item.compressProgress = 100;
      await saveQueueItem(item);

      if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

      // 2. Uploading
      item.status = "uploading";
      item.progress = 0;
      await saveQueueItem(item);

      try {
        let lastUploadUpdate = 0;
        finalPreviewUrl = await uploadFile(
          finalFile!,
          async (progress) => {
            const now = Date.now();
            if (now - lastUploadUpdate >= 300 || progress === 100) {
              lastUploadUpdate = now;
              item.progress = progress;
              await saveQueueItem(item);
            }
          },
          abortCtrl.signal
        );
      } catch (e: any) {
        if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
          throw new Error("Cancelled by user");
        }
        throw e;
      }
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 3. Processing / Publishing
    item.status = "processing";
    await saveQueueItem(item);

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    item.status = "publishing";
    await saveQueueItem(item);

    // Attach trim parameters to preview URL as query parameters so optimizeCloudinaryUrl can transcode/trim server-side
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
      // Find user ids of mentioned full_names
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

    // 4. Completed
    item.status = "completed";
    item.progress = 100;
    await saveQueueItem(item);

    // Delete from queue since it succeeded
    await deleteQueueItem(item.id);
  } catch (error: any) {
    console.error("Upload job failed", error);
    if (error?.message === "Cancelled by user" || abortCtrl.signal.aborted) {
      return;
    }
    item.status = "failed";
    item.error = error.message || "Unknown error occurred";
    await saveQueueItem(item);
    toast.error(`Status upload failed: ${item.error}`);
  } finally {
    abortControllers.delete(item.id);
  }
}

function extractMentions(text: string): string[] {
  if (!text) return [];
  const regex = /@([a-zA-Z0-9_]+)/g;
  const matches = text.match(regex) ?? [];
  return matches.map((m) => m.substring(1));
}
