# Phase 2.0 Real-World Verification & Readiness Check

**Project:** Village Connect Hub / Varadayapalli  
**Objective:** Strict Source Code & Runtime Bundle Verification before Real Video Testing  
**Mode:** VERIFICATION ONLY — ZERO POLICY OR BEHAVIOR MODIFICATIONS  
**Date:** September 2026  

---

## Executive Verification Verdict

> [!CAUTION]
> **READINESS STATUS: NOT READY FOR REAL VIDEO TESTING (DISCREPANCIES DETECTED)**  
> While the test suite (313/313 tests) and production build pass completely, deep source-level auditing identified **three technical discrepancies** in the production runtime wiring that would prevent 60 FPS preservation and portrait video safety on real devices.

---

## Detailed Item-by-Item Verification Report

### 1. Is `adaptiveCompressionPlanner.ts` actually used by the production upload path?
**Status: PASS**
- **Evidence:** In [`src/features/status/services/StatusCompressionService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts):
  - Line 341: Evaluates pre-compression bypass via `AdaptiveCompressionPlanner.shouldBypassCompression(profile)`.
  - Line 353: Calculates the Pass 1 plan via `AdaptiveCompressionPlanner.calculatePlan(profile, 1)`.
  - Line 408: Passes the calculated plan (`plan: selectedPlan`) into `vmeCompressVideo()`.
  - Line 418: Evaluates Pass 1 output size & BPP via `AdaptiveCompressionPlanner.evaluateOutput()`.
  - Line 432: Executes Pass 2 plan recalculation if Pass 1 exceeds safe ceiling.
- **Call Chain:** All video uploads go through `StatusCompressionService.compressVideo()`:
  - Multi-video memories: [`src/services/memoriesUploadService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/memoriesUploadService.ts#L604)
  - Background status uploads: [`src/services/uploadQueueService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/uploadQueueService.ts#L286)

---

### 2. Is the planner actually receiving the real video's size, duration, width, height, FPS, and source bitrate?
**Status: FAIL (FPS is hardcoded to 30)**
- **Evidence in [`src/features/status/services/StatusCompressionService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L329-L339):**
  - **Size:** `originalBytes: file.size` (Real video file size) — **PASS**
  - **Duration:** `durationSeconds: effectiveDurationSec ?? sourceDuration ?? 1.0` (Extracted from `engine.analyze()` or native metadata probe) — **PASS**
  - **Width:** `sourceWidth: srcWidth || 1280` (Extracted from `analysis.resolution.width` or `probeVideo.videoWidth`) — **PASS**
  - **Height:** `sourceHeight: srcHeight || 720` (Extracted from `analysis.resolution.height` or `probeVideo.videoHeight`) — **PASS**
  - **Source Bitrate:** `sourceVideoBitrate: srcBitrate` (Extracted from `(analysis as any).bitrateBps`) — **PASS**
  - **FPS:** Line 334 explicitly hardcodes:
    ```ts
    sourceFPS: 30, // Hardcoded!
    ```
    `analysis.frameRate` (defined on `MediaAnalysis`) is **never extracted** in lines 253–257.
- **Problem Impact:** For a real 60 FPS video (like Profile A), the planner in the production path receives `sourceFPS: 30`. Therefore, it never detects 60 FPS media and cannot trigger the 60 FPS preservation branch in production.

---

### 3. Does the calculated `CompressionPlan` actually reach VME?
**Status: PASS**
- **Evidence:** In [`src/features/status/services/StatusCompressionService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L399-L410):
  ```ts
  let vmeResult = await vmeCompressVideo(file, {
    qualityPolicy,
    signal,
    quality,
    jobId,
    onProgress,
    plan: selectedPlan,
    passNumber: 1,
  });
  ```
  In [`src/services/media/vmeService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/media/vmeService.ts#L745-L820), `options.plan` is ingested as `effectivePlan`, informing `effectiveFps`, `targetBitrateBps`, `qualityTier`, and structured diagnostics.

---

### 4. Is the VME encoder actually configured with the planner's targetWidth, targetHeight, targetFPS, and targetVideoBitrate?
**Status: PASS (with architectural caveat on targetFPS)**
- **Evidence:**
  - `targetWidth`: Transferred to `qualityPolicy.targetResolution.maxWidth = selectedPlan.targetWidth` (line 380).
  - `targetHeight`: Transferred to `qualityPolicy.targetResolution.maxHeight = selectedPlan.targetHeight` (line 381).
  - `targetVideoBitrate`: Transferred to `qualityPolicy.targetBitrateRange.targetBps = selectedPlan.targetVideoBitrate` (line 384).
  - `targetFPS`: Passed into `vmeService.ts` diagnostics and `options.plan.targetFPS`. In the underlying `packages/media-engine`, `QualityPolicy` does not define `targetFps`, so the pipeline reads `plan.decisionMetadata?.targetFps` (see [`video-transcoder-pipeline.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/adapters/browser/pipeline/video-transcoder-pipeline.ts#L89)).

---

### 5. Is actual output bitrate measured from the resulting file/stream rather than estimated from the target bitrate?
**Status: PASS**
- **Evidence:** In [`src/services/media/vmeService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/media/vmeService.ts#L946-L948) and [`src/features/status/services/StatusCompressionService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/features/status/services/StatusCompressionService.ts#L522-L524):
  ```ts
  const dur = effectiveDurationSec ?? sourceDuration ?? 1.0;
  const totalActualBitrate = dur > 0 ? Math.round((outputFile.size * 8) / dur) : 0;
  const actualAudioBps = 128_000;
  const actualVideoBitrate = Math.max(0, totalActualBitrate - actualAudioBps);
  ```
  The bitrate is calculated directly from `outputFile.size` and real elapsed media duration.

---

### 6. Confirm the 720x406 portrait/landscape distortion fix is active in the production runtime bundle.
**Status: FAIL**
- **Evidence:**
  - The symmetrical swap fix was written to [`packages/media-engine/src/planning/planner.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/packages/media-engine/src/planning/planner.ts#L95-L103).
  - However, in [`node_modules/@universal-media-engine/media-engine/dist/index.js`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/node_modules/@universal-media-engine/media-engine/dist/index.js#L6673), line 6673 still has the unpatched one-way check:
    ```js
    if (targetResolution.height > targetResolution.width && maxW > maxH) {
      const tmp = maxW;
      maxW = maxH;
      maxH = tmp;
    }
    ```
    The `else if (targetResolution.width > targetResolution.height && maxH > maxW)` branch does not exist in `node_modules`.
  - While `vmeService.ts` has a defensive wrapper at lines 746–768, any internal planner execution inside `engine.process()` runs the unpatched `node_modules` code when bundled by Vite.

---

### 7. Confirm the browser is loading the patched/current VME runtime and not a stale node_modules/Vite bundle.
**Status: FAIL**
- **Evidence:** In [`vite.config.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/vite.config.ts#L22-L27):
  ```ts
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
  ```
  There is **no alias** pointing `@universal-media-engine/media-engine` to `./packages/media-engine/src/index.ts`.
- **Result:** Vite resolves `@universal-media-engine/media-engine` from `node_modules/@universal-media-engine/media-engine/dist/index.js`. Any code changes in `packages/media-engine/src/` are **ignored** by the Vite browser build.

---

### 8. Confirm Phase 1.9 heartbeat/watchdog is still active.
**Status: PASS**
- **Evidence:** In [`src/services/media/vmeService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/media/vmeService.ts#L358-L520):
  - `VmeHardwareSerializer` enforces `DEFAULT_VME_STALL_THRESHOLD_MS = 30_000`.
  - 3-layer heartbeats: `PLANNING_START`, `STAGE_PROGRESS` (chunk/frame updates), `EXTRACTION_START`, `VALIDATION_START`.
  - On stall threshold breach, `stallTimer` triggers `effectiveController.abort()`, logs `[VME][WATCHDOG][STALL]`, and releases the serializer slot immediately.
  - Verified passing in `vmeProductionSafetyPhase15.test.ts` (8/8) and `multiVideoPipelineStressPhase111.test.ts` (TEST 19).

---

### 9. Confirm cancellation still aborts the underlying VME task.
**Status: PASS**
- **Evidence:**
  - `signal` is passed to `serializer.run`, `compressionRegistry.run`, `engine.process(source, { signal })`, and `engine.validate(..., { signal })`.
  - Pre- and post-transcode abort checks in `StatusCompressionService.ts` (lines 237, 412) and `memoriesUploadService.ts` (lines 595, 620, 653, 736).
  - Instant cleanup of abort controllers and orphan Cloudinary assets.
  - Verified passing in `vmeCancellationSafetyPhase18.test.ts` (10/10) and `multiVideoUploadPhase19.test.ts` (TEST 17).

---

### 10. Confirm upload semaphore remains `MAX_UPLOAD_CONCURRENCY = 3`.
**Status: PASS**
- **Evidence:** In [`src/services/media/uploadSemaphore.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/media/uploadSemaphore.ts#L11):
  ```ts
  export const MAX_UPLOAD_CONCURRENCY = 3;
  ```
  Enforced in `memoriesUploadService.ts` (line 733) before any Cloudinary network upload begins.
  Verified passing in `multiVideoUploadPhase19.test.ts` (TEST 1).

---

### 11. Confirm adaptive compression does not create duplicate compression jobs.
**Status: PASS**
- **Evidence:** In [`src/services/media/compressionRegistry.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/media/compressionRegistry.ts#L32-L130):
  - In-flight compressions are cached by key `${file.name}::${file.size}::${file.lastModified}::${quality}::${trimStart}::${trimEnd}`.
  - Concurrent requests attach to the existing Promise (`[COMPRESSION][REGISTRY][ATTACH]`).
  - Completed compressions are cached in memory for 15 minutes (`[COMPRESSION][REGISTRY][CACHE_HIT]`).
  - Verified passing in `multiVideoPipelineStressPhase111.test.ts` (TEST 18).

---

### 12. Confirm an output >= 90 MB cannot be uploaded.
**Status: PASS**
- **Evidence:**
  - In `AdaptiveCompressionPlanner.evaluateOutput()` (lines 443–452): any output $\ge 90$ MB triggers `RETRY_PASS_2` (clamped to 80% bitrate). If Pass 2 still exceeds 90 MB, `RETRY_PASS_3` or `FAIL` is triggered.
  - In `memoriesUploadService.ts` (lines 754–768):
    ```ts
    if (currentBytes >= CLOUDINARY_MAX_FILE_BYTES) throw new Error("Exceeds absolute Cloudinary 100MB limit");
    if (isOriginalFile && currentBytes >= UPLOAD_SAFE_CEILING_BYTES) throw new Error("Attempted upload of oversized original >= 90MB");
    ```
    Upload is blocked before network transmission.

---

### 13. Confirm a failed compression cannot silently upload an oversized original.
**Status: PASS**
- **Evidence:** In [`src/services/memoriesUploadService.ts`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/services/memoriesUploadService.ts#L638-L665):
  ```ts
  if (originalFileSize >= UPLOAD_SAFE_CEILING_BYTES) {
    console.error(`[UPLOAD][BLOCKED]
  jobId=${fileItem.id}
  originalBytes=${originalFileSize}
  uploadBlockedReason=UPLOAD_BLOCKED_OVERSIZE: ${compressErr?.message || 'Compression failed'}`);
    throw new Error("This video could not be compressed safely for upload. Your original file was not uploaded. Please retry.");
  }
  ```
  If compression fails or falls back on any video $\ge 90$ MB, the file is strictly blocked.
  Verified passing in `multiVideoPipelineStressPhase111.test.ts` (TEST 26).

---

### 14. Confirm the UI displays actual output size and actual bitrate, not merely the planned target bitrate.
**Status: PASS**
- **Evidence:** In [`src/components/memories/MultiVideoUploadManager.tsx`](file:///c:/Users/DELL/Desktop/village-connect-hub-0597b2e2/src/components/memories/MultiVideoUploadManager.tsx#L281-L291):
  ```tsx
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
  ```
  The UI displays real measured dimensions, actual FPS, and measured `actualVideoBitrate` derived from output file size.

---

### 15. Verification Commands Execution
- **`npx tsc --noEmit`**: **PASS** (Exit Code: 0, 0 type errors)
- **`npx vitest run`**: **PASS** (Exit Code: 0, 30 test files passed, 313 tests passed)
- **`npm run build:dev`**: **PASS** (Exit Code: 0, built in 22.55s, 0 bundle errors)

---

## Exact Summary of Issues Preventing Real Video Testing

| Item # | Area | Specific Discrepancy Found in Code |
| :--- | :--- | :--- |
| **Item 2** | `StatusCompressionService.ts` | Line 334 hardcodes `sourceFPS: 30`. Pre-analysis never extracts `analysis.frameRate`. As a result, the planner always perceives 30 FPS and cannot preserve 60 FPS on real high-framerate video uploads. |
| **Item 6 & 7** | `vite.config.ts` & `node_modules` | `vite.config.ts` does not alias `@universal-media-engine/media-engine` to `packages/media-engine/src/index.ts`. Vite resolves the dependency from `node_modules/@universal-media-engine/media-engine/dist/index.js`, which still has the unpatched one-way orientation code at line 6673. |
