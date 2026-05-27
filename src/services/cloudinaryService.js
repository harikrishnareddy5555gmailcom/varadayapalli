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
function uploadToOneAccount(file, account, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr  = new XMLHttpRequest();
    const url  = `https://api.cloudinary.com/v1_1/${account.cloudName}/auto/upload`;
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

    if (signal) {
      signal.addEventListener("abort", () => {
        xhr.abort();
        reject(new Error("Cancelled by user"));
      });
    }

    xhr.send(form);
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

  for (const idx of order) {
    const account = validAccounts[idx];

    if (signal?.aborted) throw new Error("Cancelled by user");

    try {
      const url = await uploadToOneAccount(file, account, onProgress, signal);
      return url;
    } catch (err) {
      if (err.message === "Cancelled by user") throw err;
      lastError = err;
      // Reset progress bar for retry
      if (onProgress) onProgress(0);
    }
  }

  throw new Error(
    `All ${validAccounts.length} Cloudinary accounts failed. Last error: ${lastError.message}`,
  );
}
