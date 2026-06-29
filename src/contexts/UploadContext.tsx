import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  QueueItem,
  subscribeToQueue,
  pauseQueueItem,
  resumeQueueItem,
  cancelQueueItem,
  addToUploadQueue,
  recoverStuckJobs,
  triggerQueueProcessing,
} from "../services/uploadQueueService";

interface UploadContextType {
  uploadJobs: QueueItem[];
  addToQueue: (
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
  ) => Promise<string>;
  pauseJob: (id: string) => Promise<void>;
  resumeJob: (id: string) => Promise<void>;
  cancelJob: (id: string) => Promise<void>;
}

const UploadContext = createContext<UploadContextType | null>(null);

export const UploadProvider = ({ children }: { children: React.ReactNode }) => {
  const [uploadJobs, setUploadJobs] = useState<QueueItem[]>([]);

  useEffect(() => {
    // Attempt recovery on mount
    recoverStuckJobs().catch(console.error);
    triggerQueueProcessing();

    // Subscribe to IndexedDB changes to sync with React state
    const unsubscribe = subscribeToQueue((jobs) => {
      setUploadJobs(jobs);
    });
    return () => unsubscribe();
  }, []);

  const addToQueue = useCallback(
    async (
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
    ) => {
      return addToUploadQueue(userId, villageId, content, mediaFile, options);
    },
    []
  );

  const pauseJob = useCallback(async (id: string) => {
    // Optimistic instant UI update — feels like WhatsApp
    setUploadJobs(prev => prev.map(j => j.id === id ? { ...j, status: "paused" as const } : j));
    await pauseQueueItem(id);
  }, []);

  const resumeJob = useCallback(async (id: string) => {
    // Optimistic instant UI update
    setUploadJobs(prev => prev.map(j => j.id === id ? { ...j, status: "queued" as const, progress: 0 } : j));
    await resumeQueueItem(id);
  }, []);

  const cancelJob = useCallback(async (id: string) => {
    // Optimistic instant UI update — remove immediately from list
    setUploadJobs(prev => prev.filter(j => j.id !== id));
    await cancelQueueItem(id);
  }, []);

  return (
    <UploadContext.Provider value={{ uploadJobs, addToQueue, pauseJob, resumeJob, cancelJob }}>
      {children}
    </UploadContext.Provider>
  );
};

export const useUploads = () => {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error("useUploads must be used inside UploadProvider");
  return ctx;
};
