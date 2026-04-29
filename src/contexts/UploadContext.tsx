import React, { createContext, useContext, useState } from "react";

export interface UploadJob {
  id: string;
  file: File;
  preview: string;
  type: "image" | "video";
  status: "queued" | "compressing" | "uploading" | "done" | "error" | "paused";
  progress: number;
  compressProgress: number;
  publicUrl?: string;
  error?: string;
  originalSize: number;
  compressedSize?: number;
  retryCount: number;
  startedAt?: number;
  lastProgressAt?: number;
}

interface UploadContextType {
  uploadJobs: UploadJob[];
  setUploadJobs: React.Dispatch<React.SetStateAction<UploadJob[]>>;
}

const UploadContext = createContext<UploadContextType | null>(null);

export const UploadProvider = ({ children }: { children: React.ReactNode }) => {
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);

  return (
    <UploadContext.Provider value={{ uploadJobs, setUploadJobs }}>
      {children}
    </UploadContext.Provider>
  );
};

export const useUploads = () => {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error("useUploads must be used inside UploadProvider");
  return ctx;
};
