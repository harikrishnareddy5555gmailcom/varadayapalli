import { useState, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  memoriesUploadService,
  PendingMemoryUpload,
  MemoryUploadFileItem,
} from "@/services/memoriesUploadService";

export type { PendingMemoryUpload, MemoryUploadFileItem };

export function useMemoriesUploadQueue() {
  const qc = useQueryClient();
  const [pendingUploads, setPendingUploads] = useState<PendingMemoryUpload[]>([]);

  useEffect(() => {
    memoriesUploadService.setQueryClient(qc);
    const unsubscribe = memoriesUploadService.subscribe((uploads) => {
      setPendingUploads(uploads);
    });
    return () => unsubscribe();
  }, [qc]);

  const enqueueUpload = useCallback(
    async (params: {
      villageId: string;
      authorId: string;
      authorName: string;
      authorAvatar: string | null;
      caption: string;
      locationTag?: string;
      files: Array<{ file: File; type: "image" | "video"; preview: string; isPreCompressed?: boolean }>;
      compressEnabled: boolean;
    }) => {
      return memoriesUploadService.enqueueMemoryUpload(params);
    },
    []
  );

  const cancelUpload = useCallback(async (uploadId: string) => {
    return memoriesUploadService.cancelUpload(uploadId);
  }, []);

  const cancelFileItem = useCallback(async (uploadId: string, fileId: string) => {
    return memoriesUploadService.cancelFileItem(uploadId, fileId);
  }, []);

  const retryFile = useCallback((uploadId: string, fileId: string) => {
    return memoriesUploadService.retryFile(uploadId, fileId);
  }, []);

  const pauseFile = useCallback(async (uploadId: string, fileId: string) => {
    return memoriesUploadService.pauseFileItem(uploadId, fileId);
  }, []);

  const resumeFile = useCallback(async (uploadId: string, fileId: string) => {
    return memoriesUploadService.resumeFileItem(uploadId, fileId);
  }, []);

  const pauseAll = useCallback(async (uploadId: string) => {
    return memoriesUploadService.pauseAll(uploadId);
  }, []);

  const resumeAll = useCallback(async (uploadId: string) => {
    return memoriesUploadService.resumeAll(uploadId);
  }, []);

  const retryFailed = useCallback((uploadId: string) => {
    return memoriesUploadService.retryFailed(uploadId);
  }, []);

  return {
    pendingUploads,
    enqueueUpload,
    cancelUpload,
    cancelFileItem,
    pauseFile,
    resumeFile,
    retryFile,
    pauseAll,
    resumeAll,
    retryFailed,
  };
}
