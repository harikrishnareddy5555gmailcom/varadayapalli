/**
 * storageService.js
 *
 * Main upload router.
 * Currently: all files → Cloudinary (round-robin across 4 accounts).
 * R2 support can be added later by uncommenting the section below.
 */

import { uploadToCloudinary } from "./cloudinaryService";

/**
 * Upload any file (image or video) to Cloudinary.
 * Round-robin automatically spreads uploads across all 4 accounts.
 * If an account is full it falls over to the next one automatically.
 *
 * @param {File} file
 * @param {function} onProgress  - callback(percent 0-100, speedInfo?)
 * @param {AbortSignal} signal   - for cancellation
 * @returns {Promise<string>}    - public URL
 */
import { recordDiagnosticEvent } from "./uploadDiagnosticService";

export async function uploadFile(file, onProgress, signal, startBytes, uploadId, diagnosticRunId) {
  recordDiagnosticEvent(diagnosticRunId, "STORAGE_UPLOAD_ROUTER_ENTRY", { fileSize: file.size, fileType: file.type });
  return uploadToCloudinary(file, onProgress, signal, startBytes, uploadId, diagnosticRunId);

  // ── Future: route large videos to R2 ────────────────────────────────────────
  // Uncomment when you want to add R2 buckets:
  //
  // const R2_THRESHOLD_BYTES = 100 * 1024 * 1024; // 100 MB
  // const isLargeVideo = file.type.startsWith("video/") && file.size >= R2_THRESHOLD_BYTES;
  // if (isLargeVideo) {
  //   const { uploadToR2 } = await import("./r2Service");
  //   return uploadToR2(file, onProgress, signal);
  // }
  // return uploadToCloudinary(file, onProgress, signal);
}