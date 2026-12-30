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
import { mergeImageAndAudioToVideo } from "./videoProcessor";
import { StatusCompressionService } from "@/features/status/services/StatusCompressionService";
import { toast } from "sonner";
import {
  recordDiagnosticEvent,
  completeUploadDiagnosticRun,
} from "@/services/uploadDiagnosticService";

import {
  QueueItem,
  QueueEntityType,
  UniversalUploadParams,
  UploadSpeedInfo,
  saveQueueItem,
  getQueueItem,
  getAllQueueItems,
  deleteQueueItem,
  setSpeedInfo,
  removeSpeedInfo,
  subscribeToQueue,
  addToUploadQueue,
  enqueueUniversalUpload,
  pauseQueueItem,
  resumeQueueItem,
  cancelQueueItem,
  retryQueueItem,
  recoverStuckJobs,
  persistCompressedArtifactBackground,
  inMemoryCompressedFiles,
  getQueueItemWithArtifacts,
} from "@/features/status/services/StatusQueueService";

export type { QueueItem, QueueEntityType, UniversalUploadParams, UploadSpeedInfo };
export {
  saveQueueItem,
  getQueueItem,
  getAllQueueItems,
  deleteQueueItem,
  subscribeToQueue,
  addToUploadQueue,
  enqueueUniversalUpload,
  pauseQueueItem,
  resumeQueueItem,
  cancelQueueItem,
  retryQueueItem,
  recoverStuckJobs
};

export const abortControllers = new Map<string, AbortController>();
export const activeUploads = new Set<string>();
export const activeEncodingJobs = new Set<string>();
export const activeJobTypes = new Map<string, "image" | "video_direct" | "video_encode">();

const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 2000;

export function triggerQueueProcessing(): void {
  if (typeof navigator !== "undefined" && !navigator.onLine) return; // offline
  processQueue().catch((e) => console.error("Error running upload queue processing", e));
}

// ── Client-side cleanup trigger: called on app startup ───────────────────────
// Triggers the edge function to delete expired statuses from Cloudinary+DB.
// This is a best-effort fallback for when pg_cron is not available.
let lastClientCleanupMs = 0;
const CLIENT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export async function triggerClientSideCleanup(): Promise<void> {
  // DB status row cleanup is handled automatically on schedule by PostgreSQL pg_cron
  // (cleanup_expired_village_statuses), and Cloudinary media deletion is handled automatically
  // via the tr_cloudinary_cleanup database trigger. Client-side polling is not needed.
  return;
}

// Automatically subscribe to network and visibility changes for auto-resume
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    toast.success("Network restored. Resuming status uploads…");
    triggerQueueProcessing();
  });
  window.addEventListener("offline", () => {
    toast.error("Network connection lost. Uploads paused until internet returns.");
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
//   Videos that need re-encode (trim / >=30MB): max 1 at a time (CPU-bound canvas)
//   Videos direct upload (no trim, <30MB):  up to 3 parallel (pure network)
const MAX_CONCURRENT_IMAGES = 4;
const MAX_CONCURRENT_VIDEO_DIRECT = 3;
const MAX_CONCURRENT_VIDEO_ENCODE = 1;
// Compression threshold — mirrors videoProcessor.ts: <15MB direct, >=15MB compress
const VIDEO_COMPRESS_THRESHOLD_BYTES = 15 * 1024 * 1024;


function getAvailableSlots(queuedItems: QueueItem[]): QueueItem[] {
  const toStart: QueueItem[] = [];
  const currentImageUploads = [...activeUploads].filter(id => activeJobTypes.get(id) === "image").length;
  const currentVideoDirectUploads = [...activeUploads].filter(id => activeJobTypes.get(id) === "video_direct").length;
  const currentVideoEncodeUploads = activeEncodingJobs.size;

  for (const item of queuedItems) {
    if (activeUploads.has(item.id)) continue;

    const needsEncode = !item.compressionCompleted &&
      item.mediaType === "video" &&
      ((item.trimStart != null && item.trimStart > 0.2) ||
       (item.trimEnd != null && item.trimEnd > 0 && item.duration != null && item.trimEnd < item.duration - 0.5) ||
       ((item.fileSize ?? item.mediaFile?.size ?? 0) >= VIDEO_COMPRESS_THRESHOLD_BYTES));

    (item as any)._needsEncode = needsEncode;

    if (item.mediaType === "image") {
      const pendingImages = toStart.filter(j => j.mediaType === "image").length;
      if (currentImageUploads + pendingImages < MAX_CONCURRENT_IMAGES) {
        toStart.push(item);
      }
    } else if (needsEncode) {
      const pendingEncodes = toStart.filter(j => (j as any)._needsEncode).length;
      if (currentVideoEncodeUploads + pendingEncodes < MAX_CONCURRENT_VIDEO_ENCODE) {
        toStart.push(item);
      }
    } else {
      // Direct video or audio upload (no re-encode needed)
      const pendingDirect = toStart.filter(j => !(j as any)._needsEncode && j.mediaType !== "image").length;
      if (currentVideoDirectUploads + pendingDirect < MAX_CONCURRENT_VIDEO_DIRECT) {
        toStart.push(item);
      }
    }
  }
  return toStart;
}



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

    recordDiagnosticEvent(item.diagnosticRunId, "QUEUE_STARTED", { queueItemId: item.id });
    recordDiagnosticEvent(item.diagnosticRunId, "QUEUE_STATE_CHANGE", { status: "preparing" });

    // 1. Preparing
    item.status = "preparing";
    await saveQueueItem(item);

    const { sourceFile, compressedFile: storedCompressed } = await getQueueItemWithArtifacts(item.id);
    let activeMediaFile: File | Blob | null = item.mediaFile || storedCompressed || sourceFile;
    let finalFile: File | Blob | null = activeMediaFile;
    let finalPreviewUrl: string | null = null;

    if (activeMediaFile) {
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
              activeMediaFile as File,
              item.audioFile as File,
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
            item.mediaType = "video";
            item.compressionCompleted = true;
            item.compressedArtifactState = "in_memory";
            inMemoryCompressedFiles.set(item.id, mergedFile);
            persistCompressedArtifactBackground(item.id, item.version || 1, mergedFile);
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
            const compressedFile = await compressImage(activeMediaFile as File, "status");
            finalFile = compressedFile;
            item.compressionCompleted = true;
            item.compressedArtifactState = "in_memory";
            inMemoryCompressedFiles.set(item.id, compressedFile);
            persistCompressedArtifactBackground(item.id, item.version || 1, compressedFile);
            await saveQueueItem(item);
          } catch (e: any) {
            console.warn("Image compression failed, using original", e);
          }
        } else if (item.mediaType === "video") {
          // ONLY re-encode if video was explicitly trimmed by user OR file exceeds 95MB payload limit
          const isTrimmed = (item.trimStart != null && item.trimStart > 0.2) ||
            (item.trimEnd != null && item.trimEnd > 0 && item.duration != null && item.trimEnd < item.duration - 0.5);
          const mustCompress = activeMediaFile.size >= VIDEO_COMPRESS_THRESHOLD_BYTES;

          if (isTrimmed || mustCompress) {
            try {
              let lastCompressUpdate = 0;
              recordDiagnosticEvent(item.diagnosticRunId, "QUEUE_STATE_CHANGE", { status: "compressing" });
              const { file: compressedFile } = await StatusCompressionService.compressVideo(
                activeMediaFile as File,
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
                item.diagnosticRunId
              );
              recordDiagnosticEvent(item.diagnosticRunId, "COMPRESSION_RESULT_RECEIVED", { fileSize: compressedFile.size });
              recordDiagnosticEvent(item.diagnosticRunId, "COMPRESS_COMPLETE_MEDIA_SIZE", { fileSize: compressedFile.size, fileType: compressedFile.type });
              finalFile = compressedFile;
              item.compressionCompleted = true;
              item.compressedArtifactState = "in_memory";
              inMemoryCompressedFiles.set(item.id, compressedFile);

              recordDiagnosticEvent(item.diagnosticRunId, "COMPRESS_COMPLETE_SAVE_START", { fileSize: compressedFile.size });
              // Non-blocking background persistence call
              persistCompressedArtifactBackground(item.id, item.version || 1, compressedFile);
              await saveQueueItem(item);
              recordDiagnosticEvent(item.diagnosticRunId, "COMPRESS_COMPLETE_SAVE_END");
            } catch (e: any) {
              if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
                throw new Error("Cancelled by user");
              }
              console.warn("Video compression failed, checking fallback size", e);
            }
          }

          // Safety Net: Cloudinary has a strict 100 MB max file size limit.
          // If finalFile is still >= 95 MB, force standard pass compression to guarantee size < 40 MB.
          recordDiagnosticEvent(item.diagnosticRunId, "SAFETY_NET_CHECK", { fileSize: finalFile.size, threshold: 95 * 1024 * 1024 });
          if (finalFile.size >= 95 * 1024 * 1024) {
            try {
              const { file: compressedFile } = await StatusCompressionService.compressVideo(
                finalFile as File,
                async (p) => { item.compressProgress = p; },
                abortCtrl.signal,
                item.trimStart,
                item.trimEnd,
                "standard"
              );
              if (compressedFile.size < finalFile.size) {
                finalFile = compressedFile;
                item.compressionCompleted = true;
                item.compressedArtifactState = "in_memory";
                inMemoryCompressedFiles.set(item.id, compressedFile);
                persistCompressedArtifactBackground(item.id, item.version || 1, compressedFile);
                await saveQueueItem(item);
              }
            } catch {}
          }
        }
      } else {
        // Skipped because compression completed previously
        item.compressProgress = 100;
        await saveQueueItem(item);
      }

      item.compressProgress = 100;
      recordDiagnosticEvent(item.diagnosticRunId, "COMPRESS_PROGRESS_100_SAVE_START");
      await saveQueueItem(item);
      recordDiagnosticEvent(item.diagnosticRunId, "COMPRESS_PROGRESS_100_SAVE_END");

      if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

      // 3. Uploading (with speed tracking & offset resumption)
      item.status = "uploading";
      // Emit progress=1 immediately so the bar moves off 40% right away,
      // before the first XHR onprogress event arrives (network handshake can
      // take several seconds on slow connections, causing a visible stall).
      item.progress = item.progress > 1 ? item.progress : 1;
      recordDiagnosticEvent(item.diagnosticRunId, "STATUS_UPLOADING_SAVE_START");
      await saveQueueItem(item);
      recordDiagnosticEvent(item.diagnosticRunId, "STATUS_UPLOADING_SAVE_END");

      recordDiagnosticEvent(item.diagnosticRunId, "QUEUE_STATE_CHANGE", { status: "uploading" });
      recordDiagnosticEvent(item.diagnosticRunId, "UPLOAD_FILE_CALLED", { finalFileSize: finalFile?.size });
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
                setSpeedInfo(item.id, speedInfo);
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
          item.uploadId,
          item.diagnosticRunId
        );
      } catch (e: any) {
        if (e.message === "Cancelled by user" || abortCtrl.signal.aborted) {
          throw new Error("Cancelled by user");
        }
        throw e;
      }


      // Clear speed info after upload
      removeSpeedInfo(item.id);
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 4. Processing / Publishing
    item.status = "processing";
    await saveQueueItem(item);

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    item.status = "publishing";
    await saveQueueItem(item);

    // Attach trim parameters to preview URL ONLY if video was uploaded direct without client-side trim re-encoding.
    // If compressed client-side, the file is ALREADY trimmed on disk/Cloudinary (0 to duration); adding trim_start/end double-trims it.
    if (finalPreviewUrl && item.mediaType === "video" && !item.compressionCompleted && (item.trimStart !== undefined || item.trimEnd !== undefined)) {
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

    const entityType = item.entityType || "status";
    recordDiagnosticEvent(item.diagnosticRunId, "SUPABASE_START", { entityType });

    let statusPostId: string | undefined;

    if (entityType === "team_media") {
      const { error: insertErr } = await (supabase as any).from("team_media").insert({
        team_id: item.entityMetadata?.teamId,
        uploader_id: item.userId,
        media_url: finalPreviewUrl,
        media_type: item.mediaType === "video" ? "video" : "image",
        caption: item.content || item.entityMetadata?.caption || null,
        file_name: finalFile?.name || (item.mediaFile as File)?.name || "media",
        file_size: finalFile?.size || 0,
        duration: item.duration || item.entityMetadata?.durationSeconds || null,
      });
      if (insertErr) throw insertErr;

      if (item.entityMetadata?.teamId && item.villageId) {
        import("@/lib/notifications").then(({ sendTeamMembersNotification }) => {
          const isVid = item.mediaType === "video";
          const teamName = item.entityMetadata?.teamName || "Team";
          sendTeamMembersNotification({
            teamId: item.entityMetadata?.teamId,
            villageId: item.villageId,
            title: `📸 ${teamName}: New ${isVid ? "Video" : "Photo"} Added`,
            message: item.content ? item.content.substring(0, 100) : `${isVid ? "A video" : "A photo"} was added.`,
            type: "general",
            actionUrl: `/teams?team=${item.entityMetadata?.teamId}&tab=media`,
            excludeUserId: item.userId,
          }).catch(err => console.warn("Failed to send team media notification:", err));
        }).catch(() => {});
      }
    } else if (entityType === "game_memory") {
      const { error: insertErr } = await (supabase as any).from("game_memories" as never).insert({
        game_id: item.entityMetadata?.gameId,
        user_id: item.userId,
        image_url: finalPreviewUrl,
        description: item.content || item.entityMetadata?.caption || null,
      } as never);
      if (insertErr) throw insertErr;
    } else if (entityType === "memory") {
      const { error: insertErr } = await (supabase as any).from("memories").insert({
        village_id: item.villageId,
        author_id: item.userId,
        caption: item.content || item.entityMetadata?.caption || null,
        image_urls: [finalPreviewUrl],
        location_tag: item.entityMetadata?.locationTag || null,
      });
      if (insertErr) throw insertErr;
    } else if (entityType === "feed_post") {
      const isVid = item.mediaType === "video" || (finalPreviewUrl && /\.(mp4|mov|webm|ogg|m4v)(\?|$)/i.test(finalPreviewUrl));
      const { error: insertErr } = await (supabase as any).from("posts").insert({
        village_id: item.villageId,
        author_id: item.userId,
        content: item.content || null,
        post_type: finalPreviewUrl ? (isVid ? "video" : "image") : "text",
        media_urls: finalPreviewUrl ? [finalPreviewUrl] : null,
        location_tag: item.entityMetadata?.locationTag || null,
        is_announcement: item.isAnnouncement ?? false,
        is_pinned: item.isPinned ?? false,
      });
      if (insertErr) throw insertErr;
    } else {
      // Default: village_statuses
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
      statusPostId = statusPost?.id;
      recordDiagnosticEvent(item.diagnosticRunId, "SUPABASE_END", { statusId: statusPostId });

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

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("village-status-uploaded", {
          detail: { villageId: item.villageId, statusId: statusPostId },
        }));
      }
    }

    if (abortCtrl.signal.aborted) throw new Error("Cancelled by user");

    // 5. Completed — fire entity-specific event for instant UI invalidation
    item.status = "completed";
    item.progress = 100;
    await saveQueueItem(item);

    recordDiagnosticEvent(item.diagnosticRunId, "UPLOAD_COMPLETED");
    completeUploadDiagnosticRun(item.diagnosticRunId);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("entity-upload-completed", {
        detail: {
          jobId: item.id,
          entityType,
          entityMetadata: item.entityMetadata,
          publicUrl: finalPreviewUrl,
        },
      }));
    }

    // Immediately remove from IndexedDB queue to prevent stale re-upload triggers on page reload
    deleteQueueItem(item.id).catch(() => {});

  } catch (error: any) {
    console.error("Upload job failed", error);
    removeSpeedInfo(item.id);

    const { cancelledJobIds } = await import("@/features/status/services/StatusQueueService");
    if (cancelledJobIds.has(item.id) || error?.message === "Cancelled by user" || abortCtrl.signal.aborted) {
      return;
    }

    // Re-read from DB — the item may have been paused while we were in the error handler.
    // Without this re-read, a racing saveQueueItem could overwrite the paused status.
    const currentDBItem = await getQueueItem(item.id).catch(() => null);
    if (!currentDBItem || currentDBItem.status === "paused" || cancelledJobIds.has(item.id)) {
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
