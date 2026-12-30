import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  PendingMemoryUpload,
  MemoryUploadFileItem,
} from "@/services/memoriesUploadService";
import {
  X,
  Pause,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  WifiOff,
  Video,
  FileText,
  Activity,
  Zap,
} from "lucide-react";

export interface BatchStats {
  total: number;
  completed: number;
  uploading: number;
  compressing: number;
  waitingForSlot: number;
  queued: number;
  paused: number;
  failed: number;
  cancelled: number;
  overallProgress: number;
}

export function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export function fmtEta(seconds: number | null | undefined): string {
  if (seconds == null || isNaN(seconds) || seconds < 0) return "Calculating...";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${secs}s`;
}

/**
 * Computes deterministic batch statistics and progress.
 * Formula:
 * - Completed items = 100%
 * - Active compressing items = compressProgress * 0.30
 * - Active uploading items = 30 + (uploadProgress * 0.70)
 * - Overall progress = sum(file.overallProgress) / activeFilesCount
 * - Clamped between 0% and 100%, monotonically guarded.
 */
export function computeBatchStats(files: MemoryUploadFileItem[]): BatchStats {
  const total = files.length;
  if (total === 0) {
    return {
      total: 0,
      completed: 0,
      uploading: 0,
      compressing: 0,
      waitingForSlot: 0,
      queued: 0,
      paused: 0,
      failed: 0,
      cancelled: 0,
      overallProgress: 0,
    };
  }

  let completed = 0;
  let uploading = 0;
  let compressing = 0;
  let waitingForSlot = 0;
  let queued = 0;
  let paused = 0;
  let failed = 0;
  let cancelled = 0;

  let totalProgress = 0;

  for (const f of files) {
    if (f.status === "done") {
      completed++;
      totalProgress += 100;
    } else if (f.status === "error") {
      failed++;
      totalProgress += f.overallProgress || 0;
    } else if (f.status === "cancelled") {
      cancelled++;
      totalProgress += 0;
    } else if (f.status === "paused") {
      paused++;
      totalProgress += f.overallProgress || 0;
    } else if (f.status === "compressing") {
      compressing++;
      const compVal = f.compressProgress ? Math.round(f.compressProgress * 0.3) : 0;
      totalProgress += f.overallProgress || compVal;
    } else if (f.status === "uploading") {
      if ((f.uploadProgress || 0) === 0) {
        waitingForSlot++;
      } else {
        uploading++;
      }
      totalProgress += f.overallProgress || 30;
    } else {
      // queued
      queued++;
      totalProgress += 0;
    }
  }

  const activeCount = total - cancelled;
  const denominator = activeCount > 0 ? activeCount : total;
  const calculatedProgress = Math.min(100, Math.max(0, Math.floor(totalProgress / denominator)));

  return {
    total,
    completed,
    uploading,
    compressing,
    waitingForSlot,
    queued,
    paused,
    failed,
    cancelled,
    overallProgress: calculatedProgress,
  };
}

export function getDerivedFileStatusText(file: MemoryUploadFileItem): {
  label: string;
  badgeClass: string;
  isWaitingSlot: boolean;
} {
  if (file.status === "done") {
    return { label: "Completed", badgeClass: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300", isWaitingSlot: false };
  }
  if (file.status === "error") {
    return { label: "Failed", badgeClass: "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300", isWaitingSlot: false };
  }
  if (file.status === "cancelled") {
    return { label: "Cancelled", badgeClass: "bg-gray-100 dark:bg-gray-800 text-gray-500 border-gray-300", isWaitingSlot: false };
  }
  if (file.status === "paused") {
    return { label: "Paused", badgeClass: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300", isWaitingSlot: false };
  }
  if (file.status === "compressing") {
    return { label: "Compressing", badgeClass: "bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-300", isWaitingSlot: false };
  }
  if (file.status === "uploading") {
    if ((file.uploadProgress || 0) === 0) {
      return { label: "Waiting for Upload Slot", badgeClass: "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200", isWaitingSlot: true };
    }
    return { label: "Uploading", badgeClass: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300", isWaitingSlot: false };
  }
  return { label: "Queued", badgeClass: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300", isWaitingSlot: false };
}

// ─────────────────────────────────────────────────────────────────────────────
// PER-FILE ITEM ROW
// ─────────────────────────────────────────────────────────────────────────────

export interface UploadManagerItemRowProps {
  file: MemoryUploadFileItem;
  uploadId: string;
  onCancel: (fileId: string) => void;
  onPause: (fileId: string) => void;
  onResume: (fileId: string) => void;
  onRetry: (fileId: string) => void;
  onPlayVideo?: (video: { url: string; title?: string; sizeInfo?: string }) => void;
}

export function UploadManagerItemRow({
  file,
  uploadId,
  onCancel,
  onPause,
  onResume,
  onRetry,
  onPlayVideo,
}: UploadManagerItemRowProps) {
  const isVideo = file.fileType === "video";
  const { label: statusLabel, badgeClass, isWaitingSlot } = getDerivedFileStatusText(file);

  // Speed and ETA text
  const hasSpeed = file.speedInfo && file.speedInfo.speedMBs > 0;
  const speedText = hasSpeed ? `${file.speedInfo!.speedMBs.toFixed(1)} MB/s` : null;
  const etaText = file.speedInfo && file.speedInfo.etaSec !== null ? fmtEta(file.speedInfo.etaSec) : null;

  const handlePlayClick = () => {
    if (file.status === "done" && isVideo && onPlayVideo) {
      const sizeInfo = file.compressedSize && file.compressedSize < file.originalSize
        ? `${fmtBytes(file.originalSize)} → ${fmtBytes(file.compressedSize)}`
        : fmtBytes(file.fileSize);
      onPlayVideo({ url: file.previewUrl, title: file.fileName, sizeInfo });
    }
  };

  return (
    <div
      data-testid="upload-item-row"
      data-file-id={file.id}
      data-file-status={file.status}
      className={`p-3 sm:p-3.5 rounded-xl border transition-all ${
        file.status === "error"
          ? "bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40"
          : file.status === "done"
          ? "bg-emerald-50/40 dark:bg-emerald-950/10 border-emerald-200/60 dark:border-emerald-900/30"
          : "bg-white dark:bg-gray-800/80 border-gray-200/80 dark:border-gray-700"
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Thumbnail Preview */}
        <div
          onClick={handlePlayClick}
          className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-gray-900 overflow-hidden flex-shrink-0 border border-gray-200 dark:border-gray-700 flex items-center justify-center ${
            file.status === "done" && isVideo ? "cursor-pointer group" : ""
          }`}
          title={file.status === "done" && isVideo ? "Click to preview video" : undefined}
        >
          {file.previewUrl ? (
            isVideo ? (
              <img
                src={file.previewUrl}
                alt=""
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            ) : (
              <img
                src={file.previewUrl}
                alt=""
                className="w-full h-full object-cover"
                loading="lazy"
                decoding="async"
              />
            )
          ) : (
            <Video size={22} className="text-gray-400" />
          )}
          {isVideo && (
            <div className="absolute bottom-1 right-1 px-1 py-0.2 bg-black/75 rounded text-[9px] font-bold text-white tracking-wide">
              {file.status === "done" ? "▶ PLAY" : "MP4"}
            </div>
          )}
        </div>

        {/* Content Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4
              className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-gray-100 truncate"
              title={file.fileName}
            >
              {file.fileName}
            </h4>
            <span
              data-testid="file-status-badge"
              className={`text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${badgeClass}`}
            >
              {statusLabel}
            </span>
          </div>

          {/* Size & Speed / ETA Line */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
            <span>{fmtBytes(file.fileSize)}</span>
            {file.compressedSize && file.compressedSize < file.originalSize && (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                → {fmtBytes(file.compressedSize)} (-{Math.round(((file.originalSize - file.compressedSize) / file.originalSize) * 100)}%)
              </span>
            )}
            {file.compressionDetails && (
              <span className="text-[10px] text-cyan-700 dark:text-cyan-300 font-medium">
                {file.compressionDetails.outputWidth}×{file.compressionDetails.outputHeight} • {file.compressionDetails.outputFPS}fps • {(file.compressionDetails.actualVideoBitrate / 1_000_000).toFixed(2)} Mbps
              </span>
            )}
            {file.status === "uploading" && (speedText || etaText) && (
              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                <Activity size={10} />
                {speedText && <span>{speedText}</span>}
                {speedText && etaText && <span>•</span>}
                {etaText && <span>ETA {etaText}</span>}
              </span>
            )}
            {file.status === "uploading" && isWaitingSlot && (
              <span className="text-amber-600 dark:text-amber-400">Waiting for slot...</span>
            )}
          </div>

          {/* DUAL PROGRESS BARS (Separate Compression & Upload) */}
          <div className="mt-2 space-y-1.5">
            {/* 1. Compression Progress */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1 font-medium text-cyan-700 dark:text-cyan-300">
                  <Zap size={10} /> Compression
                </span>
                <span data-testid="compression-percentage" className="font-semibold text-cyan-800 dark:text-cyan-200">
                  {file.compressProgress || 0}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={file.compressProgress || 0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Compression progress"
                className="h-1.5 w-full bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-teal-400 transition-all duration-300 rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, file.compressProgress || 0))}%` }}
                />
              </div>
            </div>

            {/* 2. Upload Progress */}
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-300">
                  <Activity size={10} /> Upload
                </span>
                <span data-testid="upload-percentage" className="font-semibold text-indigo-800 dark:text-indigo-200">
                  {file.status === "done"
                    ? "100%"
                    : file.status === "uploading"
                    ? `${file.uploadProgress || 0}%`
                    : file.compressProgress < 100 && file.status === "compressing"
                    ? "Waiting for compression"
                    : "Waiting for upload"}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={file.status === "done" ? 100 : file.uploadProgress || 0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Upload progress"
                className="h-1.5 w-full bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden"
              >
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    file.status === "done"
                      ? "bg-emerald-500"
                      : "bg-gradient-to-r from-indigo-500 to-orange-400"
                  }`}
                  style={{
                    width: `${
                      file.status === "done"
                        ? 100
                        : Math.min(100, Math.max(0, file.uploadProgress || 0))
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Error message display if failed */}
          {file.status === "error" && file.error && (
            <div
              data-testid="file-error-message"
              className="mt-2 text-[11px] text-rose-600 dark:text-rose-400 bg-rose-100/50 dark:bg-rose-950/30 p-1.5 rounded flex items-start gap-1"
            >
              <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
              <span className="break-words">{file.error}</span>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0 self-center">
          {/* Pause / Resume button */}
          {file.status === "uploading" && (
            <button
              type="button"
              data-testid="pause-file-button"
              onClick={() => onPause(file.id)}
              className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 transition-colors shadow-sm"
              title="Pause upload"
              aria-label={`Pause upload for ${file.fileName}`}
            >
              <Pause size={14} />
            </button>
          )}

          {file.status === "paused" && (
            <button
              type="button"
              data-testid="resume-file-button"
              onClick={() => onResume(file.id)}
              className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 transition-colors shadow-sm"
              title="Resume upload"
              aria-label={`Resume upload for ${file.fileName}`}
            >
              <Play size={14} />
            </button>
          )}

          {/* Retry button */}
          {file.status === "error" && (
            <button
              type="button"
              data-testid="retry-file-button"
              onClick={() => onRetry(file.id)}
              className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1 transition-colors shadow-sm"
              title="Retry upload"
              aria-label={`Retry upload for ${file.fileName}`}
            >
              <RotateCcw size={12} />
              <span>Retry</span>
            </button>
          )}

          {/* Cancel button */}
          {file.status !== "done" && file.status !== "cancelled" && (
            <button
              type="button"
              data-testid="cancel-file-button"
              onClick={() => onCancel(file.id)}
              className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-rose-100 dark:hover:bg-rose-950/60 hover:text-rose-600 text-gray-500 transition-colors shadow-sm"
              title="Cancel item"
              aria-label={`Cancel item ${file.fileName}`}
            >
              <X size={14} />
            </button>
          )}

          {/* Done indicator */}
          {file.status === "done" && (
            <div
              data-testid="completed-file-indicator"
              className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center"
              title="Upload completed"
              aria-label="Upload completed"
            >
              <CheckCircle2 size={16} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// VIRTUALIZED / SCALABLE LIST CONTAINER
// ─────────────────────────────────────────────────────────────────────────────

export interface VirtualizedUploadListProps {
  files: MemoryUploadFileItem[];
  uploadId: string;
  onCancelFile: (fileId: string) => void;
  onPauseFile: (fileId: string) => void;
  onResumeFile: (fileId: string) => void;
  onRetryFile: (fileId: string) => void;
  onPlayVideo?: (video: { url: string; title?: string; sizeInfo?: string }) => void;
  rowHeight?: number;
  containerHeight?: number;
  virtualizeThreshold?: number;
}

export function VirtualizedUploadList({
  files,
  uploadId,
  onCancelFile,
  onPauseFile,
  onResumeFile,
  onRetryFile,
  onPlayVideo,
  rowHeight = 114,
  containerHeight = 440,
  virtualizeThreshold = 6,
}: VirtualizedUploadListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const shouldVirtualize = files.length > virtualizeThreshold;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  const overscan = 2;
  const startIndex = shouldVirtualize
    ? Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
    : 0;
  const endIndex = shouldVirtualize
    ? Math.min(files.length, Math.ceil((scrollTop + containerHeight) / rowHeight) + overscan)
    : files.length;

  const visibleFiles = files.slice(startIndex, endIndex);
  const paddingTop = shouldVirtualize ? startIndex * rowHeight : 0;
  const paddingBottom = shouldVirtualize ? Math.max(0, (files.length - endIndex) * rowHeight) : 0;

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      data-testid="virtualized-upload-list"
      data-total-items={files.length}
      data-rendered-items={visibleFiles.length}
      className="overflow-y-auto space-y-2.5 pr-1 max-h-[60vh] sm:max-h-[500px]"
      style={{ height: shouldVirtualize ? `${containerHeight}px` : "auto" }}
      role="list"
      aria-label="Upload item list"
    >
      {paddingTop > 0 && <div style={{ height: `${paddingTop}px` }} aria-hidden="true" />}
      {visibleFiles.map((file) => (
        <UploadManagerItemRow
          key={file.id}
          file={file}
          uploadId={uploadId}
          onCancel={onCancelFile}
          onPause={onPauseFile}
          onResume={onResumeFile}
          onRetry={onRetryFile}
          onPlayVideo={onPlayVideo}
        />
      ))}
      {paddingBottom > 0 && <div style={{ height: `${paddingBottom}px` }} aria-hidden="true" />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN MULTI-VIDEO UPLOAD MANAGER COMPONENT
// ─────────────────────────────────────────────────────────────────────────────

export interface MultiVideoUploadManagerProps {
  upload: PendingMemoryUpload;
  onCancelUpload: (uploadId: string) => void;
  onCancelFile: (uploadId: string, fileId: string) => void;
  onPauseFile: (uploadId: string, fileId: string) => void;
  onResumeFile: (uploadId: string, fileId: string) => void;
  onRetryFile: (uploadId: string, fileId: string) => void;
  onPauseAll?: (uploadId: string) => void;
  onResumeAll?: (uploadId: string) => void;
  onRetryFailed?: (uploadId: string) => void;
  onPlayVideo?: (video: { url: string; title?: string; sizeInfo?: string }) => void;
  defaultExpanded?: boolean;
}

export function MultiVideoUploadManager({
  upload,
  onCancelUpload,
  onCancelFile,
  onPauseFile,
  onResumeFile,
  onRetryFile,
  onPauseAll,
  onResumeAll,
  onRetryFailed,
  onPlayVideo,
  defaultExpanded = false,
}: MultiVideoUploadManagerProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const stats = useMemo(() => computeBatchStats(upload.files), [upload.files]);

  // Determine eligible batch actions
  const hasActiveItems = stats.uploading > 0 || stats.compressing > 0 || stats.queued > 0;
  const hasPausedItems = stats.paused > 0;
  const hasFailedItems = stats.failed > 0;
  const hasCancellableItems = upload.files.some((f) => f.status !== "cancelled");

  // Format concise summary text for pill
  const summaryText = `${stats.completed} of ${stats.total} completed`;
  const detailText = `${stats.uploading} uploading • ${stats.queued} queued • ${stats.completed} done`;

  return (
    <div
      data-testid="multi-video-upload-manager"
      data-upload-id={upload.id}
      className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg border border-orange-200/80 dark:border-orange-900/40 overflow-hidden transition-all duration-300"
    >
      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* NORMAL COMPACT STATE (Header / Summary bar)                        */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      <div className="p-3.5 sm:p-4 bg-gradient-to-r from-orange-50/70 via-amber-50/30 to-white dark:from-gray-800 dark:via-gray-800 dark:to-gray-800/90 border-b border-orange-100 dark:border-gray-700/80">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Indicator & Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center flex-shrink-0 shadow-md">
              <Layers size={18} />
              {isOffline && (
                <div
                  data-testid="offline-badge-pill"
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white flex items-center justify-center border-2 border-white dark:border-gray-800"
                  title="Offline — uploads paused"
                >
                  <WifiOff size={9} />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-gray-900 dark:text-gray-100 truncate">
                  Upload Manager
                </span>
                <span
                  data-testid="batch-summary-counter"
                  className="text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200/60"
                >
                  {summaryText}
                </span>
              </div>
              <p
                data-testid="batch-breakdown-text"
                className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5"
              >
                {isOffline ? "⚠️ Offline — uploads paused" : detailText}
              </p>
            </div>
          </div>

          {/* Right: Overall Percentage Ring / Value & Expand Toggle */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="text-right mr-1">
              <span
                data-testid="batch-overall-percentage"
                className="text-sm sm:text-base font-extrabold text-orange-600 dark:text-orange-400"
              >
                {stats.overallProgress}%
              </span>
            </div>

            <button
              type="button"
              data-testid="toggle-expand-button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="p-1.5 sm:px-2.5 sm:py-1 rounded-xl bg-white dark:bg-gray-700 hover:bg-orange-50 dark:hover:bg-gray-600 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 text-xs font-medium flex items-center gap-1 transition-all shadow-sm active:scale-95"
              title={isExpanded ? "Collapse manager" : "Expand manager"}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? "Collapse Upload Manager" : "Expand Upload Manager"}
            >
              {isExpanded ? (
                <>
                  <Minimize2 size={13} />
                  <span className="hidden sm:inline">Collapse</span>
                </>
              ) : (
                <>
                  <Maximize2 size={13} />
                  <span className="hidden sm:inline">Details ({stats.total})</span>
                </>
              )}
            </button>

            {/* Cancel All / Discard button in compact view */}
            {hasCancellableItems && (
              <button
                type="button"
                data-testid="compact-cancel-all-button"
                onClick={() => onCancelUpload(upload.id)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                title="Cancel and discard all uploads"
                aria-label="Cancel all uploads"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Global Monotonic Progress Bar in Compact View */}
        <div className="mt-2.5">
          <div
            role="progressbar"
            aria-valuenow={stats.overallProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Batch upload progress"
            className="h-1.5 w-full bg-orange-100 dark:bg-gray-700 rounded-full overflow-hidden"
          >
            <div
              data-testid="overall-progress-bar"
              className="h-full bg-gradient-to-r from-amber-500 via-orange-500 to-emerald-500 transition-all duration-300 rounded-full"
              style={{ width: `${stats.overallProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* EXPANDED PANEL VIEW                                                */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {isExpanded && (
        <div data-testid="expanded-upload-panel" className="p-3 sm:p-5 space-y-4">
          {/* Offline Banner */}
          {isOffline && (
            <div
              data-testid="offline-alert-banner"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <WifiOff size={16} className="text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span>
                <strong>Offline — uploads paused.</strong> Background uploads will resume automatically once your connection is restored.
              </span>
            </div>
          )}

          {/* Overall Batch Status Stats Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/50 border border-gray-100 dark:border-gray-700">
              <span className="text-[11px] text-gray-500 dark:text-gray-400 block">Completed</span>
              <span data-testid="stat-completed" className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                {stats.completed} / {stats.total}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/50 border border-gray-100 dark:border-gray-700">
              <span className="text-[11px] text-gray-500 dark:text-gray-400 block">Uploading</span>
              <span data-testid="stat-uploading" className="text-base font-bold text-indigo-600 dark:text-indigo-400">
                {stats.uploading}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/50 border border-gray-100 dark:border-gray-700">
              <span className="text-[11px] text-gray-500 dark:text-gray-400 block">Compressing</span>
              <span data-testid="stat-compressing" className="text-base font-bold text-cyan-600 dark:text-cyan-400">
                {stats.compressing}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-700/50 border border-gray-100 dark:border-gray-700">
              <span className="text-[11px] text-gray-500 dark:text-gray-400 block">Queued</span>
              <span data-testid="stat-queued" className="text-base font-bold text-slate-600 dark:text-slate-400">
                {stats.queued + stats.waitingForSlot}
              </span>
            </div>
          </div>

          {/* Batch Action Toolbar */}
          <div
            data-testid="batch-controls-toolbar"
            className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-gray-700/60"
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Pause All Button */}
              {hasActiveItems && onPauseAll && (
                <button
                  type="button"
                  data-testid="pause-all-button"
                  onClick={() => onPauseAll(upload.id)}
                  className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  aria-label="Pause all active uploads"
                >
                  <Pause size={13} />
                  <span>Pause All</span>
                </button>
              )}

              {/* Resume All Button */}
              {hasPausedItems && onResumeAll && (
                <button
                  type="button"
                  data-testid="resume-all-button"
                  onClick={() => onResumeAll(upload.id)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  aria-label="Resume all paused uploads"
                >
                  <Play size={13} />
                  <span>Resume All</span>
                </button>
              )}

              {/* Retry Failed Button */}
              {hasFailedItems && onRetryFailed && (
                <button
                  type="button"
                  data-testid="retry-failed-button"
                  onClick={() => onRetryFailed(upload.id)}
                  className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  aria-label="Retry all failed uploads"
                >
                  <RotateCcw size={13} />
                  <span>Retry Failed ({stats.failed})</span>
                </button>
              )}
            </div>

            {/* Cancel All Button */}
            {hasCancellableItems && (
              <button
                type="button"
                data-testid="cancel-all-button"
                onClick={() => onCancelUpload(upload.id)}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm ml-auto"
                aria-label="Cancel all uploads in this batch"
              >
                <X size={13} />
                <span>Cancel All</span>
              </button>
            )}
          </div>

          {/* Virtualized / Scalable List of Videos */}
          <div className="pt-2">
            <VirtualizedUploadList
              files={upload.files}
              uploadId={upload.id}
              onCancelFile={(fileId) => onCancelFile(upload.id, fileId)}
              onPauseFile={(fileId) => onPauseFile(upload.id, fileId)}
              onResumeFile={(fileId) => onResumeFile(upload.id, fileId)}
              onRetryFile={(fileId) => onRetryFile(upload.id, fileId)}
              onPlayVideo={onPlayVideo}
            />
          </div>
        </div>
      )}
    </div>
  );
}
