/**
 * cloudinaryService.js
 *
 * 4-account Cloudinary uploader with:
 * - Round-robin distribution (each post goes to next account in turn)
 * - Automatic fallover (if an account is full/fails, skips to next)
 * - Easy to add more accounts — just add to ACCOUNTS array + .env
 */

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

// ── Upload to one specific Cloudinary account ─────────────────────────────────
function uploadToOneAccount(file, account, resourceType, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr  = new XMLHttpRequest();
    const url  = `https://api.cloudinary.com/v1_1/${account.cloudName}/${resourceType}/upload`;
    const form = new FormData();
    form.append("file", file);
    form.append("upload_preset", account.preset);

    xhr.open("POST", url);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const res = JSON.parse(xhr.responseText);
        if (res.error) {
          // Cloudinary returned an error in JSON (e.g. storage limit exceeded)
          reject(new Error(`${account.label}: ${res.error.message}`));
        } else {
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
      signal.addEventListener("abort", onAbort);
    }

    xhr.send(form);
  });
}

// ── Upload to one specific Cloudinary account in 5MB chunks (handles large files safely) ──
function uploadChunked(file, account, resourceType, onProgress, signal) {
  return new Promise(async (resolve, reject) => {
    const chunkSize = 20 * 1024 * 1024; // 20MB chunks for significantly faster uploads
    const totalSize = file.size;
    const url = `https://api.cloudinary.com/v1_1/${account.cloudName}/${resourceType}/upload`;

    let start = 0;
    let xhr = null;
    
    // Cloudinary requires the SAME upload ID for all chunks of the same file!
    const uniqueUploadId = `chunked-${Date.now()}-${file.name}`;
    
    const onAbort = () => {
      if (xhr) {
        xhr.abort();
      }
      reject(new Error("Cancelled by user"));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new Error("Cancelled by user"));
        return;
      }
      signal.addEventListener("abort", onAbort);
    }

    try {
      while (start < totalSize) {
        if (signal?.aborted) throw new Error("Cancelled by user");

        const end = Math.min(start + chunkSize, totalSize);
        const chunk = file.slice(start, end);

        const success = await new Promise((resolveChunk, rejectChunk) => {
          xhr = new XMLHttpRequest();
          xhr.open("POST", url);

          // Set Cloudinary chunked upload headers
          xhr.setRequestHeader("X-Unique-Upload-Id", uniqueUploadId);
          xhr.setRequestHeader("Content-Range", `bytes ${start}-${end - 1}/${totalSize}`);

          const form = new FormData();
          form.append("file", chunk, file.name || "video.webm");
          form.append("upload_preset", account.preset);

          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && onProgress) {
              const chunkProgress = e.loaded / e.total;
              const totalUploadedBytes = start + chunkProgress * (end - start);
              onProgress(Math.min(99, Math.round((totalUploadedBytes / totalSize) * 100)));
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
          xhr.send(form);
        });

        start = end;
        if (start >= totalSize) {
          if (signal) signal.removeEventListener("abort", onAbort);
          resolve(success.secure_url);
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
 * @param {function} onProgress  - callback(percent 0-100)
 * @param {AbortSignal} signal   - for cancellation
 * @returns {Promise<string>}    - public URL
 */
export async function uploadToCloudinary(file, onProgress, signal) {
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
      if (file.size > 5 * 1024 * 1024) {
        url = await uploadChunked(file, account, resourceType, onProgress, signal);
      } else {
        url = await uploadToOneAccount(file, account, resourceType, onProgress, signal);
      }
      return url;
    } catch (err) {
      if (err.message === "Cancelled by user" || signal?.aborted) throw new Error("Cancelled by user");
      lastError = err;
      // Reset progress bar for retry
      if (onProgress) onProgress(0);
    }
  }

  throw new Error(
    `All ${validAccounts.length} Cloudinary accounts failed. Last error: ${lastError.message}`,
  );
}
