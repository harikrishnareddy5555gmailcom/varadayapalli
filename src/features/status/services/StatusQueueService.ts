import {
  startUploadDiagnosticRun,
  recordIDBSaveTiming,
  recordUIProgress,
  recordDiagnosticEvent,
} from "@/services/uploadDiagnosticService";

export interface UploadSpeedInfo {
  speedMBs: number;
  etaSec: number | null;
  loadedBytes: number;
  totalBytes: number;
}

export type CompressedArtifactState =
  | "not_available"
  | "in_memory"
  | "persisting"
  | "durable"
export type QueueEntityType =
  | "status"
  | "memory"
  | "team_media"
  | "game_memory"
  | "feed_post"
  | "generic";

export interface QueueItem {
  id: string;
  userId: string;
  villageId: string;
  content: string;
  entityType?: QueueEntityType;
  entityMetadata?: Record<string, any>;
  mediaFile?: File | Blob | null;
  sourceMediaFile?: File | Blob | null;
  compressedMediaFile?: File | Blob | null;
  compressedArtifactState?: CompressedArtifactState;
  version?: number;
  mediaType: "image" | "video" | "audio" | null;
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
  status: "queued" | "preparing" | "compressing" | "uploading" | "processing" | "publishing" | "completed" | "failed" | "paused";
  progress: number;
  compressProgress: number;
  error?: string;
  retryCount: number;
  createdAt: string;
  durationHours: number;
  quality?: "standard" | "hd";
  audioFile?: File | Blob | null;
  duration?: number;
  speedInfo?: UploadSpeedInfo;
  compressionCompleted?: boolean;
  uploadedBytes?: number;
  uploadId?: string;
  diagnosticRunId?: string;
  fileSize?: number;
}

export interface MediaArtifactRecord {
  id: string; // Key format: `${jobId}_source` or `${jobId}_compressed`
  jobId: string;
  kind: "source" | "compressed";
  file: File | Blob;
  version: number;
  createdAt: string;
}

const DB_NAME = "village_status_upload_queue";
const DB_VERSION = 3;
const STORE_NAME = "upload_jobs";
const ARTIFACTS_STORE_NAME = "upload_artifacts";

let dbInstance: IDBDatabase | null = null;
const speedInfoMap = new Map<string, UploadSpeedInfo>();
type Listener = (items: QueueItem[]) => void;
const listeners = new Set<Listener>();

// ── In-memory cache ──────────────────────────────────────────────────────────
const itemCache = new Map<string, QueueItem>();
export const inMemoryCompressedFiles = new Map<string, File | Blob>();

export function _resetQueueStateForTesting(): void {
  itemCache.clear();
  inMemoryCompressedFiles.clear();
  cancelledJobIds.clear();
  dbInstance = null;
}

export function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported in this environment"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(ARTIFACTS_STORE_NAME)) {
        db.createObjectStore(ARTIFACTS_STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(dbInstance);
    };
    request.onerror = () => reject(request.error);
  });
}

export function normalizeQueueItem(item: QueueItem): QueueItem {
  const normalized = { ...item };
  if (normalized.version === undefined) {
    normalized.version = 1;
  }
  if (!normalized.compressedArtifactState) {
    normalized.compressedArtifactState = "not_available";
  }
  return normalized;
}

export async function saveArtifactRecord(record: MediaArtifactRecord): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ARTIFACTS_STORE_NAME, "readwrite");
    const store = tx.objectStore(ARTIFACTS_STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getArtifactRecord(id: string): Promise<MediaArtifactRecord | null> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ARTIFACTS_STORE_NAME, "readonly");
    const store = tx.objectStore(ARTIFACTS_STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteArtifactRecord(id: string): Promise<void> {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ARTIFACTS_STORE_NAME, "readwrite");
    const store = tx.objectStore(ARTIFACTS_STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function migrateLegacyRecord(item: QueueItem): Promise<void> {
  if (!item.mediaFile) return;
  const legacyFile = item.mediaFile;
  const db = await getDB();

  return new Promise((resolve) => {
    const tx = db.transaction([STORE_NAME, ARTIFACTS_STORE_NAME], "readwrite");
    const jobsStore = tx.objectStore(STORE_NAME);
    const artifactsStore = tx.objectStore(ARTIFACTS_STORE_NAME);

    artifactsStore.put({
      id: `${item.id}_source`,
      jobId: item.id,
      kind: "source",
      file: legacyFile,
      version: item.version || 1,
      createdAt: new Date().toISOString(),
    });

    const updatedItem = { ...item };
    delete updatedItem.mediaFile;
    jobsStore.put(updatedItem);

    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      console.warn("Legacy migration transaction failed; legacy mediaFile preserved in IDB");
      resolve();
    };
  });
}

export async function getQueueItemWithArtifacts(jobId: string): Promise<{
  item: QueueItem | null;
  sourceFile: File | Blob | null;
  compressedFile: File | Blob | null;
}> {
  const item = await getQueueItem(jobId);
  if (!item) return { item: null, sourceFile: null, compressedFile: null };

  if (item.mediaFile) {
    await migrateLegacyRecord(item);
  }

  const sourceRecord = await getArtifactRecord(`${jobId}_source`);
  const compressedRecord = await getArtifactRecord(`${jobId}_compressed`);

  return {
    item,
    sourceFile: sourceRecord?.file || item.mediaFile || null,
    compressedFile: compressedRecord?.file || null,
  };
}

export async function persistCompressedArtifactBackground(
  jobId: string,
  version: number,
  compressedFile: File | Blob
): Promise<void> {
  const db = await getDB();
  return new Promise((resolve) => {
    const tx = db.transaction([STORE_NAME, ARTIFACTS_STORE_NAME], "readwrite");
    const jobsStore = tx.objectStore(STORE_NAME);
    const artifactsStore = tx.objectStore(ARTIFACTS_STORE_NAME);

    const getReq = jobsStore.get(jobId);
    getReq.onsuccess = () => {
      const job = getReq.result as QueueItem | undefined;

      // DURABLE FENCE: check job existence, status, version, and cancellation
      if (!job || cancelledJobIds.has(jobId) || job.status === "completed" || (job.version !== undefined && job.version !== version)) {
        resolve(); // Discard cleanly without resurrecting job/artifacts
        return;
      }

      artifactsStore.put({
        id: `${jobId}_compressed`,
        jobId,
        kind: "compressed",
        file: compressedFile,
        version,
        createdAt: new Date().toISOString(),
      });

      job.compressedArtifactState = "durable";
      jobsStore.put(job);
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve(); // Non-blocking
  });
}

export function getSpeedInfo(id: string): UploadSpeedInfo | undefined {
  return speedInfoMap.get(id);
}

export const cancelledJobIds = new Set<string>();

export function setSpeedInfo(id: string, info: UploadSpeedInfo): void {
  speedInfoMap.set(id, info);
  const cached = itemCache.get(id);
  if (cached) {
    const patched = { ...cached, speedInfo: info };
    itemCache.set(id, patched);
    notifyListenersSync();
  }
}

export function removeSpeedInfo(id: string): void {
  speedInfoMap.delete(id);
}

export async function saveQueueItem(item: QueueItem): Promise<void> {
  if (cancelledJobIds.has(item.id)) {
    return;
  }

  const si = speedInfoMap.get(item.id);
  const normalizedItem = normalizeQueueItem(item);
  itemCache.set(item.id, si ? { ...normalizedItem, speedInfo: si } : { ...normalizedItem });

  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const getReq = store.get(item.id);
    getReq.onsuccess = () => {
      const existing = getReq.result;

      if (cancelledJobIds.has(item.id)) {
        resolve();
        return;
      }

      if (!existing && !["queued", "preparing"].includes(normalizedItem.status)) {
        resolve();
        return;
      }

      if (existing && existing.status === "paused" && ["compressing", "uploading"].includes(normalizedItem.status)) {
        resolve();
        return;
      }

      // Metadata-only save: strip binary properties so upload_jobs.put() NEVER structured-clones Blobs
      const saveData = { ...normalizedItem };
      delete (saveData as any).speedInfo;
      delete (saveData as any).mediaFile;
      delete (saveData as any).sourceMediaFile;
      delete (saveData as any).compressedMediaFile;

      const idbStart = performance.now();
      const putReq = store.put(saveData);
      putReq.onsuccess = () => {
        const idbDuration = performance.now() - idbStart;
        recordIDBSaveTiming(normalizedItem.diagnosticRunId, idbDuration, undefined, normalizedItem.status);

        const hadCompressStep = normalizedItem.mediaType === "video";
        let uiPct = 0;
        if (normalizedItem.status === "completed") uiPct = 100;
        else if (normalizedItem.status === "processing" || normalizedItem.status === "publishing") uiPct = 95;
        else if (hadCompressStep) {
          if (normalizedItem.status === "compressing") uiPct = Math.max(1, Math.min(40, Math.round((normalizedItem.compressProgress || 1) * 0.4)));
          else if (normalizedItem.status === "uploading") uiPct = Math.min(99, 40 + Math.round(normalizedItem.progress * 0.6));
        } else {
          if (normalizedItem.status === "compressing") uiPct = Math.max(1, normalizedItem.compressProgress || 1);
          else if (normalizedItem.status === "uploading") uiPct = normalizedItem.progress;
        }
        recordUIProgress(normalizedItem.diagnosticRunId, uiPct, normalizedItem.status);

        resolve();
        notifyListenersSync();
      };
      putReq.onerror = () => {
        const idbDuration = performance.now() - idbStart;
        recordIDBSaveTiming(normalizedItem.diagnosticRunId, idbDuration, undefined, `error_${normalizedItem.status}`);
        const error = putReq.error;
        if (error && (error.name === "QuotaExceededError" || error.code === 22)) {
          console.error("IndexedDB Quota Exceeded during status save", error);
          normalizedItem.status = "failed";
          normalizedItem.error = "Device storage limit reached. Please free up space.";
          const fallbackData = { ...saveData, status: "failed", error: normalizedItem.error };
          const fallbackTx = db.transaction(STORE_NAME, "readwrite");
          const fallbackStore = fallbackTx.objectStore(STORE_NAME);
          fallbackStore.put(fallbackData);
          resolve();
          notifyListenersSync();
        } else {
          reject(error);
        }
      };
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
      const item = req.result ? normalizeQueueItem(req.result) : null;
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
        const sorted = ((req.result ?? []).map((i) => normalizeQueueItem(i))) as QueueItem[];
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
  itemCache.delete(id);
  inMemoryCompressedFiles.delete(id);
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, ARTIFACTS_STORE_NAME], "readwrite");
    const jobsStore = tx.objectStore(STORE_NAME);
    const artifactsStore = tx.objectStore(ARTIFACTS_STORE_NAME);

    jobsStore.delete(id);
    artifactsStore.delete(`${id}_source`);
    artifactsStore.delete(`${id}_compressed`);

    tx.oncomplete = () => {
      resolve();
      notifyListenersSync();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export function subscribeToQueue(listener: Listener): () => void {
  listeners.add(listener);
  getAllQueueItems().then((items) => {
    items.forEach((item) => {
      const si = speedInfoMap.get(item.id);
      if (si) (item as any).speedInfo = si;
      itemCache.set(item.id, item);
    });
    listener(items);
  });
  return () => {
    listeners.delete(listener);
  };
}

export function notifyListenersSync(): void {
  const items = Array.from(itemCache.values())
    .filter(item => !cancelledJobIds.has(item.id))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  listeners.forEach((listener) => {
    try {
      listener(items);
    } catch (e) {
      console.error("Queue listener error", e);
    }
  });
}

export async function notifyListeners(): Promise<void> {
  if (itemCache.size > 0) {
    notifyListenersSync();
    return;
  }
  const items = await getAllQueueItems();
  items.forEach((item) => {
    const si = speedInfoMap.get(item.id);
    if (si) (item as any).speedInfo = si;
    itemCache.set(item.id, item);
  });
  listeners.forEach((listener) => {
    try {
      listener(items);
    } catch (e) {
      console.error("Queue listener error", e);
    }
  });
}

export async function addToUploadQueue(
  userId: string,
  villageId: string,
  content: string,
  mediaFile: File | Blob | null,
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
    audioFile?: File | Blob | null;
  }
): Promise<string> {
  const mediaType = mediaFile
    ? (mediaFile.type.startsWith("video/")
        ? "video"
        : mediaFile.type.startsWith("audio/")
        ? "audio"
        : "image")
    : null;

  const diagnosticRunId = startUploadDiagnosticRun(undefined, (mediaFile as File) ?? undefined);

  recordDiagnosticEvent(diagnosticRunId, "QUEUE_ITEM_TRIM_INIT", {
    trimStart: options.trimStart,
    trimEnd: options.trimEnd,
    hasExplicitTrimStart: options.trimStart != null,
    hasExplicitTrimEnd: options.trimEnd != null,
    sourceContext: "StatusQueueService.addToUploadQueue",
  });

  const jobId = Math.random().toString(36).substring(2) + Date.now().toString();
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, ARTIFACTS_STORE_NAME], "readwrite");
    const jobsStore = tx.objectStore(STORE_NAME);
    const artifactsStore = tx.objectStore(ARTIFACTS_STORE_NAME);

    const item: QueueItem = {
      id: jobId,
      userId,
      villageId,
      content,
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
      compressedArtifactState: "not_available",
      version: 1,
      retryCount: 0,
      createdAt: new Date().toISOString(),
      durationHours: options.durationHours,
      quality: options.quality,
      audioFile: options.audioFile,
      fileSize: mediaFile?.size,
      diagnosticRunId,
    };

    // Metadata record stored in upload_jobs (NO binary file/blob payload!)
    jobsStore.put(item);

    // Source artifact stored in upload_artifacts
    if (mediaFile) {
      const artifactRecord: MediaArtifactRecord = {
        id: `${jobId}_source`,
        jobId,
        kind: "source",
        file: mediaFile,
        version: 1,
        createdAt: item.createdAt,
      };
      artifactsStore.put(artifactRecord);
    }

    tx.oncomplete = async () => {
      itemCache.set(jobId, item);
      notifyListenersSync();
      resolve(jobId);
      const { triggerQueueProcessing } = await import("@/services/uploadQueueService");
      triggerQueueProcessing();
    };

    tx.onerror = () => reject(tx.error);
  });
}

export interface UniversalUploadParams {
  userId: string;
  villageId: string;
  mediaFile: File | Blob | null;
  entityType: QueueEntityType;
  content?: string;
  entityMetadata?: Record<string, any>;
  quality?: "standard" | "hd";
  trimStart?: number;
  trimEnd?: number;
  isAnnouncement?: boolean;
  isEmergency?: boolean;
  priorityLevel?: number;
  isPinned?: boolean;
  pinPriority?: number;
  pinUntil?: string | null;
  highlightColor?: string | null;
  adminVerified?: boolean;
  privacyType?: "everyone" | "village_only" | "friends_only" | "custom_exclude" | "admin_only" | "family_only";
  excludedUserIds?: string[];
  durationHours?: number;
  audioFile?: File | Blob | null;
}

/**
 * Universal upload queue enqueue method supporting any entity:
 * status, memory, team_media, game_memory, feed_post, etc.
 * Uploads run persistently in background even across page shifts.
 */
export async function enqueueUniversalUpload(params: UniversalUploadParams): Promise<string> {
  const mediaFile = params.mediaFile;
  const mediaType = mediaFile
    ? (mediaFile.type.startsWith("video/")
        ? "video"
        : mediaFile.type.startsWith("audio/")
        ? "audio"
        : "image")
    : null;

  const diagnosticRunId = startUploadDiagnosticRun(undefined, (mediaFile as File) ?? undefined);

  const jobId = `${params.entityType}_${Math.random().toString(36).substring(2)}${Date.now().toString()}`;
  const db = await getDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, ARTIFACTS_STORE_NAME], "readwrite");
    const jobsStore = tx.objectStore(STORE_NAME);
    const artifactsStore = tx.objectStore(ARTIFACTS_STORE_NAME);

    const item: QueueItem = {
      id: jobId,
      userId: params.userId,
      villageId: params.villageId,
      content: params.content || "",
      mediaType,
      entityType: params.entityType,
      entityMetadata: params.entityMetadata || {},
      trimStart: params.trimStart,
      trimEnd: params.trimEnd,
      isAnnouncement: params.isAnnouncement || false,
      isEmergency: params.isEmergency || false,
      priorityLevel: params.priorityLevel || 0,
      isPinned: params.isPinned || false,
      pinPriority: params.pinPriority || 0,
      pinUntil: params.pinUntil || null,
      highlightColor: params.highlightColor || null,
      adminVerified: params.adminVerified || false,
      privacyType: params.privacyType || "everyone",
      excludedUserIds: params.excludedUserIds || [],
      status: "queued",
      progress: 0,
      compressProgress: 0,
      compressedArtifactState: "not_available",
      version: 1,
      retryCount: 0,
      createdAt: new Date().toISOString(),
      durationHours: params.durationHours || 24,
      quality: params.quality || "standard",
      audioFile: params.audioFile || null,
      fileSize: mediaFile?.size,
      diagnosticRunId,
    };

    jobsStore.put(item);

    if (mediaFile) {
      const artifactRecord: MediaArtifactRecord = {
        id: `${jobId}_source`,
        jobId,
        kind: "source",
        file: mediaFile,
        version: 1,
        createdAt: item.createdAt,
      };
      artifactsStore.put(artifactRecord);
    }

    tx.oncomplete = async () => {
      itemCache.set(jobId, item);
      notifyListenersSync();
      resolve(jobId);
      const { triggerQueueProcessing } = await import("@/services/uploadQueueService");
      triggerQueueProcessing();
    };

    tx.onerror = () => reject(tx.error);
  });
}

export async function pauseQueueItem(id: string): Promise<void> {
  const { abortControllers, triggerQueueProcessing } = await import("@/services/uploadQueueService");
  const ctrl = abortControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    abortControllers.delete(id);
  }

  const item = await getQueueItem(id);
  if (!item) return;

  item.status = "paused";
  await saveQueueItem(item);
  triggerQueueProcessing();
}

export async function resumeQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item) return;

  cancelledJobIds.delete(id);
  item.status = "queued";
  item.error = undefined;
  item.retryCount = 0;
  await saveQueueItem(item);
  const { triggerQueueProcessing } = await import("@/services/uploadQueueService");
  triggerQueueProcessing();
}

export async function cancelQueueItem(id: string): Promise<void> {
  cancelledJobIds.add(id);
  speedInfoMap.delete(id);

  const { abortControllers, triggerQueueProcessing } = await import("@/services/uploadQueueService");
  const ctrl = abortControllers.get(id);
  if (ctrl) {
    ctrl.abort();
    abortControllers.delete(id);
  }

  await deleteQueueItem(id);
  triggerQueueProcessing();
}

export async function retryQueueItem(id: string): Promise<void> {
  const item = await getQueueItem(id);
  if (!item || item.status !== "failed") return;

  cancelledJobIds.delete(id);
  item.status = "queued";
  item.progress = 0;
  item.compressProgress = 0;
  item.error = undefined;
  item.retryCount = (item.retryCount || 0) + 1;
  item.version = (item.version || 1) + 1;
  await saveQueueItem(item);
  const { triggerQueueProcessing } = await import("@/services/uploadQueueService");
  triggerQueueProcessing();
}

export async function recoverStuckJobs(): Promise<void> {
  const items = await getAllQueueItems();
  let recovered = false;
  const now = Date.now();

  for (const item of items) {
    if (cancelledJobIds.has(item.id)) {
      await deleteQueueItem(item.id);
      continue;
    }

    if (item.status === "completed") {
      await deleteQueueItem(item.id);
      continue;
    }

    const createdAtMs = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    if (createdAtMs > 0 && now - createdAtMs > 24 * 60 * 60 * 1000) {
      await deleteQueueItem(item.id);
      continue;
    }

    const sourceRecord = await getArtifactRecord(`${item.id}_source`);
    const compressedRecord = await getArtifactRecord(`${item.id}_compressed`);

    const hasDurableCompressed = item.compressedArtifactState === "durable" && compressedRecord !== null;
    const hasDurableSource = sourceRecord !== null || item.mediaFile != null;

    if (["preparing", "compressing", "uploading", "processing", "publishing", "paused"].includes(item.status)) {
      if (hasDurableCompressed) {
        item.status = "queued";
        item.compressionCompleted = true;
        await saveQueueItem(item);
        recovered = true;
      } else if (hasDurableSource) {
        item.status = "queued";
        item.compressionCompleted = false;
        item.progress = 0;
        item.compressProgress = 0;
        await saveQueueItem(item);
        recovered = true;
      } else {
        item.status = "failed";
        item.error = "Upload media file was lost on disk. Please re-upload this status.";
        await saveQueueItem(item);
        recovered = true;
      }
    }
  }
  if (recovered) {
    const { triggerQueueProcessing } = await import("@/services/uploadQueueService");
    triggerQueueProcessing();
  }
}


