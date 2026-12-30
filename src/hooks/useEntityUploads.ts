import { useState, useEffect, useCallback, useMemo } from "react";
import {
  QueueItem,
  QueueEntityType,
  subscribeToQueue,
  cancelQueueItem,
  retryQueueItem,
  pauseQueueItem,
  resumeQueueItem,
} from "@/services/uploadQueueService";

export interface UseEntityUploadsResult {
  items: QueueItem[];
  activeUploads: QueueItem[];
  completedUploads: QueueItem[];
  failedUploads: QueueItem[];
  activeCount: number;
  isUploading: boolean;
  cancelJob: (id: string) => Promise<void>;
  retryJob: (id: string) => Promise<void>;
  pauseJob: (id: string) => Promise<void>;
  resumeJob: (id: string) => Promise<void>;
}

/**
 * Hook for pages to observe and control uploads relevant to their domain
 * (e.g., team_media for a specific team, game_memory for a specific game, memories, etc.)
 * Survives page navigation because the queue executes in the global background layer.
 */
export function useEntityUploads(
  entityType?: QueueEntityType,
  entityId?: string
): UseEntityUploadsResult {
  const [allQueueItems, setAllQueueItems] = useState<QueueItem[]>([]);

  useEffect(() => {
    const unsubscribe = subscribeToQueue((jobs) => {
      setAllQueueItems(jobs);
    });
    return () => unsubscribe();
  }, []);

  const items = useMemo(() => {
    return allQueueItems.filter((job) => {
      if (entityType && job.entityType !== entityType) {
        return false;
      }
      if (entityId) {
        const meta = job.entityMetadata;
        if (!meta) return false;
        if (
          meta.teamId !== entityId &&
          meta.gameId !== entityId &&
          meta.villageId !== entityId &&
          job.villageId !== entityId
        ) {
          return false;
        }
      }
      return true;
    });
  }, [allQueueItems, entityType, entityId]);

  const activeUploads = useMemo(() => {
    return items.filter((j) =>
      ["queued", "preparing", "compressing", "uploading", "processing", "publishing"].includes(j.status)
    );
  }, [items]);

  const completedUploads = useMemo(() => {
    return items.filter((j) => j.status === "completed");
  }, [items]);

  const failedUploads = useMemo(() => {
    return items.filter((j) => j.status === "failed");
  }, [items]);

  const cancelJob = useCallback(async (id: string) => {
    await cancelQueueItem(id);
  }, []);

  const retryJob = useCallback(async (id: string) => {
    await retryQueueItem(id);
  }, []);

  const pauseJob = useCallback(async (id: string) => {
    await pauseQueueItem(id);
  }, []);

  const resumeJob = useCallback(async (id: string) => {
    await resumeQueueItem(id);
  }, []);

  return {
    items,
    activeUploads,
    completedUploads,
    failedUploads,
    activeCount: activeUploads.length,
    isUploading: activeUploads.length > 0,
    cancelJob,
    retryJob,
    pauseJob,
    resumeJob,
  };
}

export default useEntityUploads;
