/**
 * uploadDiagnosticService.ts
 *
 * PHASE 1A — Read-Only Runtime Diagnostic Instrumentation.
 * Measures the Village video upload pipeline from user file entry to completion.
 *
 * PROHIBITIONS STRICTLY ENFORCED:
 * - NO optimization, NO architecture changes, NO behavior changes.
 * - NO media files, Blobs, ArrayBuffers, or secrets stored in diagnostics.
 * - Uses performance.now() for timing.
 * - Development-only global window.__VME_DIAGNOSTIC__.
 */

export interface DiagnosticEvent {
  runId: string;
  event: string;
  timestampMs: number;
  relativeMs: number;
  durationMs?: number;
  data?: Record<string, unknown>;
}

export interface IDBSaveSummary {
  count: number;
  totalDurationMs: number;
  maxDurationMs: number;
  avgDurationMs: number;
}

export interface UploadDiagnosticRun {
  runId: string;
  startTime: number;
  endTime?: number;
  events: DiagnosticEvent[];
  fileInfo: {
    name?: string;
    size?: number;
    type?: string;
  };
  idbSaves: {
    durationMs: number;
    fileSize?: number;
    operation?: string;
    timestampMs: number;
  }[];
  ui40TimestampMs?: number;
  ui41TimestampMs?: number;
  ui40State?: string;
  ui41State?: string;
  deltaUi40To41Ms?: number;

  cloudinary40TimestampMs?: number;
  cloudinary41TimestampMs?: number;
  deltaCloudinary40To41Ms?: number;
  cloudinaryMilestonesRecorded: Set<number>;
}

const activeRuns = new Map<string, UploadDiagnosticRun>();
const completedRuns: UploadDiagnosticRun[] = [];
let latestRunId: string | null = null;

function sanitizeData(data?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!data) return undefined;
  const safeData: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(data)) {
    // Strip Blobs, Files, ArrayBuffers, functions, and secret keys
    if (
      val instanceof Blob ||
      val instanceof File ||
      val instanceof ArrayBuffer ||
      typeof val === "function" ||
      key.toLowerCase().includes("secret") ||
      key.toLowerCase().includes("token") ||
      key.toLowerCase().includes("key") ||
      key.toLowerCase().includes("auth")
    ) {
      continue;
    }
    safeData[key] = val;
  }
  return Object.keys(safeData).length > 0 ? safeData : undefined;
}

export function startUploadDiagnosticRun(
  existingRunId?: string,
  fileMeta?: File | { name?: string; size?: number; type?: string }
): string {
  const runId = existingRunId || `diagnostic-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = performance.now();

  const fileInfo = fileMeta
    ? {
        name: "name" in fileMeta ? fileMeta.name : undefined,
        size: fileMeta.size,
        type: fileMeta.type,
      }
    : {};

  const run: UploadDiagnosticRun = {
    runId,
    startTime: now,
    events: [],
    fileInfo,
    idbSaves: [],
    cloudinaryMilestonesRecorded: new Set(),
  };

  activeRuns.set(runId, run);
  latestRunId = runId;

  recordDiagnosticEvent(runId, "USER_SELECTED", {
    fileSize: fileInfo.size,
    fileType: fileInfo.type,
    fileName: fileInfo.name,
  });

  return runId;
}

export function recordDiagnosticEvent(
  runId: string | undefined,
  eventName: string,
  data?: Record<string, unknown>,
  durationMs?: number
): void {
  if (!runId) return;
  const run = activeRuns.get(runId);
  if (!run) return;

  const now = performance.now();
  const relativeMs = Math.round((now - run.startTime) * 100) / 100;

  const evt: DiagnosticEvent = {
    runId,
    event: eventName,
    timestampMs: now,
    relativeMs,
    ...(durationMs != null ? { durationMs: Math.round(durationMs * 100) / 100 } : {}),
    ...(sanitizeData(data) ? { data: sanitizeData(data) } : {}),
  };

  run.events.push(evt);
}

export function recordIDBSaveTiming(
  runId: string | undefined,
  durationMs: number,
  fileSize?: number,
  operation?: string
): void {
  if (!runId) return;
  const run = activeRuns.get(runId);
  if (!run) return;

  const now = performance.now();
  run.idbSaves.push({
    durationMs: Math.round(durationMs * 100) / 100,
    fileSize,
    operation,
    timestampMs: now,
  });

  recordDiagnosticEvent(runId, "IDB_SAVE_END", {
    operation,
    fileSize,
    durationMs: Math.round(durationMs * 100) / 100,
  });
}

export function recordCloudinaryNativeProgress(
  runId: string | undefined,
  nativePercent: number,
  loadedBytes: number,
  totalBytes: number
): void {
  if (!runId) return;
  const run = activeRuns.get(runId);
  if (!run) return;

  const milestones = [1, 5, 10, 20, 40, 50, 60, 70, 80, 90, 100];
  const now = performance.now();

  for (const m of milestones) {
    if (nativePercent >= m && !run.cloudinaryMilestonesRecorded.has(m)) {
      run.cloudinaryMilestonesRecorded.add(m);

      if (m === 40 && !run.cloudinary40TimestampMs) {
        run.cloudinary40TimestampMs = now;
        recordDiagnosticEvent(runId, "CLOUDINARY_PROGRESS_40_REACHED", { loadedBytes, totalBytes });
      }
      if (m === 41 || (m === 50 && !run.cloudinary41TimestampMs)) {
        if (!run.cloudinary41TimestampMs) {
          run.cloudinary41TimestampMs = now;
          if (run.cloudinary40TimestampMs) {
            run.deltaCloudinary40To41Ms = Math.round((now - run.cloudinary40TimestampMs) * 100) / 100;
          }
          recordDiagnosticEvent(runId, "CLOUDINARY_PROGRESS_41_REACHED", {
            loadedBytes,
            totalBytes,
            deltaCloudinary40To41Ms: run.deltaCloudinary40To41Ms,
          });
        }
      }

      recordDiagnosticEvent(runId, `CLOUDINARY_PROGRESS_${m}_MILESTONE`, {
        nativePercent: m,
        loadedBytes,
        totalBytes,
      });
    }
  }
}

export function recordUIProgress(
  runId: string | undefined,
  uiPercent: number,
  currentState?: string
): void {
  if (!runId) return;
  const run = activeRuns.get(runId);
  if (!run) return;

  const now = performance.now();

  if (uiPercent >= 40 && !run.ui40TimestampMs) {
    run.ui40TimestampMs = now;
    run.ui40State = currentState;
    recordDiagnosticEvent(runId, "UI_PROGRESS_40_REACHED", {
      uiPercent,
      state: currentState,
    });
  }

  if (uiPercent >= 41 && !run.ui41TimestampMs) {
    run.ui41TimestampMs = now;
    run.ui41State = currentState;

    if (run.ui40TimestampMs) {
      run.deltaUi40To41Ms = Math.round((now - run.ui40TimestampMs) * 100) / 100;
    }

    recordDiagnosticEvent(runId, "UI_PROGRESS_41_REACHED", {
      uiPercent,
      state: currentState,
      deltaUi40To41Ms: run.deltaUi40To41Ms,
    });
  }
}

export function completeUploadDiagnosticRun(runId: string | undefined): void {
  if (!runId) return;
  const run = activeRuns.get(runId);
  if (!run) return;

  const now = performance.now();
  run.endTime = now;

  recordDiagnosticEvent(runId, "DIAGNOSTIC_COMPLETED", {
    totalDurationMs: Math.round((now - run.startTime) * 100) / 100,
  });

  completedRuns.push(run);
  activeRuns.delete(runId);

  // Emit compact report automatically in dev console
  console.log(formatDiagnosticReportText(run));
}

export function calculateIDBSummary(run: UploadDiagnosticRun): IDBSaveSummary {
  const saves = run.idbSaves;
  if (saves.length === 0) {
    return { count: 0, totalDurationMs: 0, maxDurationMs: 0, avgDurationMs: 0 };
  }

  const count = saves.length;
  let total = 0;
  let max = 0;

  for (const s of saves) {
    total += s.durationMs;
    if (s.durationMs > max) max = s.durationMs;
  }

  return {
    count,
    totalDurationMs: Math.round(total * 100) / 100,
    maxDurationMs: Math.round(max * 100) / 100,
    avgDurationMs: Math.round((total / count) * 100) / 100,
  };
}

export function formatDiagnosticReportText(run: UploadDiagnosticRun): string {
  const totalEndToEndMs = run.endTime
    ? Math.round((run.endTime - run.startTime) * 100) / 100
    : Math.round((performance.now() - run.startTime) * 100) / 100;

  const idb = calculateIDBSummary(run);

  // Extract key event timings
  const queueStart = run.events.find((e) => e.event === "QUEUE_STARTED")?.relativeMs;
  const compStart = run.events.find((e) => e.event === "COMPRESSION_START")?.relativeMs;
  const compEnd = run.events.find((e) => e.event === "COMPRESSION_END")?.relativeMs;
  const compDecision = run.events.find((e) => e.event === "COMPRESSION_DECISION")?.data;

  const vmeAnalyzeStart = run.events.find((e) => e.event === "VME_ANALYZE_START")?.relativeMs;
  const vmeAnalyzeEnd = run.events.find((e) => e.event === "VME_ANALYZE_END")?.relativeMs;
  const vmeAnalyzeDuration = vmeAnalyzeStart != null && vmeAnalyzeEnd != null ? Math.round(vmeAnalyzeEnd - vmeAnalyzeStart) : null;

  const vmeProcessStart = run.events.find((e) => e.event === "VME_PROCESS_START")?.relativeMs;
  const vmeProcessEnd = run.events.find((e) => e.event === "VME_PROCESS_END")?.relativeMs;
  const vmeProcessDuration = vmeProcessStart != null && vmeProcessEnd != null ? Math.round(vmeProcessEnd - vmeProcessStart) : null;

  const vmeResult = run.events.find((e) => e.event === "VME_RESULT")?.data;
  const fallbackStart = run.events.find((e) => e.event === "FALLBACK_START")?.relativeMs;
  const fallbackEnd = run.events.find((e) => e.event === "FALLBACK_END")?.relativeMs;
  const fallbackData = run.events.find((e) => e.event === "FALLBACK_START")?.data;
  const fallbackDuration = fallbackStart != null && fallbackEnd != null ? Math.round(fallbackEnd - fallbackStart) : null;

  const uploadStart = run.events.find((e) => e.event === "UPLOAD_START")?.relativeMs;
  const uploadXhrCreated = run.events.find((e) => e.event === "UPLOAD_XHR_CREATED")?.relativeMs;
  const uploadReqSent = run.events.find((e) => e.event === "UPLOAD_REQUEST_SENT")?.relativeMs;
  const uploadFirstProg = run.events.find((e) => e.event === "UPLOAD_FIRST_PROGRESS")?.relativeMs;
  const uploadComplete = run.events.find((e) => e.event === "UPLOAD_COMPLETED")?.relativeMs;
  const uploadDuration = uploadStart != null && uploadComplete != null ? Math.round(uploadComplete - uploadStart) : null;

  const ui40 = run.events.find((e) => e.event === "UI_PROGRESS_40_REACHED")?.relativeMs;
  const ui41 = run.events.find((e) => e.event === "UI_PROGRESS_41_REACHED")?.relativeMs;
  const ui40To41Delta = run.deltaUi40To41Ms ?? (ui40 != null && ui41 != null ? Math.round(ui41 - ui40) : null);

  const supabaseStart = run.events.find((e) => e.event === "SUPABASE_START")?.relativeMs;
  const supabaseEnd = run.events.find((e) => e.event === "SUPABASE_END")?.relativeMs;
  const supabaseDuration = supabaseStart != null && supabaseEnd != null ? Math.round(supabaseEnd - supabaseStart) : null;

  const trimEvt = run.events.find((e) => e.event === "TRIM_STATE_RESOLVED")?.data;
  const initTrimEvt = run.events.find((e) => e.event === "QUEUE_ITEM_TRIM_INIT")?.data;

  let reportText = `
============================================================
VME / VILLAGE UPLOAD DIAGNOSTIC REPORT
============================================================
runId: ${run.runId}
file: ${run.fileInfo.name || "unknown"}
size: ${run.fileInfo.size ? (run.fileInfo.size / (1024 * 1024)).toFixed(2) + " MB (" + run.fileInfo.size + " bytes)" : "unknown"}
type: ${run.fileInfo.type || "unknown"}

TRIM STATE
isUserTrimmed: ${trimEvt?.isUserTrimmed ?? "N/A"}
trimStart: ${trimEvt?.trimStart ?? initTrimEvt?.trimStart ?? "N/A"}
trimEnd: ${trimEvt?.trimEnd ?? initTrimEvt?.trimEnd ?? "N/A"}
sourceDuration: ${trimEvt?.sourceDuration ?? "N/A"}
durationDiff: ${trimEvt?.durationDiff != null ? trimEvt.durationDiff.toFixed(3) + " s" : "N/A"}
sourceContext: ${trimEvt?.sourceContext ?? "N/A"}

QUEUE
queue start: ${queueStart != null ? queueStart ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}

COMPRESSION
decision: ${compDecision ? JSON.stringify(compDecision) : "N/A"}
start: ${compStart != null ? compStart ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
end: ${compEnd != null ? compEnd ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
duration: ${compStart != null && compEnd != null ? (compEnd - compStart) ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}

VME
analyze duration: ${vmeAnalyzeDuration != null ? vmeAnalyzeDuration + " ms" : "N/A"}
process duration: ${vmeProcessDuration != null ? vmeProcessDuration + " ms" : "N/A"}
usable output: ${vmeResult ? (vmeResult.hasUsableBlob || vmeResult.hasUsableFile ? "YES" : "NO") : "N/A"}
artifact count: ${vmeResult?.artifactCount ?? "N/A"}

FALLBACK
used: ${fallbackStart != null ? "YES" : "NO"}
reason: ${fallbackData?.fallbackReason || "N/A"}
duration: ${fallbackDuration != null ? fallbackDuration + " ms" : "N/A"}

INDEXEDDB
save count: ${idb.count}
total duration: ${idb.totalDurationMs} ms
max duration: ${idb.maxDurationMs} ms
average duration: ${idb.avgDurationMs} ms

CLOUDINARY NATIVE
upload start: ${uploadStart != null ? uploadStart ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
XHR created: ${uploadXhrCreated != null ? uploadXhrCreated ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
request sent: ${uploadReqSent != null ? uploadReqSent ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
first progress: ${uploadFirstProg != null ? uploadFirstProg ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
upload complete: ${uploadComplete != null ? uploadComplete ? Number(d.speedMBs).toFixed(1) : undefined + " ms" : "N/A"}
upload duration: ${uploadDuration != null ? uploadDuration + " ms" : "N/A"}

VILLAGE UI PROGRESS
UI 40%: ${ui40 != null ? ui40 ? Number(d.speedMBs).toFixed(1) : undefined + " ms (State: " + (run.ui40State || "N/A") + ")" : "N/A"}
UI 41%: ${ui41 != null ? ui41 ? Number(d.speedMBs).toFixed(1) : undefined + " ms (State: " + (run.ui41State || "N/A") + ")" : "N/A"}
UI 40->41 DELTA: ${ui40To41Delta != null ? ui40To41Delta + " ms" : "N/A"}

SUPABASE
duration: ${supabaseDuration != null ? supabaseDuration + " ms" : "N/A"}

TOTAL
end-to-end: ${totalEndToEndMs} ms

------------------------------------------------------------
TIMELINE:
`;

  for (const evt of run.events) {
    const dataStr = evt.data ? ` | ${JSON.stringify(evt.data)}` : "";
    reportText += `\n  T+${evt.relativeMs ? Number(d.speedMBs).toFixed(1) : undefined.padStart(8, " ")} ms : ${evt.event}${dataStr}`;
  }

  reportText += `\n============================================================\n`;
  return reportText;
}

export function getUploadDiagnosticReport(runId?: string): UploadDiagnosticRun | null {
  const targetId = runId || latestRunId;
  if (!targetId) return null;
  return activeRuns.get(targetId) || completedRuns.find((r) => r.runId === targetId) || null;
}

export function getUploadDiagnosticReportText(runId?: string): string {
  const run = getUploadDiagnosticReport(runId);
  if (!run) return "No diagnostic report found.";
  return formatDiagnosticReportText(run);
}

// Development-only window global setup
if (typeof window !== "undefined" && import.meta.env.DEV) {
  (window as any).__VME_DIAGNOSTIC__ = {
    getReport: (runId?: string) => getUploadDiagnosticReport(runId),
    getReportText: (runId?: string) => getUploadDiagnosticReportText(runId),
    getLatestReport: () => getUploadDiagnosticReport(latestRunId || undefined),
    getLatestReportText: () => getUploadDiagnosticReportText(latestRunId || undefined),
    getActiveRunIds: () => Array.from(activeRuns.keys()),
    getCompletedRuns: () => completedRuns,
  };
}
