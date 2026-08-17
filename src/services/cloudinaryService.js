/**
 * cloudinaryService.js
 *
 * 4-account Cloudinary uploader with:
 * - Round-robin distribution (each post goes to next account in turn)
 * - Automatic fallover (if an account is full/fails, skips to next)
 * - Chunked upload for files > 5 MB (50 MB chunks for fewer round-trips)
 * - Real-time upload speed (MB/s) and ETA calculation
 * - Easy to add more accounts — just add to ACCOUNTS array + .env
 */

import { recordDiagnosticEvent, recordCloudinaryNativeProgress } from "./uploadDiagnosticService";

// ── All 4 accounts — matches your .env exactly ────────────────────────────────
const ACCOUNTS = [
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME,
    preset:    import.meta.env.VITE_CLOUDINARY_PRESET,
    label:     "Cloudinary-0",
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_1,
    preset:    import.meta.env.VITE_CLOUDINARY_PRESET_1,
    label:     "Cloudinary-1",
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_2,
    preset:    import.meta.env.VITE_CLOUDINARY_PRESET_2,
    label:     "Cloudinary-2",
  },
  {
    cloudName: import.meta.env.VITE_CLOUDINARY_NAME_3,
    preset:    import.meta.env.VITE_CLOUDINARY_PRESET_3,
    label:     "Cloudinary-3",
  },
  // ── Add account 4 here when needed ──────────────────────────────────────────
  // {
  //   cloudName: import.meta.env.VITE_CLOUDINARY_NAME_4,
  //   preset:    import.meta.env.VITE_CLOUDINARY_PRESET_4,
  //   label:     "Cloudinary-4",
  // },
];

// ── Round-robin counter ───────────────────────────────────────────────────────
const ROUND_ROBIN_KEY = "vc-cloudinary-upload-index:v1";

function readRoundRobinIndex() {
  try {
    return Number(window.localStorage.getItem(ROUND_ROBIN_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
}

function writeRoundRobinIndex(value) {
  try {
    window.localStorage.setItem(ROUND_ROBIN_KEY, String(value));
  } catch {
    // Keep uploads working even if localStorage is unavailable.
  }
}

function getNextAccountIndex(validCount) {
  const current = readRoundRobinIndex();
  const idx = current % validCount;
  writeRoundRobinIndex(current + 1);
  return idx;
}

// ── Speed tracker ─────────────────────────────────────────────────────────────
/**
 * Creates a speed tracker object to calculate MB/s and ETA.
 * @param {number} totalBytes - Total file size in bytes
 */
function createSpeedTracker(totalBytes) {
  const startTime = Date.now();
  let lastBytes = 0;
  let lastTime = startTime;
  let smoothedSpeed = 0; // exponentially-smoothed MB/s

  return {
    /**
     * @param {number} loadedBytes - Bytes uploaded so far
     * @returns {{ speedMBs: number, etaSec: number | null }}
     */
    update(loadedBytes) {
      const now = Date.now();
      const deltaMs = now - lastTime;
      const deltaBytes = loadedBytes - lastBytes;

      if (deltaMs >= 500 && deltaBytes > 0) {
        const instantSpeed = deltaBytes / (deltaMs / 1000) / (1024 * 1024); // MB/s
        // Exponential moving average (α=0.3) for smoother display
        smoothedSpeed = smoothedSpeed === 0
          ? instantSpeed
          : 0.3 * instantSpeed + 0.7 * smoothedSpeed;
        lastBytes = loadedBytes;
        lastTime = now;
      }

      const remaining = totalBytes - loadedBytes;
      const etaSec = smoothedSpeed > 0
        ? Math.round(remaining / (smoothedSpeed * 1024 * 1024))
        : null;

      return { speedMBs: Math.round(smoothedSpeed * 10) / 10, etaSec };
    },
  };
}

// ── Upload to one specific Cloudinary account ─────────────────────────────────
function uploadToOneAccount(file, account, resourceType, onProgress, signal, diagnosticRunId) {
  return new Promise((resolve, reject) => {
    const xhr  = new XMLHttpRequest();
    recordDiagnosticEvent(diagnosticRunId, "UPLOAD_XHR_CREATED", { account: account.label });
    const url  = `https://api.cloudinary.com/v1_1/${account.cloudName}/${resourceType}/upload`;
    const form = new FormData();
    form.append("file", file);
    form.append("upload_preset", account.preset);

    xhr.open("POST", url);

    const tracker = createSpeedTracker(file.size);
    let lastPct = 0;
    let hasReceivedFirstProgress = false;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        if (!hasReceivedFirstProgress) {
          hasReceivedFirstProgress = true;
          recordDiagnosticEvent(diagnosticRunId, "UPLOAD_FIRST_PROGRESS", { loadedBytes: e.loaded, totalBytes: e.total });
        }
        const pct = Math.round((e.loaded / e.total) * 100);
        recordCloudinaryNativeProgress(diagnosticRunId, pct, e.loaded, e.total);
        if (onProgress && pct !== lastPct) {
          lastPct = pct;
          const { speedMBs, etaSec } = tracker.update(e.loaded);
          onProgress(pct, { speedMBs, etaSec, loadedBytes: e.loaded, totalBytes: e.total });
        }
      }
    };

    xhr.onload = () => {
      try {
        const res = JSON.parse(xhr.responseText);
        if (res.error) {
          // Cloudinary returned an error in JSON (e.g. storage limit exceeded)
          reject(new Error(`${account.label}: ${res.error.message}`));
        } else {
          if (onProgress) onProgress(100, { speedMBs: 0, etaSec: 0, loadedBytes: file.size, totalBytes: file.size });
          resolve(res.secure_url);
        }
      } catch {
        reject(new Error(`${account.label}: invalid response`));
      }
    };

    xhr.onerror = () => reject(new Error(`${account.label}: network error`));
    xhr.onabort = () => reject(new Error("Cancelled by user"));

    const onAbort = () => {
      xhr.abort();
      reject(new Error("Cancelled by user"));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new Error("Cancelled by user"));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    // Emit a synthetic 1% immediately so the UI shows activity
    // before the first real XHR onprogress packet arrives.
    if (onProgress) onProgress(1, { speedMBs: 0, etaSec: null, loadedBytes: 0, totalBytes: file.size });
    recordDiagnosticEvent(diagnosticRunId, "UPLOAD_REQUEST_SENT", { account: account.label });
    xhr.send(form);
  });
}

// ── Chunked upload (50 MB chunks for fewer round-trips on large files) ────────
function uploadChunked(file, account, resourceType, onProgress, signal, startBytes, uploadId, diagnosticRunId) {
  return new Promise(async (resolve, reject) => {
    const CHUNK_SIZE = 15 * 1024 * 1024; // 15 MB chunks (Cloudinary minimum is 5 MB)
    const totalSize = file.size;
    const url = `https://api.cloudinary.com/v1_1/${account.cloudName}/${resourceType}/upload`;

    let start = startBytes ?? 0;
    let xhr = null;
    let totalLoaded = start;

    // Cloudinary requires the SAME upload ID for all chunks of the same file!
    const uniqueUploadId = uploadId ?? `vc-${Date.now()}-${Math.random().toString(36).substring(2)}`;
    const tracker = createSpeedTracker(totalSize);

    const onAbort = () => {
      if (xhr) xhr.abort();
      reject(new Error("Cancelled by user"));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new Error("Cancelled by user"));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      while (start < totalSize) {
        if (signal?.aborted) throw new Error("Cancelled by user");

        const end = Math.min(start + CHUNK_SIZE, totalSize);
        const chunk = file.slice(start, end);
        const chunkLoaded = start; // bytes loaded before this chunk

        const chunkResult = await new Promise((resolveChunk, rejectChunk) => {
          xhr = new XMLHttpRequest();
          recordDiagnosticEvent(diagnosticRunId, "UPLOAD_XHR_CREATED", { account: account.label, chunkStart: start });
          xhr.open("POST", url);

          // Set Cloudinary chunked upload headers
          xhr.setRequestHeader("X-Unique-Upload-Id", uniqueUploadId);
          xhr.setRequestHeader("Content-Range", `bytes ${start}-${end - 1}/${totalSize}`);

          const form = new FormData();
          form.append("file", chunk, file.name || "upload");
          form.append("upload_preset", account.preset);

          let hasReceivedFirstProgress = false;
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              if (!hasReceivedFirstProgress) {
                hasReceivedFirstProgress = true;
                recordDiagnosticEvent(diagnosticRunId, "UPLOAD_FIRST_PROGRESS", { loadedBytes: e.loaded, totalBytes: e.total });
              }
              const chunkProgress = e.loaded / e.total;
              const totalUploadedBytes = chunkLoaded + chunkProgress * (end - start);
              const pct = Math.min(99, Math.round((totalUploadedBytes / totalSize) * 100));
              recordCloudinaryNativeProgress(diagnosticRunId, pct, totalUploadedBytes, totalSize);
              if (onProgress) {
                const { speedMBs, etaSec } = tracker.update(totalUploadedBytes);
                onProgress(pct, { speedMBs, etaSec, loadedBytes: totalUploadedBytes, totalBytes: totalSize, uploadId: uniqueUploadId });
              }
            }
          };

          xhr.onload = () => {
            try {
              const res = JSON.parse(xhr.responseText);
              if (res.error) {
                rejectChunk(new Error(`${account.label}: ${res.error.message}`));
              } else {
                resolveChunk(res);
              }
            } catch {
              rejectChunk(new Error(`${account.label}: invalid chunk response`));
            }
          };

          xhr.onerror = () => rejectChunk(new Error(`${account.label}: network error during chunk upload`));
          xhr.onabort = () => rejectChunk(new Error("Cancelled by user"));
          recordDiagnosticEvent(diagnosticRunId, "UPLOAD_REQUEST_SENT", { account: account.label });
          xhr.send(form);
        });

        totalLoaded = end;
        start = end;

        if (start >= totalSize) {
          if (signal) signal.removeEventListener("abort", onAbort);
          if (onProgress) onProgress(100, { speedMBs: 0, etaSec: 0, loadedBytes: totalSize, totalBytes: totalSize, uploadId: uniqueUploadId });
          resolve(chunkResult.secure_url);
          return;
        }
      }
    } catch (err) {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(err);
    }
  });
}

/**
 * Upload a file to Cloudinary.
 *
 * Round-robin distribution:
 *   Post 1 → Cloudinary-0
 *   Post 2 → Cloudinary-1
 *   Post 3 → Cloudinary-2
 *   Post 4 → Cloudinary-3
 *   Post 5 → Cloudinary-0  (wraps around)
 *
 * If the selected account fails (full / error), automatically tries
 * the remaining accounts in order until one succeeds.
 *
 * @param {File} file
 * @param {function} onProgress  - callback(percent 0-100, { speedMBs, etaSec, loadedBytes, totalBytes })
 * @param {AbortSignal} signal   - for cancellation
 * @returns {Promise<string>}    - public URL
 */
export async function uploadToCloudinary(file, onProgress, signal, startBytes, uploadId, diagnosticRunId) {
  recordDiagnosticEvent(diagnosticRunId, "UPLOAD_START", { fileSize: file.size, fileType: file.type });
  // Only use accounts that have env vars set
  const validAccounts = ACCOUNTS.filter((a) => a.cloudName && a.preset);

  if (validAccounts.length === 0) {
    throw new Error(
      "No Cloudinary accounts configured. Check VITE_CLOUDINARY_NAME and VITE_CLOUDINARY_PRESET in .env",
    );
  }

  // Pick starting account via round-robin
  const startIdx = getNextAccountIndex(validAccounts.length);

  // Build attempt order starting from round-robin index, wrapping around
  // e.g. startIdx=2, 4 accounts → tries [2, 3, 0, 1]
  const order = Array.from(
    { length: validAccounts.length },
    (_, i) => (startIdx + i) % validAccounts.length,
  );

  let lastError = new Error("Unknown error");
  const resourceType = file.type.startsWith("image/") ? "image"
                     : (file.type.startsWith("video/") || file.type.startsWith("audio/")) ? "video"
                     : "raw";

  for (const idx of order) {
    const account = validAccounts[idx];

    if (signal?.aborted) throw new Error("Cancelled by user");

    try {
      let url;
      if (file.size > 50 * 1024 * 1024) {
        url = await uploadChunked(file, account, resourceType, onProgress, signal, startBytes, uploadId, diagnosticRunId);
      } else {
        url = await uploadToOneAccount(file, account, resourceType, onProgress, signal, diagnosticRunId);
      }
      return url;
    } catch (err) {
      if (err.message === "Cancelled by user" || signal?.aborted) throw new Error("Cancelled by user");
      lastError = err;
      // Reset progress bar for retry
      if (onProgress) onProgress(0, { speedMBs: 0, etaSec: null, loadedBytes: 0, totalBytes: file.size });
    }
  }

  throw new Error(
    `All ${validAccounts.length} Cloudinary accounts failed. Last error: ${lastError.message}`,
  );
}
